import { spawn } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export interface FeishuSyncConfig {
  docToken: string;
  docUrl: string;
  autoSync: boolean;
  onlyTouched: boolean;
  larkCliPath: string;
}

export interface FeishuSyncInput {
  solvedIds: string[];
  starredIds: string[];
  reviewNotes: Record<string, string>;
  mySolutions: Record<string, string>;
  acCodes: Record<string, string>;
  solveRound?: number;
}

export interface FeishuSyncResult {
  ok: boolean;
  docToken?: string;
  docUrl?: string;
  syncedCount?: number;
  message?: string;
  error?: string;
}

function resolveDefaultLarkCli(): string {
  const homeBin = path.join(os.homedir(), '.local', 'bin', 'lark-cli');
  if (fs.existsSync(homeBin)) return homeBin;
  return 'lark-cli';
}

const DEFAULT_FEISHU_CONFIG: FeishuSyncConfig = {
  docToken: '',
  docUrl: '',
  autoSync: false,
  onlyTouched: true,
  larkCliPath: resolveDefaultLarkCli(),
};

export function loadFeishuSyncConfig(userDataDir: string): FeishuSyncConfig {
  const filePath = path.join(userDataDir, 'feishu-sync.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      docToken: typeof parsed.docToken === 'string' ? parsed.docToken.trim() : '',
      docUrl: typeof parsed.docUrl === 'string' ? parsed.docUrl.trim() : '',
      autoSync: Boolean(parsed.autoSync),
      onlyTouched: parsed.onlyTouched !== false,
      larkCliPath:
        typeof parsed.larkCliPath === 'string' && parsed.larkCliPath.trim()
          ? parsed.larkCliPath.trim()
          : resolveDefaultLarkCli(),
    };
  } catch {
    return { ...DEFAULT_FEISHU_CONFIG };
  }
}

export function saveFeishuSyncConfig(userDataDir: string, cfg: FeishuSyncConfig): boolean {
  const filePath = path.join(userDataDir, 'feishu-sync.json');
  try {
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        {
          docToken: (cfg.docToken || '').trim(),
          docUrl: (cfg.docUrl || '').trim(),
          autoSync: Boolean(cfg.autoSync),
          onlyTouched: cfg.onlyTouched !== false,
          larkCliPath: (cfg.larkCliPath || resolveDefaultLarkCli()).trim(),
        },
        null,
        2
      ),
      'utf-8'
    );
    return true;
  } catch {
    return false;
  }
}

function runLarkCli(
  cliPath: string,
  args: string[],
  stdinContent?: string
): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      PATH: `${path.join(os.homedir(), '.local', 'bin')}:/usr/local/bin:/opt/homebrew/bin:${process.env.PATH || ''}`,
    };
    const child = spawn(cliPath, args, { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        resolve({ ok: false, stdout, stderr: 'lark-cli 执行超时（45秒）' });
      }
    }, 45000);

    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: false, stdout, stderr: err.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, stderr });
    });

    child.stdin.on('error', err => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        child.kill();
        resolve({ok: false, stdout, stderr: err.message});
      }
    });
    if (stdinContent !== undefined) {
      child.stdin.write(stdinContent, 'utf-8');
    }
    child.stdin.end();
  });
}

export function buildFeishuReviewMarkdown(
  hot100Path: string,
  solutionsPath: string,
  input: FeishuSyncInput,
  onlyTouched: boolean
): { markdown: string; count: number } {
  const pack = JSON.parse(fs.readFileSync(hot100Path, 'utf-8')) as {
    problems: Array<{
      id: string;
      number: number;
      title: string;
      difficulty: string;
      category: string;
      description: string;
    }>;
  };

  let builtinSolutions: Record<
    string,
    { approach: string; timeComplexity: string; spaceComplexity: string; code: string }
  > = {};
  try {
    builtinSolutions = JSON.parse(fs.readFileSync(solutionsPath, 'utf-8'));
  } catch {
    // ignore
  }

  const solvedSet = new Set(input.solvedIds || []);
  const starredSet = new Set(input.starredIds || []);
  const nowStr = new Date().toLocaleString('zh-CN', { hour12: false });

  const grouped = new Map<string, typeof pack.problems>();
  let includedCount = 0;

  for (const p of pack.problems) {
    const hasSolved = solvedSet.has(p.id);
    const hasStar = starredSet.has(p.id);
    const hasNote = Boolean((input.reviewNotes?.[p.id] || '').trim());
    const hasMine = Boolean(input.mySolutions?.[p.id] || input.acCodes?.[p.id]);

    if (onlyTouched && !hasSolved && !hasStar && !hasNote && !hasMine) {
      continue;
    }
    const list = grouped.get(p.category) || [];
    list.push(p);
    grouped.set(p.category, list);
    includedCount++;
  }

  const lines: string[] = [];
  lines.push('# CodeFloat · Hot 100 复习册');
  lines.push('');
  lines.push(
    `> 第 ${input.solveRound || 1} 轮 · 已刷 **${solvedSet.size}/100** · ⭐ 标星 **${starredSet.size}** · 本页收录 **${includedCount}** 题 · 更新于 ${nowStr}`
  );
  lines.push('');

  if (includedCount === 0) {
    lines.push('目前还没有已刷、标星或写过口诀的题目。在 CodeFloat 里 AC 一道题、点 ⭐ 标星或写一句「易记口诀」后，这里会自动同步更新。');
    lines.push('');
    return { markdown: lines.join('\n'), count: 0 };
  }

  for (const [cat, items] of grouped.entries()) {
    lines.push(`## ${cat}（${items.length}）`);
    lines.push('');
    for (const p of items) {
      const tags: string[] = [];
      if (solvedSet.has(p.id)) tags.push('✅');
      if (starredSet.has(p.id)) tags.push('⭐');
      const prefix = tags.length > 0 ? tags.join(' ') + ' ' : '';
      lines.push(`### ${prefix}#${p.number} ${p.title}（${p.difficulty}）`);
      lines.push('');

      const note = (input.reviewNotes?.[p.id] || '').trim();
      const builtin = builtinSolutions[p.id];
      if (note) {
        lines.push(`> 💡 **易记口诀**：${note.replace(/\n+/g, '\n> ')}`);
        lines.push('');
      } else if (builtin?.approach) {
        lines.push(`> 💡 **核心思路**：${builtin.approach}`);
        lines.push('');
      }

      if (builtin) {
        lines.push(`- 复杂度：时间 \`${builtin.timeComplexity}\` / 空间 \`${builtin.spaceComplexity}\``);
      }
      lines.push(`- 题意：${p.description}`);
      lines.push('');

      const myCode = input.mySolutions?.[p.id] || input.acCodes?.[p.id];
      const codeToShow = myCode || builtin?.code || '';
      if (codeToShow) {
        lines.push(myCode ? '**我的题解代码：**' : '**参考代码：**');
        lines.push('```python');
        lines.push(codeToShow.trimEnd());
        lines.push('```');
        lines.push('');
      }
    }
  }

  return { markdown: lines.join('\n'), count: includedCount };
}

export async function createFeishuReviewDoc(
  userDataDir: string,
  title = 'CodeFloat · Hot 100 复习册'
): Promise<FeishuSyncResult> {
  const cfg = loadFeishuSyncConfig(userDataDir);
  const initMd = `# ${title}\n\n> 由 CodeFloat 自动同步维护。\n`;
  try {
    const res = await runLarkCli(
      cfg.larkCliPath,
      [
        'docs',
        '+create',
        '--as',
        'user',
        '--title',
        title,
        '--doc-format',
        'markdown',
        '--content',
        '-',
      ],
      initMd
    );
    if (!res.ok) {
      return { ok: false, error: `创建飞书文档失败：${res.stderr.slice(0, 200)}` };
    }
    const parsed = JSON.parse(res.stdout);
    const doc = parsed?.data?.document;
    if (!doc?.document_id) {
      return { ok: false, error: '飞书未返回 document_id' };
    }
    const nextCfg: FeishuSyncConfig = {
      ...cfg,
      docToken: doc.document_id,
      docUrl: doc.url || '',
      autoSync: true,
    };
    saveFeishuSyncConfig(userDataDir, nextCfg);
    return {
      ok: true,
      docToken: doc.document_id,
      docUrl: doc.url || '',
      message: '已新建飞书复习文档并开启自动同步',
    };
  } catch (err) {
    return {
      ok: false,
      error: `创建飞书文档异常：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function syncToFeishuDoc(
  userDataDir: string,
  hot100Path: string,
  solutionsPath: string,
  input: FeishuSyncInput,
  overrideConfig?: FeishuSyncConfig
): Promise<FeishuSyncResult> {
  const cfg = overrideConfig || loadFeishuSyncConfig(userDataDir);
  if (!cfg.docToken) {
    return {
      ok: false,
      error: '尚未绑定飞书文档，请先点击「新建飞书复习文档」或填入已有文档 Token。',
    };
  }

  const { markdown, count } = buildFeishuReviewMarkdown(
    hot100Path,
    solutionsPath,
    input,
    cfg.onlyTouched
  );

  try {
    const res = await runLarkCli(
      cfg.larkCliPath,
      [
        'docs',
        '+update',
        '--as',
        'user',
        '--doc',
        cfg.docToken,
        '--command',
        'overwrite',
        '--doc-format',
        'markdown',
        '--content',
        '-',
      ],
      markdown
    );
    if (!res.ok) {
      return {
        ok: false,
        error: `飞书同步失败：${res.stderr.slice(0, 220) || res.stdout.slice(0, 220)}`,
      };
    }
    return {
      ok: true,
      docToken: cfg.docToken,
      docUrl: cfg.docUrl,
      syncedCount: count,
      message: `已同步 ${count} 道题到飞书复习文档`,
    };
  } catch (err) {
    return {
      ok: false,
      error: `飞书同步异常：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
