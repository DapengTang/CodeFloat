import { useCallback, useEffect, useRef, useState } from 'react';
import { bridge } from '../lib/bridge';
import { formatAcmStdin } from '../lib/problemTemplate';
import type { CodeDiagnostic, CodeStyleMode, ExecutionResult, Problem } from '../types';
import type { UpdateWorkspace, Workspace } from './useWorkspace';
import type { ResultTab } from '../components/ResultPanel';

type RunRecord = { code: string; input: string | null; result: ExecutionResult };
const none: CodeDiagnostic[] = [];

export function useExecution(
  workspace: Workspace,
  update: UpdateWorkspace,
  draftKey: string,
  activeCode: string,
  problem: Problem | null,
  isStealth: boolean,
  openTerminal: (tab: 'output' | 'tests') => void,
  onJudge: (problem: Problem, code: string, style: CodeStyleMode, result: ExecutionResult) => void,
  showToast: (message: string) => void
) {
  const [runs, setRuns] = useState<Record<string, RunRecord>>({});
  const [tabs, setTabs] = useState<Record<string, ResultTab>>({});
  const [running, setRunning] = useState(false);
  const busy = useRef(false);
  const [resultCollapsed, setResultCollapsed] = useState(false);
  const [customInputError, setCustomInputError] = useState<string | null>(null);
  const [focusLineRequest, setFocusLineRequest] = useState<{ line: number; seq: number } | null>(null);
  useEffect(() => {
    setCustomInputError(null);
    setFocusLineRequest(null);
  }, [draftKey]);

  const setActiveTab = useCallback(
    (tab: ResultTab) => {
      setTabs((prev) => ({ ...prev, [draftKey]: tab }));
    },
    [draftKey]
  );
  const activeTab = tabs[draftKey] ?? (problem ? 'statement' : 'output');
  const useAcmStdin = !problem || (workspace.codeStyle === 'acm' && problem.judgeType !== 'class_design');
  const defaultInput = !problem
    ? ''
    : useAcmStdin
      ? formatAcmStdin(problem)
      : JSON.stringify(problem.testCases[0]?.args ?? []);
  const runInput = workspace.inputs[draftKey] ?? defaultInput;
  const setInput = (value: string) => {
    setCustomInputError(null);
    update('inputs', (prev) => ({ ...prev, [draftKey]: value }));
  };
  const record = runs[draftKey];
  const result = record?.result;
  const stale =
    !!record && (record.code !== activeCode || (record.input !== null && record.input !== runInput));
  const diagnostics = stale ? none : (result?.diagnostics ?? none);

  async function execute(mode: 'run' | 'compare') {
    if (busy.current || (mode === 'compare' && !problem)) return;
    const compare = mode === 'compare';
    if (!isStealth) setResultCollapsed(false);
    setCustomInputError(null);
    setActiveTab(compare ? 'compare' : 'output');
    if (isStealth) openTerminal(compare ? 'tests' : 'output');
    let customArgs: unknown[] | null = null;
    if (!compare && !useAcmStdin && runInput.trim()) {
      try {
        const parsed = JSON.parse(runInput);
        if (!Array.isArray(parsed)) throw new Error();
        customArgs = parsed;
      } catch {
        setCustomInputError('请输入 JSON 参数数组，例如 [[2,7,11,15], 9]');
        return;
      }
    }
    busy.current = true;
    setRunning(true);
    try {
      let res: ExecutionResult;
      try {
        res = await bridge.executePython({
          mode,
          code: activeCode,
          problem,
          customArgs,
          stdinText: !compare && useAcmStdin ? runInput : null,
        });
      } catch (error) {
        res = {
          ok: false,
          mode,
          durationMs: 0,
          stdout: '',
          stderr: '',
          diagnostics: [{ kind: 'runtime', line: 1, col: 1, title: '执行失败', message: String(error) }],
        };
      }
      setRuns((prev) => ({
        ...prev,
        [draftKey]: {
          code: activeCode,
          input: compare ? null : runInput,
          result: res,
        },
      }));
      if (compare && problem) {
        if (!res.testResults?.length) {
          setActiveTab('output');
          if (isStealth) openTerminal('output');
        }
        onJudge(problem, activeCode, useAcmStdin ? 'acm' : 'class', res);
        if (res.summary?.allPassed) showToast('本地用例全部通过，已记录 #' + problem.number + ' 快照');
      }
    } finally {
      busy.current = false;
      setRunning(false);
    }
  }

  function clearRun(key: string) {
    setRuns((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setTabs((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }
  return {
    running,
    result,
    record,
    stale,
    diagnostics,
    activeTab,
    setActiveTab,
    resultCollapsed,
    setResultCollapsed,
    customInputError,
    useAcmStdin,
    runInput,
    setInput,
    resetInput: () => setInput(defaultInput),
    clearRun,
    handleRunDirect: () => execute('run'),
    handleCompareAnswer: () => execute('compare'),
    stop: () => bridge.stopPython().catch(() => showToast('停止失败，请等待本次运行结束')),
    focusLineRequest,
    jumpToLine: (line: number) => setFocusLineRequest((prev) => ({ line, seq: (prev?.seq ?? 0) + 1 })),
  };
}
