import { readConfig, writeConfig } from './credentials';
import * as fs from 'fs';
import * as path from 'path';

export interface LeetCodeConfig {
  site: 'cn' | 'com';
  sessionCookie: string;
  csrfToken?: string;
}

export interface LeetCodeSyncResult {
  ok: boolean;
  username?: string;
  syncedCount?: number;
  incomplete?: boolean;
  solutions?: Record<string, string>;
  solvedIds?: string[];
  error?: string;
}

const DEFAULT_LC_CONFIG: LeetCodeConfig = {
  site: 'cn',
  sessionCookie: '',
  csrfToken: '',
};

export function loadLeetCodeConfig(userDataDir: string): LeetCodeConfig {
  return readConfig(path.join(userDataDir, 'leetcode-config.json'), DEFAULT_LC_CONFIG, ['sessionCookie', 'csrfToken']);
}

export function saveLeetCodeConfig(userDataDir: string, cfg: LeetCodeConfig & {hasSession?: boolean}): boolean {
  const site = cfg.site === 'com' ? 'com' : 'cn';
  let sessionCookie = cfg.sessionCookie.trim();
  let csrfToken = cfg.csrfToken?.trim() || '';
  if (!sessionCookie && cfg.hasSession) {
    const saved = loadLeetCodeConfig(userDataDir);
    if (saved.site !== site) throw new Error('请重新填写本站点的 Cookie');
    sessionCookie = saved.sessionCookie;
    csrfToken = saved.csrfToken || '';
  }
  return writeConfig(path.join(userDataDir, 'leetcode-config.json'), {site, sessionCookie, csrfToken}, !!(sessionCookie || csrfToken));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function graphqlRequest(
  baseUrl: string,
  cookieHeader: string,
  csrfToken: string,
  query: string,
  variables: Record<string, unknown> = {}
): Promise<{ ok: boolean; data?: Record<string, unknown>; status?: number; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      Referer: `${baseUrl}/`,
      Origin: baseUrl,
      'User-Agent': 'CodeFloat/0.1 (personal sync)',
    };
    if (csrfToken) {
      headers['x-csrftoken'] = csrfToken;
    }

    const resp = await fetch(`${baseUrl}/graphql/`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ query, variables }),
      signal: controller.signal,
    });

    if (resp.status === 401 || resp.status === 403) {
      return {
        ok: false,
        status: resp.status,
        error:
          '力扣返回权限校验失败（401/403），可能是 LEETCODE_SESSION 已过期或触发了网站风控/人机验证，请在浏览器重新登录力扣后更新 Cookie。',
      };
    }

    const text = await resp.text();
    if (!resp.ok) {
      return {
        ok: false,
        status: resp.status,
        error: `力扣接口返回 HTTP ${resp.status}：${text.slice(0, 160)}`,
      };
    }

    const parsed = JSON.parse(text);
    if (parsed.errors && parsed.errors.length > 0) {
      return {
        ok: false,
        error: parsed.errors[0]?.message || '力扣 GraphQL 返回错误',
      };
    }
    return { ok: true, data: parsed.data };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: '连接力扣超时，请检查网络或代理设置。' };
    }
    return {
      ok: false,
      error: `网络请求失败：${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function syncLeetCodeHot100(
  userDataDir: string,
  hot100Path: string,
  overrideConfig?: LeetCodeConfig
): Promise<LeetCodeSyncResult> {
  const cfg = overrideConfig || loadLeetCodeConfig(userDataDir);
  if (!cfg.sessionCookie) {
    return {
      ok: false,
      error:
        '请先填入你的 LEETCODE_SESSION（在浏览器登录力扣后，按 F12 → Application → Cookies 复制）。',
    };
  }

  const baseUrl = cfg.site === 'com' ? 'https://leetcode.com' : 'https://leetcode.cn';
  const cookieHeader = cfg.csrfToken
    ? `LEETCODE_SESSION=${cfg.sessionCookie}; csrftoken=${cfg.csrfToken}`
    : `LEETCODE_SESSION=${cfg.sessionCookie}`;

  // 1. Verify signed-in user
  const statusRes = await graphqlRequest(
    baseUrl,
    cookieHeader,
    cfg.csrfToken || '',
    `query { userStatus { isSignedIn username } }`
  );
  if (!statusRes.ok) {
    return { ok: false, error: statusRes.error };
  }
  const userStatus = statusRes.data?.userStatus as
    | { isSignedIn?: boolean; username?: string }
    | undefined;
  if (!userStatus?.isSignedIn) {
    return {
      ok: false,
      error: '当前 LEETCODE_SESSION 未登录或已过期，请从浏览器重新复制。',
    };
  }

  // 2. Load Hot 100 lookup maps (by problem number/id and by Chinese title)
  const pack = JSON.parse(fs.readFileSync(hot100Path, 'utf-8')) as {
    problems: Array<{ id: string; number: number; title: string }>;
  };
  const validIds = new Set(pack.problems.map((p) => p.id));
  const titleToId = new Map<string, string>();
  for (const p of pack.problems) {
    titleToId.set(p.title.trim(), p.id);
  }

  // 3. Paginate user's submission list (latest first) using fields supported by SubmissionDumpNode
  const latestSubBySlug = new Map<string, { id: string; title: string }>();
  const maxPages = 25; // up to 500 most recent submissions
  const pageSize = 20;

  const listQuery = `query submissionList($offset: Int!, $limit: Int!) {
    submissionList(offset: $offset, limit: $limit) {
      hasNext
      submissions {
        id
        title
        statusDisplay
        lang
      }
    }
  }`;

  let incomplete = false;
  for (let page = 0; page < maxPages; page++) {
    const res = await graphqlRequest(baseUrl, cookieHeader, cfg.csrfToken || '', listQuery, {
      offset: page * pageSize,
      limit: pageSize,
    });
    if (!res.ok) {
      if (page === 0) return { ok: false, error: res.error };
      incomplete = true;
      break;
    }

    const block = res.data?.submissionList as
      | {
          hasNext?: boolean;
          submissions?: Array<{
            id: string;
            title?: string;
            statusDisplay?: string;
            lang?: string;
          }>;
        }
      | undefined;

    const subs = block?.submissions || [];
    for (const sub of subs) {
      const status = (sub.statusDisplay || '').toLowerCase();
      if (status !== 'accepted' && status !== '通过') continue;

      const lang = (sub.lang || '').toLowerCase();
      if (!lang.includes('python') && lang !== 'py') continue;

      const key = (sub.title || String(sub.id)).trim();
      if (!latestSubBySlug.has(key)) {
        latestSubBySlug.set(key, {
          id: String(sub.id),
          title: (sub.title || '').trim(),
        });
      }
    }

    if (!block?.hasNext || latestSubBySlug.size >= 150) break;
    await sleep(200);
  }

  // 4. Fetch submission detail (code + questionFrontendId) and keep Hot 100 matches
  const solutions: Record<string, string> = {};
  const solvedIdSet = new Set<string>();
  const detailQuery =
    cfg.site === 'cn'
      ? `query submissionDetail($id: ID!) {
          submissionDetail(submissionId: $id) {
            code
            question {
              questionFrontendId
              translatedTitle
            }
          }
        }`
      : `query submissionDetails($id: Int!) {
          submissionDetails(submissionId: $id) {
            code
            question {
              questionFrontendId
              title
            }
          }
        }`;

  for (const [, subInfo] of latestSubBySlug.entries()) {
    const vars = cfg.site === 'cn' ? { id: subInfo.id } : { id: Number(subInfo.id) };
    const detailRes = await graphqlRequest(
      baseUrl,
      cookieHeader,
      cfg.csrfToken || '',
      detailQuery,
      vars
    );
    if (!detailRes.ok) incomplete = true;
    if (detailRes.ok) {
      const node = (detailRes.data?.submissionDetail ||
        detailRes.data?.submissionDetails) as
        | {
            code?: string;
            question?: {
              questionFrontendId?: string;
              translatedTitle?: string;
              title?: string;
            };
          }
        | undefined;
      const fid = node?.question?.questionFrontendId?.trim();
      const cnTitle = (node?.question?.translatedTitle || subInfo.title || '').trim();
      let pid: string | undefined;
      if (fid && validIds.has(fid)) {
        pid = fid;
      } else if (cnTitle && titleToId.has(cnTitle)) {
        pid = titleToId.get(cnTitle);
      }

      if (pid && !solutions[pid] && node?.code && node.code.trim()) {
        solvedIdSet.add(pid);
        solutions[pid] = node.code.trimEnd() + '\n';
      }
    }
    await sleep(140);
  }

  return {
    ok: true,
    incomplete,
    username: userStatus.username || '',
    syncedCount: Object.keys(solutions).length,
    solutions,
    solvedIds: Array.from(solvedIdSet),
  };
}
