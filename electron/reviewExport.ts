import { execFile } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

export interface ReviewSyncConfig {
  exportDir: string | null;
  autoExport: boolean;
  autoGitPush: boolean;
}

export interface ReviewExportInput {
  solvedIds: string[];
  starredIds: string[];
  reviewNotes: Record<string, string>;
  mySolutions: Record<string, string>;
  acCodes: Record<string, string>;
  solveRound?: number;
}

export interface ReviewExportResult {
  ok: boolean;
  filePath?: string;
  pushed?: boolean;
  message?: string;
  error?: string;
}

const DEFAULT_SYNC_CONFIG: ReviewSyncConfig = {
  exportDir: null,
  autoExport: false,
  autoGitPush: false,
};

export function loadReviewSyncConfig(userDataDir: string): ReviewSyncConfig {
  const filePath = path.join(userDataDir, 'review-sync.json');
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      exportDir:
        typeof parsed.exportDir === 'string' && fs.existsSync(parsed.exportDir)
          ? parsed.exportDir
          : null,
      autoExport: Boolean(parsed.autoExport),
      autoGitPush: Boolean(parsed.autoGitPush),
    };
  } catch {
    return { ...DEFAULT_SYNC_CONFIG };
  }
}

export function saveReviewSyncConfig(userDataDir: string, cfg: ReviewSyncConfig): boolean {
  const filePath = path.join(userDataDir, 'review-sync.json');
  try {
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        {
          exportDir: cfg.exportDir || null,
          autoExport: Boolean(cfg.autoExport),
          autoGitPush: Boolean(cfg.autoGitPush),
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

function runGit(args: string[], cwd: string): Promise<{ ok: boolean; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile('git', args, { cwd, timeout: 25000 }, (err, stdout, stderr) => {
      resolve({
        ok: !err,
        stdout: String(stdout || ''),
        stderr: String(stderr || (err ? err.message : '')),
      });
    });
  });
}

function escapeJsonForHtmlScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function buildMobileReviewHtml(
  hot100Path: string,
  solutionsPath: string,
  input: ReviewExportInput
): string {
  const pack = JSON.parse(fs.readFileSync(hot100Path, 'utf-8')) as {
    problems: Array<{
      id: string;
      number: number;
      title: string;
      difficulty: string;
      category: string;
      description: string;
      examples: Array<{ input: string; output: string }>;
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

  const items = pack.problems.map((p) => {
    const builtin = builtinSolutions[p.id];
    const mine = input.mySolutions?.[p.id] || input.acCodes?.[p.id] || '';
    const note = (input.reviewNotes?.[p.id] || '').trim();
    return {
      id: p.id,
      number: p.number,
      title: p.title,
      difficulty: p.difficulty,
      category: p.category,
      description: p.description,
      example: p.examples?.[0] || null,
      solved: solvedSet.has(p.id),
      starred: starredSet.has(p.id),
      note,
      approach: builtin?.approach || '',
      time: builtin?.timeComplexity || '-',
      space: builtin?.spaceComplexity || '-',
      myCode: mine,
      stdCode: builtin?.code || '',
    };
  });

  const payload = {
    updatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
    solveRound: input.solveRound || 1,
    total: items.length,
    solvedCount: items.filter((i) => i.solved).length,
    starredCount: items.filter((i) => i.starred).length,
    items,
  };

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="theme-color" content="#181a1f" />
<title>CodeFloat 手机复习册 · Hot 100</title>
<style>
  :root {
    --bg: #f4f6f9; --card: #ffffff; --sub: #f8fafc; --border: #e2e8f0;
    --text: #1e293b; --muted: #64748b; --accent: #2563eb; --accent-bg: rgba(37,99,235,.1);
    --green: #16a34a; --green-bg: rgba(22,163,74,.11); --amber: #d97706; --amber-bg: rgba(217,119,6,.12);
    --red: #dc2626; --red-bg: rgba(220,38,38,.1); --code-bg: #f1f5f9;
  }
  [data-theme="dark"] {
    --bg: #14171c; --card: #1d2129; --sub: #181b22; --border: #2c3240;
    --text: #e6ebf5; --muted: #94a3b8; --accent: #528bff; --accent-bg: rgba(82,139,255,.16);
    --green: #4ade80; --green-bg: rgba(74,222,128,.12); --amber: #fbbf24; --amber-bg: rgba(251,191,36,.15);
    --red: #f87171; --red-bg: rgba(248,113,113,.15); --code-bg: #13161c;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: var(--bg); color: var(--text); font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif; font-size: 14px; line-height: 1.55; padding-bottom: 48px; }
  .header { position: sticky; top: 0; z-index: 20; background: var(--card); border-bottom: 1px solid var(--border); padding: 12px 14px 10px; }
  .top-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
  .title { font-weight: 700; font-size: 16px; }
  .meta { font-size: 12px; color: var(--muted); }
  .theme-btn { border: 1px solid var(--border); background: var(--sub); color: var(--text); border-radius: 8px; padding: 4px 10px; font-size: 12px; cursor: pointer; }
  .search { width: 100%; border: 1px solid var(--border); background: var(--sub); color: var(--text); border-radius: 8px; padding: 8px 10px; font-size: 13.5px; outline: none; margin-bottom: 8px; }
  .search:focus { border-color: var(--accent); }
  .pills { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
  .pills::-webkit-scrollbar { display: none; }
  .pill { flex-shrink: 0; border: 1px solid var(--border); background: var(--sub); color: var(--muted); border-radius: 99px; padding: 4px 11px; font-size: 12px; cursor: pointer; }
  .pill.active { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
  .list { max-width: 760px; margin: 10px auto 0; padding: 0 12px; display: flex; flex-direction: column; gap: 10px; }
  .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
  .card-head { padding: 12px 14px; cursor: pointer; display: flex; flex-direction: column; gap: 5px; }
  .card-title-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .card-title { font-weight: 600; font-size: 14.5px; }
  .badges { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
  .diff { font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 5px; }
  .diff-Easy { color: var(--green); background: var(--green-bg); }
  .diff-Medium { color: var(--amber); background: var(--amber-bg); }
  .diff-Hard { color: var(--red); background: var(--red-bg); }
  .desc { font-size: 12.5px; color: var(--muted); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .card.open .desc { -webkit-line-clamp: unset; color: var(--text); }
  .card-body { display: none; border-top: 1px solid var(--border); padding: 12px 14px; background: var(--sub); flex-direction: column; gap: 10px; }
  .card.open .card-body { display: flex; }
  .note-box { background: var(--accent-bg); border-left: 3px solid var(--accent); border-radius: 6px; padding: 8px 10px; font-size: 13px; white-space: pre-wrap; }
  .note-label { font-size: 11px; font-weight: 700; color: var(--accent); margin-bottom: 3px; }
  .metrics { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; justify-content: space-between; }
  .metric { font-size: 11.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--card); border: 1px solid var(--border); border-radius: 99px; padding: 2px 8px; color: var(--muted); }
  .code-bar { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .seg { display: inline-flex; background: var(--card); border: 1px solid var(--border); border-radius: 7px; padding: 2px; }
  .seg button { border: none; background: transparent; color: var(--muted); font-size: 11.5px; padding: 3px 8px; border-radius: 5px; cursor: pointer; }
  .seg button.active { background: var(--accent); color: #fff; font-weight: 500; }
  .copy-btn { border: 1px solid var(--border); background: var(--card); color: var(--text); border-radius: 6px; padding: 3px 9px; font-size: 11.5px; cursor: pointer; }
  pre { background: var(--code-bg); border: 1px solid var(--border); border-radius: 8px; padding: 10px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.55; overflow-x: auto; white-space: pre; }
  .empty { text-align: center; color: var(--muted); padding: 36px 12px; }
</style>
</head>
<body>
<header class="header">
  <div class="top-row">
    <div>
      <div class="title">CodeFloat 复习册</div>
      <div class="meta" id="meta"></div>
    </div>
    <button class="theme-btn" id="themeBtn">切换主题</button>
  </div>
  <input class="search" id="search" placeholder="搜索题号、标题、口诀或模块（如 146、接雨水）..." />
  <div class="pills" id="pills"></div>
</header>
<main class="list" id="list"></main>
<script>
const DATA = ${escapeJsonForHtmlScript(payload)};
let activeFilter = 'ALL';
let query = '';
const openSet = new Set();
const codeTabMap = {};

const savedTheme = localStorage.getItem('cf-rev-theme') || (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
document.documentElement.dataset.theme = savedTheme;
document.getElementById('themeBtn').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('cf-rev-theme', next);
};

document.getElementById('meta').textContent =
  '第 ' + DATA.solveRound + ' 轮 · 已刷 ' + DATA.solvedCount + '/' + DATA.total + ' · ⭐ ' + DATA.starredCount + ' · 更新于 ' + DATA.updatedAt;

const categories = Array.from(new Set(DATA.items.map(i => i.category)));
const pillDefs = [
  { id: 'ALL', label: '全部 (' + DATA.total + ')' },
  { id: 'STARRED', label: '⭐ 标星 (' + DATA.starredCount + ')' },
  { id: 'SOLVED', label: '✅ 已刷 (' + DATA.solvedCount + ')' },
  { id: 'HAS_NOTE', label: '💡 有口诀 (' + DATA.items.filter(i => i.note).length + ')' },
  ...categories.map(c => ({ id: 'CAT:' + c, label: c }))
];

function renderPills() {
  const box = document.getElementById('pills');
  box.innerHTML = '';
  for (const p of pillDefs) {
    const b = document.createElement('button');
    b.className = 'pill' + (activeFilter === p.id ? ' active' : '');
    b.textContent = p.label;
    b.onclick = () => { activeFilter = p.id; renderPills(); renderList(); };
    box.appendChild(b);
  }
}

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function renderList() {
  const q = query.trim().toLowerCase();
  const filtered = DATA.items.filter(it => {
    if (activeFilter === 'STARRED' && !it.starred) return false;
    if (activeFilter === 'SOLVED' && !it.solved) return false;
    if (activeFilter === 'HAS_NOTE' && !it.note) return false;
    if (activeFilter.startsWith('CAT:') && it.category !== activeFilter.slice(4)) return false;
    if (q) {
      const hay = (it.number + ' ' + it.title + ' ' + it.category + ' ' + it.note + ' ' + it.approach).toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const list = document.getElementById('list');
  if (!filtered.length) {
    list.innerHTML = '<div class="empty">没有匹配的题目</div>';
    return;
  }

  list.innerHTML = filtered.map(it => {
    const isOpen = openSet.has(it.id);
    const hasMine = Boolean(it.myCode);
    const tab = codeTabMap[it.id] || (hasMine ? 'mine' : 'std');
    const code = tab === 'mine' && hasMine ? it.myCode : it.stdCode;
    const prefix = (it.solved ? '✅ ' : '') + (it.starred ? '⭐ ' : '');
    const noteContent = it.note || it.approach;
    const noteTitle = it.note ? '💡 我的易记口诀' : '💡 核心思路';
    return '<article class="card' + (isOpen ? ' open' : '') + '" data-id="' + it.id + '">' +
      '<div class="card-head" onclick="toggleCard(\\'' + it.id + '\\')">' +
        '<div class="card-title-row">' +
          '<span class="card-title">' + prefix + '#' + it.number + ' ' + escapeHtml(it.title) + '</span>' +
          '<span class="badges"><span class="diff diff-' + it.difficulty + '">' + it.difficulty + '</span></span>' +
        '</div>' +
        '<div class="desc">' + escapeHtml(it.description) + '</div>' +
      '</div>' +
      '<div class="card-body">' +
        (noteContent ? '<div class="note-box"><div class="note-label">' + noteTitle + '</div>' + escapeHtml(noteContent) + '</div>' : '') +
        '<div class="metrics"><div><span class="metric">时间 ' + escapeHtml(it.time) + '</span> <span class="metric">空间 ' + escapeHtml(it.space) + '</span></div>' +
        '<div class="code-bar">' +
          (hasMine ? '<div class="seg"><button class="' + (tab === 'mine' ? 'active' : '') + '" onclick="setTab(\\'' + it.id + '\\',\\'mine\\')">我的答案</button><button class="' + (tab === 'std' ? 'active' : '') + '" onclick="setTab(\\'' + it.id + '\\',\\'std\\')">标准题解</button></div>' : '') +
          '<button class="copy-btn" onclick="copyCode(\\'' + it.id + '\\')">复制</button>' +
        '</div></div>' +
        '<pre>' + escapeHtml(code) + '</pre>' +
      '</div>' +
    '</article>';
  }).join('');
}

window.toggleCard = (id) => {
  if (openSet.has(id)) openSet.delete(id); else openSet.add(id);
  renderList();
};
window.setTab = (id, t) => {
  codeTabMap[id] = t;
  renderList();
};
window.copyCode = (id) => {
  const it = DATA.items.find(x => x.id === id);
  if (!it) return;
  const tab = codeTabMap[id] || (it.myCode ? 'mine' : 'std');
  const code = tab === 'mine' && it.myCode ? it.myCode : it.stdCode;
  navigator.clipboard.writeText(code).catch(() => {});
};

document.getElementById('search').addEventListener('input', (e) => {
  query = e.target.value;
  renderList();
});

renderPills();
renderList();
</script>
</body>
</html>`;
}

export async function exportAndSyncReviewPage(
  userDataDir: string,
  hot100Path: string,
  solutionsPath: string,
  input: ReviewExportInput,
  overrideConfig?: ReviewSyncConfig
): Promise<ReviewExportResult> {
  const cfg = overrideConfig || loadReviewSyncConfig(userDataDir);
  if (!cfg.exportDir || !fs.existsSync(cfg.exportDir)) {
    return {
      ok: false,
      error: '请先在设置中选择手机复习卡片的输出目录（如你的 GitHub Pages 本地仓库目录）。',
    };
  }

  const outPath = path.join(cfg.exportDir, 'index.html');
  try {
    const html = buildMobileReviewHtml(hot100Path, solutionsPath, input);
    fs.writeFileSync(outPath, html, 'utf-8');
  } catch (err) {
    return {
      ok: false,
      error: `生成复习网页失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!cfg.autoGitPush) {
    return {
      ok: true,
      filePath: outPath,
      pushed: false,
      message: `已更新 ${outPath}`,
    };
  }

  // Optional auto git commit & push if exportDir is a git repository
  const isRepo = await runGit(['rev-parse', '--is-inside-work-tree'], cfg.exportDir);
  if (!isRepo.ok) {
    return {
      ok: true,
      filePath: outPath,
      pushed: false,
      message: '已生成 index.html（当前目录不是 Git 仓库，未执行 push）',
    };
  }

  await runGit(['add', 'index.html'], cfg.exportDir);
  const diffCheck = await runGit(['diff', '--cached', '--quiet', '--', 'index.html'], cfg.exportDir);
  if (diffCheck.ok) {
    return {
      ok: true,
      filePath: outPath,
      pushed: false,
      message: '复习卡片已是最新，无需重复推送',
    };
  }

  const commitRes = await runGit(
    ['commit', '-m', `chore: update CodeFloat review notes (${new Date().toISOString().slice(0, 16)})`],
    cfg.exportDir
  );
  if (!commitRes.ok) {
    return {
      ok: false,
      filePath: outPath,
      error: `已生成 index.html，但 git commit 失败：${commitRes.stderr.slice(0, 140)}`,
    };
  }

  const pushRes = await runGit(['push'], cfg.exportDir);
  if (!pushRes.ok) {
    return {
      ok: false,
      filePath: outPath,
      error: `已本地提交，但 git push 失败：${pushRes.stderr.slice(0, 140)}`,
    };
  }

  return {
    ok: true,
    filePath: outPath,
    pushed: true,
    message: '已生成 index.html 并自动推送至 GitHub Pages（约 30–60 秒生效）',
  };
}
