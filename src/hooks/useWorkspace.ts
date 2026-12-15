import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SetStateAction } from 'react';
import { bridge } from '../lib/bridge';
import { draftKeyFor } from '../lib/problemTemplate';
import type { ProblemPack, WorkspaceState } from '../types';

const DEFAULT_FREE_CODE = `# 自由写代码模式 (Python)
# 点击「直接运行」或按 Cmd+Enter 查看输出与错误检查

def greet(name: str) -> str:
    return f"Hello, {name}!"

print(greet("CodeFloat"))
`;

export type Workspace = Required<Omit<WorkspaceState, 'freeCode'>>;
export type UpdateWorkspace = <K extends keyof Workspace>(
  key: K,
  next: SetStateAction<Workspace[K]>
) => void;
type Status = 'loading' | 'ready' | 'read-error';

const defaults: Workspace = {
  freeDrafts: [{ id: 'free', title: '草稿 1', code: DEFAULT_FREE_CODE }],
  activeFreeId: 'free',
  inputs: {},
  savedCases: {},
  practice: {},
  problemCodes: {},
  acCodes: {},
  mySolutions: {},
  reviewNotes: {},
  solvedIds: [],
  starredIds: [],
  solveRound: 1,
  lastMode: 'free',
  lastCategory: 'ALL',
  lastProblemId: '',
  wordWrap: true,
  fontSize: 13.5,
  theme: 'system',
  codeStyle: 'class',
  viewStyle: 'standard',
  lastStealthStyle: 'vscode',
  windowOpacity: 1,
  dimOnBlur: false,
};

function isDictionary(value: unknown) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isStringMap(value: unknown): value is Record<string, string> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.values(value).every((item) => typeof item === 'string')
  );
}

export function restoreWorkspace(saved: WorkspaceState, pack: ProblemPack | null): Workspace {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('工作区格式异常');
  }
  const { freeCode, ...rest } = saved;
  const ws = { ...defaults, ...rest };
  if (saved.freeDrafts === undefined && typeof freeCode === 'string') {
    ws.freeDrafts = [{ id: 'free', title: '草稿 1', code: freeCode }];
  }
  const idLists = [ws.solvedIds, ws.starredIds];
  if (
    (freeCode !== undefined && typeof freeCode !== 'string') ||
    !Array.isArray(ws.freeDrafts) ||
    !ws.freeDrafts.length ||
    !ws.freeDrafts.every(
      (d) =>
        typeof d?.id === 'string' &&
        /^free(?:-[\w-]+)?$/.test(d.id) &&
        typeof d.title === 'string' &&
        typeof d.code === 'string'
    ) ||
    new Set(ws.freeDrafts.map((d) => d.id)).size !== ws.freeDrafts.length ||
    !isStringMap(ws.inputs) ||
    !isDictionary(ws.savedCases) ||
    !isDictionary(ws.practice) ||
    !Object.values(ws.savedCases).every(
      (list) =>
        Array.isArray(list) && list.every((c) => typeof c?.name === 'string' && typeof c.input === 'string')
    ) ||
    !Object.values(ws.practice).every(
      (r) =>
        Number.isFinite(r?.dueAt) &&
        Number.isInteger(r.attempts) &&
        Number.isInteger(r.passes) &&
        Number.isInteger(r.level) &&
        r.level >= 0 &&
        r.level <= 4 &&
        Number.isFinite(r.lastAt) &&
        typeof r.lastPassed === 'boolean' &&
        (r.history === undefined ||
          (Array.isArray(r.history) &&
            r.history.every(
              (h) =>
                Number.isFinite(h?.at) &&
                typeof h.passed === 'boolean' &&
                typeof h.assisted === 'boolean' &&
                ['class', 'acm'].includes(h.style)
            ))) &&
        Array.isArray(r.mistakes) &&
        r.mistakes.every((m) => typeof m?.code === 'string' && typeof m.reason === 'string')
    ) ||
    ![ws.problemCodes, ws.acCodes, ws.mySolutions, ws.reviewNotes].every(isStringMap) ||
    !idLists.every((ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string')) ||
    !Number.isInteger(ws.solveRound) ||
    ws.solveRound < 1
  ) {
    throw new Error('草稿或进度格式异常');
  }

  if (!ws.freeDrafts.some((d) => d.id === ws.activeFreeId)) ws.activeFreeId = ws.freeDrafts[0].id;

  // Migrate legacy drafts keyed by problem ID without replacing newer per-style drafts.
  ws.problemCodes = { ...ws.problemCodes };
  const legacyStyle = saved.codeStyle === 'class' ? 'class' : 'acm';
  for (const problem of pack?.problems ?? []) {
    const legacy = ws.problemCodes[problem.id];
    if (legacy === undefined) continue;
    const key = draftKeyFor(problem, legacyStyle);
    if (problem.id === ws.lastProblemId && !saved.codeStyle) ws.codeStyle = legacyStyle;
    ws.problemCodes[key] ??= legacy;
    delete ws.problemCodes[problem.id];
  }
  if (pack && !pack.problems.some((p) => p.id === ws.lastProblemId)) {
    ws.lastProblemId = pack.problems[0]?.id ?? '';
  }
  if (!pack || ws.lastMode !== 'problem') ws.lastMode = 'free';
  if (
    typeof ws.lastCategory !== 'string' ||
    (pack && !pack.problems.some((p) => p.category === ws.lastCategory))
  )
    ws.lastCategory = defaults.lastCategory;
  if (!['system', 'dark', 'light'].includes(ws.theme)) ws.theme = defaults.theme;
  if (!['standard', 'zen', 'vscode'].includes(ws.viewStyle)) ws.viewStyle = defaults.viewStyle;
  if (ws.lastStealthStyle !== 'zen') ws.lastStealthStyle = 'vscode';
  if (ws.codeStyle !== 'acm') ws.codeStyle = 'class';
  if (!Number.isFinite(ws.fontSize) || ws.fontSize <= 0) ws.fontSize = defaults.fontSize;
  if (typeof ws.wordWrap !== 'boolean') ws.wordWrap = defaults.wordWrap;
  if (typeof ws.dimOnBlur !== 'boolean') ws.dimOnBlur = defaults.dimOnBlur;
  ws.windowOpacity = Number.isFinite(ws.windowOpacity)
    ? Math.min(1, Math.max(0.35, ws.windowOpacity))
    : defaults.windowOpacity;
  return ws;
}

export function useWorkspace() {
  const [workspace, setWorkspace] = useState(defaults);
  const [pack, setPack] = useState<ProblemPack | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [warning, setWarning] = useState('');
  const saved = useRef(defaults);

  useEffect(() => {
    let active = true;
    async function load() {
      const [problems, drafts] = await Promise.allSettled([
        Promise.resolve().then(bridge.loadProblems),
        Promise.resolve().then(bridge.loadWorkspace),
      ]);
      if (!active) return;
      const data = problems.status === 'fulfilled' ? problems.value : null;
      const loaded = Array.isArray(data?.problems) && data.problems.length ? data : null;
      setPack(loaded);
      try {
        if (drafts.status === 'rejected') throw drafts.reason;
        if (!loaded) throw new Error('题库读取失败');
        const restored = restoreWorkspace(drafts.value, loaded);
        await bridge.initializeWorkspace(restored);
        if (!active) return;
        saved.current = restored;
        setWorkspace(restored);
        setStatus('ready');
      } catch {
        if (!active) return;
        setStatus('read-error');
        setWarning(
          (loaded ? '工作区读取失败' : '本地数据读取失败') +
            '，已暂停自动保存。请将新代码另存为文件，检查本地数据后重启。'
        );
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const update = useCallback(<K extends keyof Workspace>(key: K, next: SetStateAction<Workspace[K]>) => {
    setWorkspace((prev) => {
      const value = typeof next === 'function' ? next(prev[key]) : next;
      return Object.is(value, prev[key]) ? prev : { ...prev, [key]: value };
    });
  }, []);

  // Only changed snapshots are eligible for writes. Never persist fallback state after a failed load.
  useLayoutEffect(() => {
    if (status === 'loading' || workspace === saved.current) return;
    let active = true;
    const writable = status === 'ready';
    const timer = writable
      ? window.setTimeout(async () => {
          let ok = false;
          try {
            ok = await bridge.saveWorkspace(workspace);
          } catch {
            // Keep the current snapshot dirty so closing the window retries the write.
          }
          if (!active) return;
          if (ok) saved.current = workspace;
          setWarning(ok ? '' : '自动保存失败，修改尚未写入。请检查磁盘空间和权限，或另存为文件。');
        }, 500)
      : undefined;

    // An async IPC reply cannot be awaited during window teardown.
    function beforeUnload(event: BeforeUnloadEvent) {
      if (workspace === saved.current) return;
      try {
        if (writable && bridge.flushWorkspace(workspace)) {
          saved.current = workspace;
          return;
        }
      } catch {
        // An unavailable bridge must not bypass the unsaved-changes dialog.
      }
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [status, workspace]);

  return { workspace, update, pack, status, warning };
}
