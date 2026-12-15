import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileCode2,
  FileText,
  FolderOpen,
  Files,
  PanelBottom,
  Maximize2,
  ListChecks,
  Pin,
  Play,
  Square,
  CalendarClock,
  Search,
  Settings,
  X,
  XCircle,
} from 'lucide-react';
import { Group, Panel, Separator, usePanelRef } from 'react-resizable-panels';
import { DraftTabs, InputCases } from './components/DraftTabs';
import { CodeEditor, type EditorSessions } from './components/CodeEditor';
import { EditorActionBar } from './components/EditorActionBar';
import { QuickSearchModal } from './components/QuickSearchModal';
import { ResultPanel } from './components/ResultPanel';
import { StatusBar, TimerControls, createCursorStore, CursorPosition } from './components/StatusBar';
import { Titlebar } from './components/Titlebar';
import { bridge } from './lib/bridge';
import { useProblem } from './hooks/useProblem';
import { useExecution } from './hooks/useExecution';
import { useAI } from './hooks/useAI';
import { useSync } from './hooks/useSync';
import { useReview } from './hooks/useReview';
import { useWorkspace } from './hooks/useWorkspace';
import { buildProblemTemplate, draftKeyFor } from './lib/problemTemplate';
import type { Problem, ReferenceSolution, ViewStyleMode } from './types';

const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const ReviewPanel = lazy(() => import('./components/ReviewPanel'));

const AI_PRESETS: Array<{ label: string; baseUrl: string; model: string }> = [
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  {
    label: 'Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
  },
  { label: 'Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5-coder:7b' },
];

type DraftFile = { path: string; name?: string; format: 'py' | 'md' };
export default function App() {
  const [revision, setRevision] = useState(0);
  return <Workbench key={revision} onRestored={() => setRevision((v) => v + 1)} />;
}

// Remount all draft-scoped state after a restore, including editor history and chat.
function Workbench({ onRestored }: { onRestored: () => void }) {
  const { workspace, update, pack, status, warning } = useWorkspace();
  const workspaceReady = status === 'ready';
  const {
    lastMode: mode,
    lastCategory: selectedCategory,
    solveRound,
    problemCodes,
    acCodes,
    mySolutions,
    reviewNotes,
    wordWrap,
    fontSize,
    theme: themePref,
    codeStyle,
    viewStyle,
    lastStealthStyle,
    windowOpacity,
    dimOnBlur,
  } = workspace;
  const [pinned, setPinned] = useState(false);

  // Problem pack & progress state
  const [solutions, setSolutions] = useState<Record<string, ReferenceSolution>>({});

  const [solutionSource, setSolutionSource] = useState<'mine' | 'builtin'>('mine');

  const [lastFill, setLastFill] = useState<{
    draftKey: string;
    before: string;
    after: string;
  } | null>(null);

  // Editor preferences & settings drawer
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : true
  );
  const [stealthPeekProblem, setStealthPeekProblem] = useState<boolean>(false);
  const [stealthTerminalOpen, setStealthTerminalOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [panelTab, setPanelTab] = useState<'output' | 'tests' | 'problems'>('output');
  const [explorerOpen, setExplorerOpen] = useState(() => window.innerWidth >= 620);
  const [folderState, setFolderState] = useState<Record<string, boolean>>({});
  const [cursor] = useState(createCursorStore);
  const [sessions] = useState<EditorSessions>(() => new Map());
  const editorHost = useRef<HTMLElement>(null);
  const focusEditor = () =>
    requestAnimationFrame(() => editorHost.current?.querySelector<HTMLElement>('.cm-content')?.focus());
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 620px)');
    const resize = () => setExplorerOpen(wide.matches);
    wide.addEventListener('change', resize);
    return () => wide.removeEventListener('change', resize);
  }, []);

  const isStealth = viewStyle !== 'standard';

  const applyViewStyle = useCallback(
    (next: ViewStyleMode) => {
      update('viewStyle', next);
      setStealthPeekProblem(false);
      setStealthTerminalOpen(false);
      if (next === 'zen' || next === 'vscode') {
        update('lastStealthStyle', next);
      }
    },
    [update]
  );

  useEffect(() => {
    if (status === 'loading') return;
    bridge.setOpacityConfig({ opacity: windowOpacity, dimOnBlur }).catch(() => {});
  }, [status, windowOpacity, dimOnBlur]);

  const resolvedTheme: 'light' | 'dark' =
    themePref === 'system' ? (systemDark ? 'dark' : 'light') : themePref;

  // Listen to macOS / OS theme changes in real time
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);

  // File IO state
  const [defaultSaveDir, setDefaultSaveDir] = useState<string | null>(null);
  const [files, setFiles] = useState<Record<string, DraftFile>>({});
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const {
    onlyUnsolved,
    setOnlyUnsolved,
    onlyStarred,
    setOnlyStarred,
    difficultyFilter,
    setDifficultyFilter,
    quickSearchOpen,
    setQuickSearchOpen,
    quickSearchQuery,
    setQuickSearchQuery,
    quickSearchMatches,
    solvedSet,
    starredSet,
    categories,
    currentProblem,
    visibleProblems,
    handleSwitchProblem,
    handleSelectCategory,
    handleToggleSolved,
    handleToggleStar,
    handleRandomProblem,
  } = useProblem(pack, workspace, update, showToast);
  const {
    feishuConfig,
    setFeishuConfig,
    feishuSyncing,
    feishuSyncMsg,
    handleCreateFeishuDoc,
    handleManualFeishuSync,
    changeFeishuConfig,
    lcConfig,
    setLcConfig,
    lcSyncing,
    lcSyncMsg,
    handleSyncLeetCode,
    clearSession,
  } = useSync(workspace, update, workspaceReady, showToast);
  const review = useReview(update);
  const free = workspace.freeDrafts.find((d) => d.id === workspace.activeFreeId) ?? workspace.freeDrafts[0];
  const freeCode = free.code;
  const draftKey = mode === 'problem' && currentProblem ? draftKeyFor(currentProblem, codeStyle) : free.id;
  const currentFilePath = files[draftKey]?.path;
  const currentFileName = files[draftKey]?.name;
  const currentFileFormat = files[draftKey]?.format ?? 'py';
  const activeCode = useMemo(() => {
    if (mode === 'free') return freeCode;
    if (!currentProblem) return '';
    return problemCodes[draftKey] ?? buildProblemTemplate(currentProblem, codeStyle);
  }, [mode, freeCode, currentProblem, problemCodes, codeStyle, draftKey]);

  const execution = useExecution(
    workspace,
    update,
    draftKey,
    activeCode,
    mode === 'problem' ? currentProblem : null,
    isStealth,
    (tab) => {
      setPanelTab(tab);
      setStealthTerminalOpen(true);
    },
    review.onJudge,
    showToast
  );
  const {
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
    resetInput,
    handleRunDirect,
    handleCompareAnswer,
    stop,
    focusLineRequest,
    jumpToLine,
  } = execution;

  const sidePanel = usePanelRef();
  const [pinnedWidth, setPinnedWidth] = useState<number>();
  const hiddenSide = useRef<{ width: number; total: number } | null>(null);
  const toggleSide = () => {
    if (!resultCollapsed) {
      const width = document.getElementById('practice-side')!.getBoundingClientRect().width;
      const editor = document.getElementById('editor')!.getBoundingClientRect();
      const total = editor.left;
      setPinnedWidth(editor.width);
      hiddenSide.current = { width, total };
    }
    setResultCollapsed(!resultCollapsed);
  };

  // Also restore the window when Run, Judge or the status bar opens the panel.
  useLayoutEffect(() => {
    const saved = hiddenSide.current;
    if (!saved) return;
    let cancelled = false;
    let frame = 0;
    void bridge
      .setSidebar(resultCollapsed, saved.total)
      .then((resized) => {
        if (cancelled) return;
        // Full-screen windows can't shrink. Keep the editor aligned against the right edge.
        if (resized || !resultCollapsed) setPinnedWidth(undefined);
        if (resultCollapsed) return;
        frame = requestAnimationFrame(() => {
          sidePanel.current?.resize(saved.width);
          hiddenSide.current = null;
        });
      })
      .catch(() => showToast('无法调整窗口大小'));
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [resultCollapsed, sidePanel, showToast]);

  const {
    chat,
    aiConfigMsg,
    aiConfig,
    setAiConfig,
    styleProfile,
    setStyleProfile,
    editingStyle,
    setEditingStyle,
    aiLoading,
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
  } = useAI(
    workspace,
    update,
    pack,
    currentProblem,
    solutions,
    draftKey,
    activeCode,
    showToast,
    execution,
    review.markHelp
  );

  useEffect(() => {
    setLastFill(null);
  }, [draftKey]);
  // Keep optional file reads off the first render and reuse each result.
  const [integrationsRequested, setIntegrationsRequested] = useState(false);
  useEffect(() => {
    if (settingsOpen || activeTab === 'ai' || activeTab === 'solution') setIntegrationsRequested(true);
  }, [settingsOpen, activeTab]);
  useEffect(() => {
    if (!workspaceReady) return;
    let active = true;
    void bridge
      .getFeishuConfig()
      .then((cfg) => {
        if (active) setFeishuConfig(cfg);
      })
      .catch(() => {
        if (active) showToast('飞书配置读取失败，可继续本地练习');
      });
    return () => {
      active = false;
    };
  }, [workspaceReady, showToast, setFeishuConfig]);
  useEffect(() => {
    if (!integrationsRequested) return;
    let active = true;
    const load = async <T,>(read: () => Promise<T>, apply: (value: T) => void, label: string) => {
      try {
        const value = await read();
        if (active) apply(value);
      } catch {
        if (active) showToast(label + '读取失败，可继续本地练习');
      }
    };
    void load(bridge.loadSolutions, setSolutions, '内置题解');
    void load(bridge.getAiConfig, setAiConfig, 'AI 配置');
    void load(bridge.getStyleProfile, setStyleProfile, '编码偏好');
    void load(bridge.getSaveDir, setDefaultSaveDir, '保存目录');
    void load(bridge.getLeetCodeConfig, setLcConfig, '力扣配置');
    return () => {
      active = false;
    };
  }, [integrationsRequested, showToast, setAiConfig, setStyleProfile, setLcConfig]);

  const canUndoFill = lastFill?.draftKey === draftKey && lastFill.after === activeCode;

  const handleCodeChange = useCallback(
    (next: string) => {
      if (mode === 'free') {
        update('freeDrafts', (drafts) => drafts.map((d) => (d.id === draftKey ? { ...d, code: next } : d)));
      } else if (currentProblem) {
        update('problemCodes', (prev) => (prev[draftKey] === next ? prev : { ...prev, [draftKey]: next }));
      }
    },
    [mode, currentProblem, draftKey, update]
  );

  const togglePin = async () => {
    try {
      const next = await bridge.setAlwaysOnTop(!pinned);
      setPinned(next);
    } catch {
      // ignore
    }
  };

  const handleSave = useCallback(
    async (format: 'py' | 'md', saveAsNew = true) => {
      const defaultName =
        mode === 'problem' && currentProblem
          ? `lc${currentProblem.number}_${currentProblem.entryPoint}_${useAcmStdin ? 'acm' : 'class'}`
          : `snippet_${new Date().toISOString().slice(0, 10)}`;

      const res = await bridge.saveFile({
        code: activeCode,
        format,
        defaultName,
        existingPath:
          !saveAsNew && currentFilePath && currentFileFormat === format ? currentFilePath : null,
        problem: mode === 'problem' ? currentProblem : null,
        lastResult: stale ? null : result,
      });

      if (res.error) {
        showToast(`保存失败: ${res.error}`);
      } else if (!res.canceled && res.filePath) {
        const file = { path: res.filePath, name: res.fileName, format };
        setFiles((prev) => ({ ...prev, [draftKey]: file }));
        showToast(`已保存: ${res.fileName}`);
      }
    },
    [
      mode,
      currentProblem,
      activeCode,
      currentFilePath,
      currentFileFormat,
      result,
      stale,
      draftKey,
      useAcmStdin,
      showToast,
    ]
  );

  const selectFree = useCallback(
    (id: string) => {
      update('activeFreeId', id);
      update('lastMode', 'free');
      focusEditor();
    },
    [update]
  );

  const addFree = useCallback(
    (id: string, code = '', title?: string) => {
      update('freeDrafts', (drafts) => {
        let n = drafts.length + 1;
        while (drafts.some((d) => d.title === '草稿 ' + n)) n++;
        return [...drafts, { id, code, title: title || '草稿 ' + n }];
      });
      selectFree(id);
    },
    [update, selectFree]
  );

  function removeFree(id: string) {
    const remaining = workspace.freeDrafts.filter((d) => d.id !== id);
    if (!remaining.length) return;
    if (id === free.id) selectFree(remaining[remaining.length - 1].id);
    update('freeDrafts', remaining);
    update('inputs', (prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    update('savedCases', (prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setFiles((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    execution.clearRun(id);
    chat.clear(id);
  }
  useEffect(() => {
    for (const key of sessions.keys()) {
      if (key.startsWith('free') && !workspace.freeDrafts.some((d) => d.id === key)) sessions.delete(key);
    }
  }, [workspace.freeDrafts, sessions]);

  const handleOpenFile = useCallback(async () => {
    const res = await bridge.openFile();
    if (res.error) {
      showToast(`打开失败: ${res.error}`);
      return;
    }
    if (res.canceled || res.code === undefined) return;

    const matched = pack?.problems.find((p) => p.id === res.problemId);
    const style =
      matched?.judgeType === 'class_design' || /^class Solution\b/m.test(res.code) ? 'class' : 'acm';
    const existing = Object.keys(files).find((key) => res.filePath && files[key].path === res.filePath);
    if (existing?.startsWith('free')) {
      selectFree(existing);
      return;
    }
    const openedKey = matched ? draftKeyFor(matched, style) : 'free-' + crypto.randomUUID();
    if (res.filePath) {
      const file: DraftFile = { path: res.filePath, name: res.fileName, format: res.format ?? 'py' };
      setFiles((prev) => ({ ...prev, [openedKey]: file }));
    }

    setLastFill(null);
    setAiReply(null);
    if (matched) {
      chat.clear(openedKey);
      update('lastMode', 'problem');
      if (selectedCategory !== 'ALL' && selectedCategory !== matched.category) {
        update('lastCategory', matched.category);
      }
      setOnlyUnsolved(false);
      setOnlyStarred(false);
      setDifficultyFilter('ALL');
      update('codeStyle', style);
      update('lastProblemId', matched.id);
      update('problemCodes', (prev) => ({ ...prev, [openedKey]: res.code! }));
      showToast(`已打开并关联题号 #${matched.number} (${matched.category})`);
      return;
    }
    addFree(openedKey, res.code, res.fileName);
    showToast(`已打开: ${res.fileName}`);
  }, [pack, selectedCategory, showToast, update, files, addFree, selectFree, chat.clear]);

  // Global keyboard shortcuts (Cmd+S save, Cmd+\ stealth toggle, Cmd+I peek problem, Cmd+J terminal, Cmd+, settings)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        status === 'loading' ||
        e.isComposing ||
        (e.key === 'Escape' && e.defaultPrevented)
      )
        return;
      if (review.reviewOpen) {
        if (e.key === 'Escape') {
          review.setReviewOpen(false);
          focusEditor();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === '.') {
        e.preventDefault();
        void stop();
        return;
      }
      if (!settingsOpen && !quickSearchOpen && (e.metaKey || e.ctrlKey)) {
        if (e.key.toLowerCase() === 'n') {
          e.preventDefault();
          addFree('free-' + crypto.randomUUID());
          return;
        }
        if (e.key.toLowerCase() === 'r' && e.shiftKey) {
          e.preventDefault();
          review.setReviewOpen(true);
          return;
        }
        if (mode === 'free' && e.key === 'Tab') {
          e.preventDefault();
          const drafts = workspace.freeDrafts;
          const index = drafts.findIndex((d) => d.id === draftKey);
          selectFree(drafts[(index + (e.shiftKey ? -1 : 1) + drafts.length) % drafts.length].id);
          return;
        }
      }
      if (e.key === 'Escape' && (quickSearchOpen || settingsOpen)) {
        e.preventDefault();
        if (quickSearchOpen) setQuickSearchOpen(false);
        else setSettingsOpen(false);
        if (!quickSearchOpen || !settingsOpen) focusEditor();
        return;
      }
      if (isStealth && e.key === 'Escape') {
        if (stealthTerminalOpen) setStealthTerminalOpen(false);
        else if (stealthPeekProblem) setStealthPeekProblem(false);
        else if (explorerOpen && window.innerWidth < 620) setExplorerOpen(false);
        focusEditor();
        return;
      }
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      if (key === 's') {
        e.preventDefault();
        handleSave(currentFileFormat, !currentFilePath);
      } else if (e.key === '\\') {
        e.preventDefault();
        applyViewStyle(isStealth ? 'standard' : lastStealthStyle);
        focusEditor();
      } else if (key === 'i' && isStealth && mode === 'problem') {
        e.preventDefault();
        setStealthPeekProblem((v) => !v);
        if (stealthPeekProblem) focusEditor();
      } else if (key === 'b' && viewStyle === 'vscode') {
        e.preventDefault();
        setExplorerOpen((v) => !v);
      } else if (key === 'j' && isStealth) {
        e.preventDefault();
        setStealthTerminalOpen((v) => !v);
      } else if (key === 'k') {
        e.preventDefault();
        setQuickSearchQuery('');
        setQuickSearchOpen((v) => !v);
      } else if (e.key === '[' && mode === 'problem') {
        e.preventDefault();
        handleSwitchProblem(-1);
      } else if (e.key === ']' && mode === 'problem') {
        e.preventDefault();
        handleSwitchProblem(1);
      } else if (e.key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    review.reviewOpen,
    addFree,
    selectFree,
    workspace.freeDrafts,
    draftKey,
    status,
    handleSave,
    currentFileFormat,
    currentFilePath,
    lastStealthStyle,
    isStealth,
    mode,
    visibleProblems,
    currentProblem,
    viewStyle,
    settingsOpen,
    quickSearchOpen,
    stealthTerminalOpen,
    stealthPeekProblem,
    explorerOpen,
    applyViewStyle,
  ]);

  const handleApplyCode = (codeText: string) => {
    if (codeText === activeCode) return;
    setLastFill({ draftKey, before: activeCode, after: codeText });
    handleCodeChange(codeText);
    showToast('已填入代码，可撤回');
  };

  const handleUndoFill = () => {
    if (!canUndoFill) return;
    handleCodeChange(lastFill.before);
    setLastFill(null);
    showToast('已撤回填入');
  };

  const handleCopyMarkdown = async () => {
    const md = `\`\`\`python\n${activeCode.trimEnd()}\n\`\`\``;
    await handleCopyText(md);
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制到剪贴板');
    } catch {
      showToast('复制失败');
    }
  };

  const resetDraft = (problem: Problem) => {
    setLastFill(null);
    setAiReply(null);
    update('problemCodes', (prev) => ({
      ...prev,
      [draftKey]: buildProblemTemplate(problem, codeStyle),
    }));
  };

  const handleResetTemplate = () => {
    if (mode !== 'problem' || !currentProblem) return;
    resetDraft(currentProblem);
    showToast(useAcmStdin ? '已重置为 ACM 模板' : '已重置为 Class 模板');
  };

  const handleRedoCurrentProblem = () => {
    if (mode !== 'problem' || !currentProblem) {
      showToast('请先在题单中选择要重刷的题目');
      return;
    }
    resetDraft(currentProblem);
    update('solvedIds', (prev) => prev.filter((id) => id !== currentProblem.id));
    showToast('已重置本题进度与模板（历史 AC 快照已保留）');
  };

  const handleResetCategoryProgress = () => {
    if (!pack) return;
    const targets =
      selectedCategory === 'ALL'
        ? pack.problems.map((p) => p.id)
        : pack.problems.filter((p) => p.category === selectedCategory).map((p) => p.id);
    const targetSet = new Set(targets);
    update('solvedIds', (prev) => prev.filter((id) => !targetSet.has(id)));
    showToast(selectedCategory === 'ALL' ? '已清空全部完成标记' : `已重置「${selectedCategory}」模块进度`);
  };

  const handleStartNewRound = () => {
    update('solvedIds', []);
    update('solveRound', (r) => r + 1);
    showToast(`已开启第 ${solveRound + 1} 轮刷题（保留 AC 快照与口诀）`);
  };

  const warningCount = diagnostics.filter((d) => d.kind === 'warning').length;
  const syntaxCount = diagnostics.filter((d) => d.kind === 'syntax').length;
  const runtimeCount = diagnostics.filter((d) => d.kind === 'runtime').length;
  const totalSolved = pack ? pack.problems.filter((p) => solvedSet.has(p.id)).length : 0;

  const stealthFileName = useMemo(() => {
    if (currentFileName) return currentFileName;
    if (mode === 'problem' && currentProblem) {
      return `${String(currentProblem.number).padStart(4, '0')}-${currentProblem.title}.py`;
    }
    return free.title;
  }, [currentFileName, mode, currentProblem, free.title]);

  const openSearch = () => {
    setQuickSearchQuery('');
    setQuickSearchOpen(true);
  };
  const chooseProblem = (p: Problem) => {
    update('lastMode', 'problem');
    update('lastCategory', 'ALL');
    if (onlyUnsolved && solvedSet.has(p.id)) setOnlyUnsolved(false);
    if (onlyStarred && !starredSet.has(p.id)) setOnlyStarred(false);
    if (difficultyFilter !== 'ALL' && difficultyFilter !== p.difficulty) setDifficultyFilter('ALL');
    update('lastProblemId', p.id);
    setStealthPeekProblem(false);
    setFolderState((prev) => ({ ...prev, [p.category]: true }));
    if (window.innerWidth < 620) setExplorerOpen(false);
    setQuickSearchOpen(false);
    focusEditor();
  };
  const toggleGroup = (name: string) =>
    setFolderState((prev) => ({
      ...prev,
      [name]: !(prev[name] ?? (mode === 'problem' && currentProblem?.category === name)),
    }));
  const statementOpen = mode === 'problem' && stealthPeekProblem;
  const visiblePanelTab = mode === 'free' && panelTab === 'tests' ? 'output' : panelTab;
  const selectPanel = (tab: typeof panelTab) => {
    setPanelTab(tab);
    setStealthTerminalOpen(true);
  };
  const editorElement = (
    <CodeEditor
      key={draftKey}
      draftKey={draftKey}
      sessions={sessions}
      value={activeCode}
      onChange={handleCodeChange}
      onCursorChange={cursor.set}
      onQuoteChange={chat.onQuoteChange}
      onAsk={isStealth ? undefined : chat.open}
      diagnostics={diagnostics}
      focusLineRequest={focusLineRequest}
      wordWrap={wordWrap}
      fontSize={fontSize}
      resolvedTheme={resolvedTheme}
      onShortcutRun={handleRunDirect}
      onShortcutCompare={mode === 'problem' ? handleCompareAnswer : handleRunDirect}
    />
  );

  const editorPane = (
    <div className="cf-code-pane flex h-full flex-col overflow-hidden">
      <EditorActionBar
        onAskSelection={chat.selected ? chat.open : undefined}
        draftTabs={
          mode === 'free' ? (
            <DraftTabs
              fileName={currentFileName}
              drafts={workspace.freeDrafts}
              active={free.id}
              select={selectFree}
              add={() => addFree('free-' + crypto.randomUUID())}
              remove={removeFree}
              rename={(id, title) =>
                update('freeDrafts', (drafts) => drafts.map((d) => (d.id === id ? { ...d, title } : d)))
              }
            />
          ) : null
        }
        mode={mode}
        currentProblem={currentProblem}
        codeStyle={codeStyle}
        onCodeStyleChange={(value) => update('codeStyle', value)}
        solved={currentProblem ? solvedSet.has(currentProblem.id) : false}
        onToggleSolved={() => currentProblem && handleToggleSolved(currentProblem.id)}
        currentFileName={currentFileName}
        currentFilePath={currentFilePath}
        toast={toast}
        running={running}
        onStop={stop}
        onRunDirect={handleRunDirect}
        onCompareAnswer={handleCompareAnswer}
        onCopyMarkdown={handleCopyMarkdown}
        onRandomProblem={handleRandomProblem}
        onResetTemplate={handleResetTemplate}
        onOpenFile={handleOpenFile}
        onSavePy={() => handleSave('py', true)}
        onSaveMd={() => handleSave('md', true)}
      />
      <main ref={editorHost} className="cf-editor-wrap">
        {editorElement}
      </main>
    </div>
  );

  const resultPanelElement = (
    <ResultPanel
      chat={chat}
      mode={mode}
      currentProblem={currentProblem}
      codeStyle={codeStyle}
      useAcmStdin={useAcmStdin}
      activeTab={activeTab}
      onSelectTab={(tab) => {
        setActiveTab(tab);
        setResultCollapsed(false);
      }}
      stale={stale}
      recordInput={record?.input ?? null}
      runInput={runInput}
      result={result}
      syntaxCount={syntaxCount}
      runtimeCount={runtimeCount}
      warningCount={warningCount}
      currentStdinStr={runInput}
      currentCustomInputStr={runInput}
      onStdinChange={setInput}
      onCustomInputChange={setInput}
      onResetAcmStdin={resetInput}
      onResetCustomInput={resetInput}
      inputCases={
        <InputCases
          key={draftKey}
          cases={workspace.savedCases[draftKey] ?? []}
          input={runInput}
          onPick={setInput}
          onChange={(cases) => update('savedCases', (prev) => ({ ...prev, [draftKey]: cases }))}
        />
      }
      customInputError={customInputError}
      onJumpToLine={jumpToLine}
      mySolutions={mySolutions}
      solutions={solutions}
      solutionSource={solutionSource}
      onSolutionSourceChange={setSolutionSource}
      reviewNotes={reviewNotes}
      onReviewNoteChange={(id, val) =>
        update('reviewNotes', (prev) => ({
          ...prev,
          [id]: val,
        }))
      }
      acCodes={acCodes}
      onApplyCode={handleApplyCode}
      onCopyText={handleCopyText}
      onGenerateMnemonic={handleGenerateMnemonic}
      aiConfig={aiConfig}
      aiLoading={aiLoading}
      aiElapsed={aiElapsed}
      aiResponse={aiResponse}
      onRunAi={handleRunAi}
      editingStyle={editingStyle}
      onToggleEditingStyle={() => setEditingStyle((v) => !v)}
      styleProfile={styleProfile}
      onStyleProfileChange={setStyleProfile}
      onSaveStyleProfile={handleSaveStyleProfile}
      onOpenSettings={() => setSettingsOpen(true)}
      activeCode={activeCode}
      aiPatchView={aiPatchView}
      onToggleAiPatchView={() => setAiPatchView((v) => (v === 'diff' ? 'full' : 'diff'))}
      onUndoFill={canUndoFill ? handleUndoFill : undefined}
    />
  );

  if (status === 'loading') {
    return <div className="p-4 text-[var(--text-secondary)]">正在打开本地工作区…</div>;
  }

  return (
    <div
      className={`flex h-full w-full flex-col overflow-hidden bg-[var(--bg-chrome)] cf-view-${viewStyle} ${
        explorerOpen ? 'explorer-open' : ''
      }`}
    >
      {/* Standard Mode */}
      {viewStyle === 'standard' && (
        <>
          <Titlebar
            mode={mode}
            onModeChange={(nextMode) => {
              update('lastMode', nextMode);
              focusEditor();
            }}
            pinned={pinned}
            onTogglePin={togglePin}
            settingsOpen={settingsOpen}
            onToggleSettings={() => setSettingsOpen((v) => !v)}
            onOpenSearch={openSearch}
            currentProblem={currentProblem}
            categories={categories}
            selectedCategory={selectedCategory}
            onSelectCategory={handleSelectCategory}
            onSelectProblem={(p) => {
              update('lastProblemId', p.id);
            }}
            onSwitchProblem={handleSwitchProblem}
            totalSolved={totalSolved}
            totalProblems={pack?.problems.length ?? 0}
            solvedSet={solvedSet}
            starredSet={starredSet}
            onToggleStar={handleToggleStar}
            sideCollapsed={resultCollapsed}
            onToggleSide={toggleSide}
            onlyUnsolved={onlyUnsolved}
            onlyStarred={onlyStarred}
            difficultyFilter={difficultyFilter}
          />

          <Group
            orientation="horizontal"
            className="min-h-0 w-full flex-1 self-end"
            style={{ maxWidth: resultCollapsed ? pinnedWidth : undefined }}
          >
            {!resultCollapsed && (
              <>
                <Panel
                  panelRef={sidePanel}
                  id="practice-side"
                  defaultSize="40%"
                  minSize={190}
                  maxSize="60%"
                >
                  {resultPanelElement}
                </Panel>
                <Separator className="cf-panel-handle-v" />
              </>
            )}
            <Panel id="editor" minSize={238}>
              {editorPane}
            </Panel>
          </Group>

          <StatusBar
            mode={mode}
            totalSolved={totalSolved}
            totalProblems={pack?.problems.length ?? 0}
            solveRound={solveRound}
            cursor={cursor}
            practice={
              <div className="flex shrink-0 items-center gap-2">
                <button
                  className="flex cursor-pointer items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--accent-text)]"
                  title="训练与复习 (⌘⇧R)"
                  onClick={() => review.setReviewOpen(true)}
                >
                  <CalendarClock size={13} />
                  {review.timer ? '#' + review.timer.id : '训练与复习'}
                </button>
                {review.timer && <TimerControls review={review} />}
              </div>
            }
            syntaxCount={syntaxCount}
            runtimeCount={runtimeCount}
            warningCount={warningCount}
            onOpenProblems={() => {
              setActiveTab('output');
              setResultCollapsed(false);
            }}
            onApplyViewStyle={(style) => {
              applyViewStyle(style);
              focusEditor();
            }}
          />
        </>
      )}

      {/* Zen Stealth Mode */}
      {viewStyle === 'zen' && (
        <header className="cf-zen-bar">
          <div className="cf-zen-actions">
            {review.timer && <TimerControls review={review} />}
            {mode === 'problem' && (
              <button title="查看题目 (⌘I)" onClick={() => setStealthPeekProblem((v) => !v)}>
                <BookOpen />
              </button>
            )}
            <button
              title={running ? '停止运行 (⌘.)' : '直接运行 (⌘Enter)'}
              onClick={running ? stop : handleRunDirect}
            >
              {running ? <Square /> : <Play />}
            </button>
            <button title="设置 (⌘,)" onClick={() => setSettingsOpen(true)}>
              <Settings />
            </button>
            <button title="返回标准视图" onClick={() => applyViewStyle('standard')}>
              <Maximize2 />
            </button>
          </div>
        </header>
      )}

      {/* VS Code Stealth Mode */}
      {viewStyle === 'vscode' && (
        <>
          <header className="work-title">
            <button onClick={openSearch} title="搜索题目 (⌘K)">
              <Search size={13} /> CodeFloat 工作区
            </button>
          </header>
          <nav className="work-activity" aria-label="活动栏">
            <button
              aria-label="资源管理器"
              aria-pressed={explorerOpen}
              onClick={() => setExplorerOpen((v) => !v)}
              title="资源管理器 (⌘B)"
            >
              <Files />
            </button>
            <button title="搜索题目 (⌘K)" onClick={openSearch}>
              <Search />
            </button>
            <div className="work-fill" />
            <button title="置顶窗口" aria-pressed={pinned} onClick={togglePin}>
              <Pin />
            </button>
            <button title="设置 (⌘,)" onClick={() => setSettingsOpen(true)}>
              <Settings />
            </button>
          </nav>
          {explorerOpen && (
            <aside className="work-explorer">
              <header>
                资源管理器
                <button title="收起资源管理器" onClick={() => setExplorerOpen(false)}>
                  <ChevronLeft size={14} />
                </button>
              </header>
              <button
                className="work-file"
                aria-current={mode === 'free'}
                onClick={() => {
                  update('lastMode', 'free');
                  setStealthPeekProblem(false);
                  if (window.innerWidth < 620) setExplorerOpen(false);
                  focusEditor();
                }}
              >
                <FileCode2 />
                自由草稿.py
              </button>
              <strong className="work-root">
                <FolderOpen size={14} /> HOT 100
              </strong>
              {categories.map((group) => {
                const expanded =
                  folderState[group.name] ??
                  (mode === 'problem' && currentProblem?.category === group.name);
                return (
                  <section key={group.name}>
                    <button
                      className="work-folder"
                      aria-expanded={expanded}
                      onClick={() => toggleGroup(group.name)}
                    >
                      {expanded ? <ChevronDown /> : <ChevronRight />}
                      {group.name}
                    </button>
                    {expanded &&
                      group.items.map((p) => (
                        <button
                          key={p.id}
                          className="work-file nested"
                          title={p.title}
                          aria-current={mode === 'problem' && p.id === currentProblem?.id}
                          onClick={() => chooseProblem(p)}
                        >
                          <FileCode2 />
                          {String(p.number).padStart(4, '0')}-{p.title}.py
                        </button>
                      ))}
                  </section>
                );
              })}
            </aside>
          )}
          <div className="work-tabs">
            <button
              className={!statementOpen ? 'selected' : ''}
              onClick={() => {
                setStealthPeekProblem(false);
                focusEditor();
              }}
            >
              <FileCode2 />
              {stealthFileName}
            </button>
            {mode === 'problem' && (
              <button
                className={statementOpen ? 'selected' : ''}
                onClick={() => setStealthPeekProblem(true)}
              >
                <FileText />
                题目说明
              </button>
            )}
            <span className="work-fill" />
            <button
              title={running ? '停止运行 (⌘.)' : '直接运行 (⌘Enter)'}
              onClick={running ? stop : handleRunDirect}
            >
              {running ? <Square /> : <Play />}
            </button>
            {mode === 'problem' && (
              <button title="对照示例答案 (⌘⇧Enter)" disabled={running} onClick={handleCompareAnswer}>
                <ListChecks />
              </button>
            )}
          </div>
          <div className="work-crumb">
            {mode === 'problem' && currentProblem && (
              <>
                Hot 100 <ChevronRight />
                {currentProblem.category}
                <ChevronRight />
              </>
            )}
            {statementOpen ? '题目说明' : stealthFileName}
          </div>
        </>
      )}

      {/* Stealth Description & Editor */}
      {isStealth && statementOpen && currentProblem && (
        <article className="work-description">
          <h2>
            #{currentProblem.number} {currentProblem.title}
          </h2>
          <p>{currentProblem.description}</p>
          {currentProblem.examples.map((ex, i) => (
            <div key={i}>
              <b>示例 {i + 1}</b>
              <pre>{`输入　${ex.input}\n输出　${ex.output}`}</pre>
            </div>
          ))}
        </article>
      )}

      {isStealth && (
        <main ref={editorHost} className="cf-editor-wrap" hidden={viewStyle === 'vscode' && statementOpen}>
          {editorElement}
        </main>
      )}

      {isStealth && stealthTerminalOpen && (
        <section className="work-panel">
          <header>
            <button aria-pressed={visiblePanelTab === 'problems'} onClick={() => setPanelTab('problems')}>
              问题 {diagnostics.length || ''}
            </button>
            <button aria-pressed={visiblePanelTab === 'output'} onClick={() => setPanelTab('output')}>
              输出
            </button>
            {mode === 'problem' && (
              <button aria-pressed={visiblePanelTab === 'tests'} onClick={() => setPanelTab('tests')}>
                测试结果
              </button>
            )}
            <span className="work-fill" />
            <button
              title="关闭面板 (Esc)"
              onClick={() => {
                setStealthTerminalOpen(false);
                focusEditor();
              }}
            >
              <X size={15} />
            </button>
          </header>
          <div className="work-log">
            {stale && <p>上次结果 · 已修改，需重新运行</p>}
            {visiblePanelTab === 'output' && (
              <details>
                <summary>运行输入</summary>
                <textarea
                  aria-label="运行输入"
                  value={runInput}
                  onChange={(e) => setInput(e.target.value)}
                />
              </details>
            )}
            {customInputError && visiblePanelTab === 'output' && <p>{customInputError}</p>}
            {result?.diagnostics.map((d, i) => (
              <button
                key={i}
                disabled={stale}
                className="work-diagnostic"
                onClick={() => {
                  setStealthPeekProblem(false);
                  jumpToLine(d.line);
                }}
              >
                {stealthFileName}:{d.line}　{d.title} · {d.message}
              </button>
            ))}
            {visiblePanelTab === 'problems' && !result?.diagnostics.length && <p>没有诊断信息</p>}
            {visiblePanelTab === 'output' && (
              <pre>
                {running
                  ? '运行中…'
                  : [result?.stdout, result?.stderr].filter(Boolean).join('\n') ||
                    (result ? '运行完成，无打印输出' : '尚未运行')}
              </pre>
            )}
            {visiblePanelTab === 'tests' && mode === 'problem' && (
              <>
                <p>
                  {running
                    ? '正在运行测试…'
                    : result?.summary
                      ? `通过 ${result.summary.passed} / ${result.summary.total}`
                      : '尚未运行测试'}
                </p>
                {result?.testResults?.map((tc) => (
                  <details key={tc.index} open={!tc.passed}>
                    <summary>
                      {tc.passed ? '✓' : '×'}　
                      {currentProblem?.testCases[tc.index - 1]?.supplemental ? '补充用例' : '题面示例'}{' '}
                      {tc.index}
                    </summary>
                    <pre>
                      {[
                        `输入　${tc.inputDisplay}`,
                        `预期　${tc.expectedDisplay}`,
                        `实际　${tc.actualDisplay}`,
                        tc.stdout,
                        tc.error,
                      ]
                        .filter(Boolean)
                        .join('\n')}
                    </pre>
                  </details>
                ))}
              </>
            )}
          </div>
        </section>
      )}

      {viewStyle === 'vscode' && (
        <footer className="work-status">
          <button title="显示问题" onClick={() => selectPanel('problems')}>
            <XCircle />
            {syntaxCount + runtimeCount}　警告 {warningCount}
          </button>
          <span className="work-fill" />
          <span>
            <CursorPosition store={cursor} />
          </span>
          {review.timer && <TimerControls review={review} />}
          <span>空格: 4</span>
          <span>Python</span>
          <button title="切换面板 (⌘J)" onClick={() => setStealthTerminalOpen((v) => !v)}>
            <PanelBottom />
          </button>
        </footer>
      )}

      {warning && (
        <div
          role="alert"
          className="fixed inset-x-2 bottom-7 z-40 rounded-md border border-[var(--red-border)] bg-[var(--bg-panel)] px-3 py-2 text-xs text-[var(--red-text)]"
        >
          {warning}
        </div>
      )}

      {review.reviewOpen && (
        <Suspense fallback={null}>
          <ReviewPanel
            review={review}
            problems={pack?.problems ?? []}
            pool={visibleProblems}
            current={mode === 'problem' ? currentProblem : null}
            records={workspace.practice}
            codeStyle={codeStyle}
            onChoose={(problem, style) => {
              if (style) update('codeStyle', style);
              chooseProblem(problem);
              review.setReviewOpen(false);
            }}
          />
        </Suspense>
      )}
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            onRestored={onRestored}
            workspace={workspace}
            canExport={workspaceReady}
            canRestore={!running && !aiLoading && !lcSyncing && !feishuSyncing}
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onOpenFile={handleOpenFile}
            onSavePy={() => handleSave('py', true)}
            onSaveMd={() => handleSave('md', true)}
            defaultSaveDir={defaultSaveDir}
            onPickSaveDir={async () => {
              const res = await bridge.pickSaveDir();
              if (!res.canceled && res.dir) {
                setDefaultSaveDir(res.dir);
                showToast('已设定默认保存目录');
              }
            }}
            onClearSaveDir={async () => {
              await bridge.clearSaveDir();
              setDefaultSaveDir(null);
              showToast('已清除默认目录');
            }}
            viewStyle={viewStyle}
            onApplyViewStyle={(val) => {
              applyViewStyle(val);
              focusEditor();
            }}
            windowOpacity={windowOpacity}
            onWindowOpacityChange={(value) => update('windowOpacity', value)}
            dimOnBlur={dimOnBlur}
            onDimOnBlurChange={(value) => update('dimOnBlur', value)}
            themePref={themePref}
            onThemePrefChange={(value) => update('theme', value)}
            codeStyle={codeStyle}
            onCodeStyleChange={(value) => update('codeStyle', value)}
            wordWrap={wordWrap}
            onWordWrapChange={(value) => update('wordWrap', value)}
            fontSize={fontSize}
            onFontSizeChange={(value) => update('fontSize', value)}
            solveRound={solveRound}
            difficultyFilter={difficultyFilter}
            onDifficultyFilterChange={setDifficultyFilter}
            onlyUnsolved={onlyUnsolved}
            onOnlyUnsolvedChange={setOnlyUnsolved}
            onlyStarred={onlyStarred}
            onOnlyStarredChange={setOnlyStarred}
            onRedoCurrentProblem={handleRedoCurrentProblem}
            onResetCategoryProgress={handleResetCategoryProgress}
            onStartNewRound={handleStartNewRound}
            feishuConfig={feishuConfig}
            onFeishuConfigChange={changeFeishuConfig}
            feishuSyncing={feishuSyncing}
            feishuSyncMsg={feishuSyncMsg}
            onCreateFeishuDoc={handleCreateFeishuDoc}
            onManualFeishuSync={handleManualFeishuSync}
            onCopyText={handleCopyText}
            batchMnemonic={batchMnemonic}
            onCancelBatchMnemonic={() => {
              batchCancelRef.current = true;
            }}
            onBatchGenerateMnemonics={handleBatchGenerateMnemonics}
            aiLoading={aiLoading}
            lcConfig={lcConfig}
            onLcConfigChange={setLcConfig}
            lcSyncing={lcSyncing}
            lcSyncMsg={lcSyncMsg}
            onSyncLeetCode={handleSyncLeetCode}
            onClearSession={clearSession}
            aiConfigMsg={aiConfigMsg}
            aiPresets={AI_PRESETS}
            aiConfig={aiConfig}
            onAiConfigChange={setAiConfig}
            onSaveAiConfig={handleSaveAiConfig}
          />
        </Suspense>
      )}
      {/* Quick Search Palette (Cmd+K) */}
      <QuickSearchModal
        open={quickSearchOpen}
        query={quickSearchQuery}
        onQueryChange={setQuickSearchQuery}
        matches={quickSearchMatches}
        currentProblemId={currentProblem?.id ?? null}
        solvedSet={solvedSet}
        starredSet={starredSet}
        onSelect={chooseProblem}
        onClose={() => setQuickSearchOpen(false)}
      />
    </div>
  );
}
