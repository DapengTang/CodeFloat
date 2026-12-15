import { useCallback, useEffect, useRef, useState } from 'react';
import { bridge } from '../lib/bridge';
import type {
  AiAction,
  AiAnalyzeResponse,
  AiConfig,
  AiQuestion,
  CodeQuote,
  Problem,
  ProblemPack,
  ReferenceSolution,
} from '../types';
import type { Workspace, UpdateWorkspace } from './useWorkspace';
import type { useExecution } from './useExecution';

type Scope = 'selection' | 'file' | 'none';
type Prompt = { question: string; quote?: CodeQuote; scope: Scope };
type Turn = Prompt & { answer: string };
type Thread = {
  input: string;
  turns: Turn[];
  pending?: Prompt;
  error?: string;
  followUp: boolean;
};
const emptyThread: Thread = { input: '', turns: [], followUp: true };

// A narrower selection must never reattach a previous whole-file conversation.
export function matchingHistory(turns: Turn[], scope: Scope, quote?: CodeQuote): AiQuestion['history'] {
  const history: AiQuestion['history'] = [];
  for (let i = turns.length - 1; i >= 0 && history.length < 6; i--) {
    const turn = turns[i];
    if (
      turn.scope !== scope ||
      turn.quote?.code !== quote?.code ||
      turn.quote?.startLine !== quote?.startLine ||
      turn.quote?.endLine !== quote?.endLine
    )
      break;
    history.unshift({ question: turn.question, answer: turn.answer });
  }
  return history;
}

function useDraftChat(
  draftKey: string,
  activeCode: string,
  showChat: () => void,
  markHelp: (key: string) => void
) {
  const [threads, setThreads] = useState<Record<string, Thread>>({});
  const thread = threads[draftKey] ?? emptyThread;
  const [target, setTarget] = useState<{ key: string; selected: CodeQuote | null; scope: Scope }>();
  const selected = target?.key === draftKey ? target.selected : null;
  const scope = target?.key === draftKey ? target.scope : 'none';
  const quote =
    scope === 'selection'
      ? (selected ?? undefined)
      : scope === 'file'
        ? { code: activeCode, startLine: 1, endLine: activeCode.replace(/\n$/, '').split('\n').length }
        : undefined;
  const history = matchingHistory(thread.turns, scope, quote);
  const [focusKey, setFocusKey] = useState<string | null>(null);

  const onQuoteChange = useCallback(
    (selection: CodeQuote | null) => {
      setTarget({ key: draftKey, selected: selection, scope: selection ? 'selection' : 'none' });
    },
    [draftKey]
  );

  function patch(changes: Partial<Thread>) {
    setThreads((all) => ({ ...all, [draftKey]: { ...(all[draftKey] ?? emptyThread), ...changes } }));
  }

  const clear = useCallback((key: string) => {
    setThreads((all) => {
      if (!all[key]) return all;
      const next = { ...all };
      delete next[key];
      return next;
    });
  }, []);

  async function send() {
    const question = thread.input.trim();
    if (!question || thread.pending) return;
    const pending = { question, quote, scope };
    showChat();
    patch({ pending, error: undefined, input: '' });
    let answer = '';
    let error = '';
    try {
      const response = await bridge.aiAnalyze({
        action: 'ask',
        question,
        quote,
        history: thread.followUp ? history : [],
      });
      if (!response.ok || !response.content) error = response.error || '模型没有返回内容，请重试。';
      else {
        answer = response.content;
        markHelp(draftKey);
      }
    } catch (err) {
      error = String(err);
    }
    setThreads((all) => {
      // The user can clear, delete or replace this draft while the request is in flight.
      const current = all[draftKey];
      if (current?.pending !== pending) return all;
      const next = error
        ? { ...current, error, pending: undefined, input: question }
        : { ...current, pending: undefined, turns: [...current.turns, { ...pending, answer }] };
      return { ...all, [draftKey]: next };
    });
  }

  function open() {
    if (selected) setTarget({ key: draftKey, selected, scope: 'selection' });
    showChat();
    setFocusKey(draftKey);
  }

  return {
    draftKey,
    thread,
    scope,
    selected,
    quote,
    historyCount: history.length,
    chooseScope: (scope: Scope) => setTarget({ key: draftKey, selected, scope }),
    onQuoteChange,
    open,
    send,
    clear,
    patch,
    focusRequested: focusKey === draftKey,
    focusHandled: () => setFocusKey(null),
  };
}

export type DraftChat = ReturnType<typeof useDraftChat>;

export function useAI(
  workspace: Workspace,
  update: UpdateWorkspace,
  pack: ProblemPack | null,
  currentProblem: Problem | null,
  solutions: Record<string, ReferenceSolution>,
  draftKey: string,
  activeCode: string,
  showToast: (msg: string) => void,
  { diagnostics, result, stale, setActiveTab, setResultCollapsed }: ReturnType<typeof useExecution>,
  markHelp: (key: string) => void
) {
  const { lastMode: mode, mySolutions, reviewNotes, acCodes, codeStyle } = workspace;
  const [aiConfigMsg, setAiConfigMsg] = useState('');
  const [aiPatchView, setAiPatchView] = useState<'diff' | 'full'>('diff');
  // Batch AI mnemonic generation state
  const [batchMnemonic, setBatchMnemonic] = useState<{
    running: boolean;
    done: number;
    total: number;
    currentTitle: string;
  } | null>(null);
  const batchCancelRef = useRef(false);

  // V2 AI config, style profile & analysis state
  const [aiConfig, setAiConfig] = useState<AiConfig>({
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
  });
  const [styleProfile, setStyleProfile] = useState<string>('');
  const [editingStyle, setEditingStyle] = useState(false);
  const [aiLoading, setAiLoading] = useState<AiAction | null>(null);
  const [aiElapsed, setAiElapsed] = useState(0);
  const [aiReply, setAiReply] = useState<{
    draftKey: string;
    code: string;
    response: AiAnalyzeResponse;
  } | null>(null);

  useEffect(() => {
    if (!aiLoading) {
      setAiElapsed(0);
      return;
    }
    setAiElapsed(1);
    const id = setInterval(() => setAiElapsed((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [aiLoading]);

  const aiResponse =
    aiReply?.draftKey === draftKey && aiReply.code === activeCode ? aiReply.response : null;
  const chat = useDraftChat(
    draftKey,
    activeCode,
    () => {
      setEditingStyle(false);
      setAiReply(null);
      setResultCollapsed(false);
      setActiveTab('ai');
    },
    markHelp
  );

  const handleSaveAiConfig = async () => {
    try {
      if (!(await bridge.saveAiConfig(aiConfig))) throw new Error('保存失败');
      setAiConfig(await bridge.getAiConfig());
      setAiConfigMsg('配置已保存');
    } catch (error) {
      setAiConfigMsg(String(error));
    }
  };

  const handleSaveStyleProfile = async () => {
    const ok = await bridge.saveStyleProfile(styleProfile);
    showToast(ok ? '已保存个人编码偏好档案' : '保存偏好档案失败');
  };

  const handleRunAi = async (action: AiAction) => {
    if (aiLoading || batchMnemonic?.running) return;
    setAiLoading(action);
    setAiReply(null);
    setResultCollapsed(false);
    setActiveTab('ai');
    if (action !== 'summarize_style') {
      setEditingStyle(false);
    }
    try {
      const res = await bridge.aiAnalyze({
        action,
        code: activeCode,
        problem: mode === 'problem' ? currentProblem : null,
        diagnostics,
        testResults: stale ? undefined : result?.testResults,
        styleProfile,
        codeStyle,
      });
      if (res.ok && action !== 'summarize_style') markHelp(draftKey);
      setAiReply({ draftKey, code: activeCode, response: res });
      if (res.ok && res.updatedStyleProfile) {
        setStyleProfile(res.updatedStyleProfile);
        setEditingStyle(true);
        showToast(
          res.sampleCount ? `已从 ${res.sampleCount} 份历史代码总结偏好` : '已整理个人编码偏好模板'
        );
      }
    } catch (error) {
      setAiReply({ draftKey, code: activeCode, response: { ok: false, error: String(error) } });
    } finally {
      setAiLoading(null);
    }
  };

  const handleGenerateMnemonic = async () => {
    if (!currentProblem || aiLoading || batchMnemonic?.running) return;
    const originalNote = reviewNotes[currentProblem.id];
    setAiLoading('mnemonic');
    try {
      const refCode =
        mySolutions[currentProblem.id] ||
        acCodes[currentProblem.id] ||
        solutions[currentProblem.id]?.code ||
        activeCode;
      const res = await bridge.aiAnalyze({
        action: 'mnemonic',
        code: refCode,
        problem: currentProblem,
        styleProfile,
        codeStyle,
      });
      if (res.ok && res.content) {
        update('reviewNotes', (prev) =>
          prev[currentProblem.id] === originalNote
            ? { ...prev, [currentProblem.id]: res.content!.trim() }
            : prev
        );
        showToast(`#${currentProblem.number} 口诀已生成`);
      } else {
        showToast(res.error || '生成口诀失败');
      }
    } catch (error) {
      showToast(String(error));
    } finally {
      setAiLoading(null);
    }
  };

  const handleBatchGenerateMnemonics = async () => {
    if (!pack || batchMnemonic?.running || aiLoading) return;
    const targets = pack.problems.filter(
      (p) =>
        (workspace.solvedIds.includes(p.id) || workspace.starredIds.includes(p.id)) &&
        !(reviewNotes[p.id] || '').trim()
    );
    if (targets.length === 0) {
      showToast('所有已刷/标星题目都已有易记口诀');
      return;
    }

    batchCancelRef.current = false;
    setBatchMnemonic({
      running: true,
      done: 0,
      total: targets.length,
      currentTitle: `#${targets[0].number} ${targets[0].title}`,
    });

    let completed = 0;
    let failedFirstError: string | null = null;

    for (const prob of targets) {
      if (batchCancelRef.current) break;
      setBatchMnemonic({
        running: true,
        done: completed,
        total: targets.length,
        currentTitle: `#${prob.number} ${prob.title}`,
      });
      const refCode =
        mySolutions[prob.id] || acCodes[prob.id] || solutions[prob.id]?.code || prob.starterCode;
      const res = await bridge
        .aiAnalyze({
          action: 'mnemonic',
          code: refCode,
          problem: prob,
          styleProfile,
          codeStyle,
        })
        .catch((error): AiAnalyzeResponse => ({ ok: false, error: String(error) }));
      if (res.ok && res.content) {
        completed++;
        update('reviewNotes', (prev) =>
          prev[prob.id] === reviewNotes[prob.id] ? { ...prev, [prob.id]: res.content!.trim() } : prev
        );
      } else {
        failedFirstError = res.error || 'AI 请求失败';
        break;
      }
    }

    setBatchMnemonic(null);
    if (failedFirstError) {
      showToast(`已生成 ${completed} 条，中途停止：${failedFirstError}`);
    } else if (batchCancelRef.current) {
      showToast(`已暂停，共生成 ${completed} 条易记口诀`);
    } else {
      showToast(`已生成 ${completed} 条易记口诀`);
    }
  };

  return {
    chat,
    aiConfigMsg,
    aiConfig,
    setAiConfig,
    styleProfile,
    setStyleProfile,
    editingStyle,
    setEditingStyle,
    aiLoading: batchMnemonic?.running ? ('mnemonic' as const) : aiLoading,
    aiElapsed,
    aiResponse,
    setAiReply,
    aiPatchView,
    setAiPatchView,
    batchMnemonic,
    batchCancelRef,
    handleRunAi,
    handleSaveStyleProfile,
    handleSaveAiConfig,
    handleGenerateMnemonic,
    handleBatchGenerateMnemonics,
  };
}
