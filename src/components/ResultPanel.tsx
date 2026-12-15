import React from 'react';
import { BookOpen, CheckCircle2, Copy, History, Sparkles, Wand2, XCircle } from 'lucide-react';
import type {
  AiAction,
  AiAnalyzeResponse,
  AiConfig,
  AppMode,
  CodeStyleMode,
  ExecutionResult,
  Problem,
  ReferenceSolution,
} from '../types';
import type { DraftChat } from '../hooks/useAI';
import { ProblemDrawer } from './ProblemDrawer';
import { cn } from '../lib/cn';
import { Badge } from './ui/Badge';
import { Button } from './ui/Button';
import { SegmentedControl } from './ui/SegmentedControl';

const AiPanel = React.lazy(() => import('./AiPanel'));

export type ResultTab = 'statement' | 'output' | 'compare' | 'solution' | 'ai';

export interface ResultPanelProps {
  mode: AppMode;
  currentProblem: Problem | null;
  codeStyle: CodeStyleMode;
  useAcmStdin: boolean;
  activeTab: ResultTab;
  onSelectTab: (tab: ResultTab) => void;
  stale: boolean;
  recordInput: string | null;
  runInput: string;
  result: ExecutionResult | null;
  syntaxCount: number;
  runtimeCount: number;
  warningCount: number;
  currentStdinStr: string;
  onStdinChange: (val: string) => void;
  onResetAcmStdin: () => void;
  currentCustomInputStr: string;
  onCustomInputChange: (val: string) => void;
  onResetCustomInput: () => void;
  inputCases: React.ReactNode;
  customInputError: string | null;
  onJumpToLine: (line: number) => void;
  // Solution tab
  mySolutions: Record<string, string>;
  solutions: Record<string, ReferenceSolution>;
  solutionSource: 'mine' | 'builtin';
  onSolutionSourceChange: (src: 'mine' | 'builtin') => void;
  reviewNotes: Record<string, string>;
  onReviewNoteChange: (problemId: string, val: string) => void;
  acCodes: Record<string, string>;
  onApplyCode: (code: string) => void;
  onCopyText: (text: string) => void;
  onGenerateMnemonic: () => void;
  // AI tab
  chat: DraftChat;
  aiConfig: AiConfig;
  aiLoading: AiAction | null;
  aiElapsed: number;
  aiResponse: AiAnalyzeResponse | null;
  onRunAi: (action: AiAction) => void;
  editingStyle: boolean;
  onToggleEditingStyle: () => void;
  styleProfile: string;
  onStyleProfileChange: (val: string) => void;
  onSaveStyleProfile: () => void;
  onOpenSettings: () => void;
  activeCode: string;
  aiPatchView: 'diff' | 'full';
  onToggleAiPatchView: () => void;
  onUndoFill?: () => void;
}

export const ResultPanel: React.FC<ResultPanelProps> = (props) => {
  const {
    mode,
    currentProblem,
    useAcmStdin,
    activeTab,
    onSelectTab,
    stale,
    recordInput,
    runInput,
    result,
    syntaxCount,
    runtimeCount,
    warningCount,
    currentStdinStr,
    onStdinChange,
    onResetAcmStdin,
    currentCustomInputStr,
    onCustomInputChange,
    onResetCustomInput,
    inputCases,
    customInputError,
    onJumpToLine,
    mySolutions,
    solutions,
    solutionSource,
    onSolutionSourceChange,
    reviewNotes,
    onReviewNoteChange,
    acCodes,
    onApplyCode,
    onCopyText,
    onGenerateMnemonic,
    aiLoading,
    onRunAi,
    onUndoFill,
  } = props;
  const tabClass = (tab: ResultTab) =>
    cn(
      'relative inline-flex shrink-0 whitespace-nowrap h-full cursor-pointer items-center gap-1.5 px-2.5 text-[12px] font-medium transition-colors select-none',
      activeTab === tab
        ? 'text-[var(--text-primary)] after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[var(--accent)]'
        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
    );

  return (
    <section className="cf-side flex h-full min-w-0 flex-col overflow-hidden bg-[var(--bg-panel)]">
      <nav
        aria-label="左栏视图"
        className="cf-side-tabs flex h-[34px] shrink-0 items-center border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2"
      >
        {mode === 'problem' && (
          <>
            <button
              type="button"
              className={tabClass('statement')}
              onClick={() => onSelectTab('statement')}
            >
              <BookOpen size={13} />
              题面
            </button>
            <button type="button" className={tabClass('solution')} onClick={() => onSelectTab('solution')}>
              题解
            </button>
          </>
        )}
        <button type="button" className={tabClass('output')} onClick={() => onSelectTab('output')}>
          输出
          {syntaxCount + runtimeCount + warningCount > 0 && (
            <span className="cf-side-count text-[var(--amber)]">
              {syntaxCount + runtimeCount + warningCount}
            </span>
          )}
        </button>
        {mode === 'problem' && (
          <button type="button" className={tabClass('compare')} onClick={() => onSelectTab('compare')}>
            结果
            {result?.summary && !stale && (
              <span
                className={cn(
                  'cf-side-count',
                  result.summary.allPassed ? 'text-[var(--green-text)]' : 'text-[var(--red-text)]'
                )}
              >
                {result.summary.passed}/{result.summary.total}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          className={tabClass('ai')}
          onClick={() => onSelectTab('ai')}
          aria-label="AI 分析"
        >
          <Sparkles size={13} />
          AI<span className="cf-side-label">分析</span>
        </button>
      </nav>
      {onUndoFill && (
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)]">
          已填入编辑器
          <Button variant="subtle" size="xs" onClick={onUndoFill}>
            撤回填入
          </Button>
        </div>
      )}
      {stale && (activeTab === 'output' || activeTab === 'compare') && (
        <div className="shrink-0 bg-[var(--amber-bg)] px-3 py-1 text-[11px] text-[var(--amber)]">
          代码或输入已修改，请重新运行
        </div>
      )}
      {activeTab === 'statement' && currentProblem ? (
        <ProblemDrawer key={currentProblem.id} problem={currentProblem} />
      ) : (
        <div
          key={activeTab}
          className={cn(
            'flex min-h-0 flex-1 flex-col',
            activeTab === 'ai' ? 'overflow-hidden' : 'gap-2.5 overflow-y-auto p-3'
          )}
        >
          {/* OUTPUT TAB */}
          {activeTab === 'output' && (
            <>
              {useAcmStdin ? (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                      标准输入 stdin（供 input() 按行读取）
                    </span>
                    {mode === 'problem' && currentProblem && (
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={onResetAcmStdin}
                        title="恢复为示例 1 的标准输入"
                      >
                        重置示例
                      </Button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={currentStdinStr}
                    onChange={(e) => onStdinChange(e.target.value)}
                    placeholder={'每行对应一次 input()，例如：\n2 7 11 15\n9'}
                    className="cf-mono max-h-24 min-h-[44px] w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                  />
                </div>
              ) : (
                mode === 'problem' &&
                currentProblem && (
                  <div className="flex items-center gap-2">
                    <span className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
                      运行输入
                    </span>
                    <input
                      value={currentCustomInputStr}
                      onChange={(e) => onCustomInputChange(e.target.value)}
                      placeholder="JSON 参数数组，如 [[2,7,11,15], 9]"
                      className="cf-mono h-7 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 text-[11.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                    />
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={onResetCustomInput}
                      title="恢复为示例 1 输入"
                    >
                      重置
                    </Button>
                  </div>
                )
              )}

              {inputCases}
              {result?.stopped && (
                <p role="status" className="text-xs text-[var(--text-secondary)]">
                  已停止运行
                </p>
              )}
              {customInputError && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-2.5 py-2 text-[12px]">
                  <Badge variant="red">输入格式</Badge>
                  <span className="cf-mono text-[11.5px] text-[var(--red-text)]">{customInputError}</span>
                </div>
              )}

              {!result && !customInputError && (
                <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-3 text-[12px] leading-relaxed text-[var(--text-muted)]">
                  打字时不标红。写完后按{' '}
                  <kbd className="rounded bg-[var(--bg-elevated)] px-1 py-0.5 text-[10.5px]">⌘↵</kbd>{' '}
                  直接运行
                  {mode === 'problem' ? (
                    <>
                      {' '}
                      或{' '}
                      <kbd className="rounded bg-[var(--bg-elevated)] px-1 py-0.5 text-[10.5px]">
                        ⌘⇧↵
                      </kbd>{' '}
                      判题
                    </>
                  ) : null}
                  ；进度自动保存在本地。
                </div>
              )}

              {result?.diagnostics.map((d, idx) => {
                const isSyntax = d.kind === 'syntax';
                return (
                  <div
                    key={idx}
                    onClick={stale ? undefined : () => onJumpToLine(d.line)}
                    title={stale ? '上次运行的位置' : '点击定位代码行'}
                    className={cn(
                      'flex items-start gap-2.5 rounded-lg border px-2.5 py-2 transition-colors',
                      !stale && 'cursor-pointer hover:brightness-110',
                      isSyntax
                        ? 'border-[var(--red-border)] bg-[var(--red-bg)]'
                        : 'border-[var(--amber-border)] bg-[var(--amber-bg)]'
                    )}
                  >
                    <Badge variant={isSyntax ? 'red' : 'amber'} className="cf-mono mt-0.5 shrink-0">
                      第 {d.line} 行
                    </Badge>
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[12px] font-semibold text-[var(--text-primary)]">
                        [{d.kind === 'warning' ? '静态警告' : isSyntax ? '语法错误' : '运行报错'}] {d.title}
                      </span>
                      <span className="cf-mono break-all text-[11.5px] text-[var(--text-secondary)]">
                        {d.message}
                      </span>
                    </div>
                  </div>
                );
              })}

              {stale && recordInput !== null && recordInput !== runInput && (
                <pre className="cf-mono rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 py-2 text-[11.5px] text-[var(--text-secondary)]">
                  上次输入　{recordInput || '（空）'}
                </pre>
              )}

              {result?.stdout && (
                <pre className="cf-mono overflow-x-auto whitespace-pre-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 py-2 text-[12px] leading-relaxed text-[var(--console-text)]">
                  {result.stdout}
                </pre>
              )}

              {result?.mode === 'run' && result.ok && !result.stdout && (
                <div className="text-[12px] text-[var(--text-muted)]">
                  运行完成（耗时 {result.durationMs} ms），无控制台输出。
                  {mode === 'problem' && useAcmStdin && 'ACM 脚本需要调用函数并打印结果。'}
                </div>
              )}
            </>
          )}

          {/* COMPARE TAB */}
          {activeTab === 'compare' && (
            <>
              {!result?.testResults || result.testResults.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--border-subtle)] px-3 py-3 text-[12px] text-[var(--text-muted)]">
                  点击上方「判题」按钮（⌘⇧↵），自动运行当前题目的全部测试用例并对比期望结果。
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-3 text-[11.5px] font-medium text-[var(--text-secondary)]">
                    {[false, true].map((supplemental) => {
                      const cases = result.testResults!.filter(
                        (tc) => !!currentProblem?.testCases[tc.index - 1]?.supplemental === supplemental
                      );
                      if (cases.length === 0) return null;
                      const passedCount = cases.filter((tc) => tc.passed).length;
                      return (
                        <span key={String(supplemental)}>
                          {supplemental ? '补充用例' : '题面示例'}{' '}
                          <strong className="text-[var(--text-primary)]">
                            {passedCount}/{cases.length}
                          </strong>
                        </span>
                      );
                    })}
                  </div>

                  {result.testResults.map((tc) => (
                    <div
                      key={tc.index}
                      className={cn(
                        'rounded-lg border px-3 py-2',
                        tc.passed
                          ? 'border-[var(--green-border)] bg-[var(--green-bg)]/50'
                          : 'border-[var(--red-border)] bg-[var(--red-bg)]/50'
                      )}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px] font-medium">
                        <span className="inline-flex items-center gap-1.5">
                          {tc.passed ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <XCircle className="h-3.5 w-3.5 text-rose-400" />
                          )}
                          <span>
                            {currentProblem?.testCases[tc.index - 1]?.supplemental
                              ? '补充用例'
                              : '题面示例'}{' '}
                            #{tc.index}
                          </span>
                        </span>
                        {!stale && tc.errorLine && (
                          <Button variant="ghost" size="xs" onClick={() => onJumpToLine(tc.errorLine!)}>
                            定位第 {tc.errorLine} 行
                          </Button>
                        )}
                      </div>
                      <div className="cf-mono grid grid-cols-[40px_1fr] gap-x-2 gap-y-1 text-[11.5px]">
                        <span className="text-[var(--text-muted)]">输入</span>
                        <span className="break-all text-[var(--text-secondary)]">{tc.inputDisplay}</span>
                        <span className="text-[var(--text-muted)]">期望</span>
                        <span className="break-all text-[var(--text-primary)]">{tc.expectedDisplay}</span>
                        <span className="text-[var(--text-muted)]">实际</span>
                        <span
                          className={cn(
                            'break-all',
                            tc.passed ? 'text-[var(--green-text)]' : 'text-[var(--red-text)]'
                          )}
                        >
                          {tc.actualDisplay}
                        </span>
                        {tc.error && (
                          <>
                            <span className="text-[var(--text-muted)]">原因</span>
                            <span className="break-all text-[var(--amber)]">{tc.error}</span>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* SOLUTION TAB */}
          {activeTab === 'solution' && currentProblem && (
            <div className="flex flex-col gap-2.5">
              {(() => {
                const hasMine = Boolean(mySolutions[currentProblem.id]);
                const showMine = hasMine && solutionSource === 'mine';
                const builtinSol = solutions[currentProblem.id];

                if (!hasMine && !builtinSol) {
                  return (
                    <div className="text-[12px] text-[var(--text-muted)]">
                      暂无本地参考题解，可切换至「AI 分析」生成。
                    </div>
                  );
                }

                const displayedCode = showMine ? mySolutions[currentProblem.id] : builtinSol?.code || '';

                return (
                  <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]/60 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                          {showMine ? '我的力扣 AC 答案' : '离线参考题解'}
                        </span>
                        {hasMine && builtinSol && (
                          <SegmentedControl
                            size="xs"
                            value={showMine ? 'mine' : 'builtin'}
                            onChange={onSolutionSourceChange}
                            options={[
                              { value: 'mine', label: '我的力扣' },
                              { value: 'builtin', label: '标准题解' },
                            ]}
                          />
                        )}
                      </div>
                      {builtinSol && (
                        <div className="flex items-center gap-1.5">
                          <Badge variant="neutral">时间 {builtinSol.timeComplexity}</Badge>
                          <Badge variant="neutral">空间 {builtinSol.spaceComplexity}</Badge>
                        </div>
                      )}
                    </div>

                    {/* Mnemonic */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          💡 我的易记口诀 / 复习理解
                        </span>
                        <Button
                          variant="subtle"
                          size="xs"
                          disabled={aiLoading !== null}
                          onClick={onGenerateMnemonic}
                        >
                          <Sparkles className="h-3 w-3" />
                          {aiLoading === 'mnemonic' ? '提炼中...' : 'AI 提炼口诀'}
                        </Button>
                      </div>
                      <textarea
                        rows={2}
                        value={reviewNotes[currentProblem.id] || ''}
                        onChange={(e) => onReviewNoteChange(currentProblem.id, e.target.value)}
                        placeholder="写 1~2 句最容易记住的大白话口诀或易错点..."
                        className="max-h-28 min-h-[44px] w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-1.5 text-[12px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
                      />
                    </div>

                    {!showMine && builtinSol && (
                      <div className="flex flex-col gap-1">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">核心思路</span>
                        <p className="text-[12.5px] leading-relaxed text-[var(--text-primary)]/90">
                          {builtinSol.approach}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">
                          {showMine ? '来自你的力扣提交记录' : '参考代码（已通过本地用例）'}
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          <Button variant="success" size="xs" onClick={() => onApplyCode(displayedCode)}>
                            填入编辑器
                          </Button>
                          <Button variant="subtle" size="xs" onClick={() => onCopyText(displayedCode)}>
                            <Copy className="h-3 w-3" />
                            复制
                          </Button>
                          {acCodes[currentProblem.id] && (
                            <Button
                              variant="subtle"
                              size="xs"
                              onClick={() => onApplyCode(acCodes[currentProblem.id])}
                              title="恢复你上次通过全部用例时的代码"
                            >
                              <History className="h-3 w-3" />
                              上次 AC
                            </Button>
                          )}
                          <Button variant="subtle" size="xs" onClick={() => onRunAi('solution')}>
                            <Wand2 className="h-3 w-3" />
                            AI 重写
                          </Button>
                        </div>
                      </div>
                      <pre className="cf-mono overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-editor)] p-2.5 text-[11.5px] leading-relaxed text-[var(--text-primary)]">
                        {displayedCode}
                      </pre>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === 'ai' && (
            <React.Suspense fallback={<span className="text-xs">加载 AI 面板…</span>}>
              <AiPanel key={props.chat.draftKey} {...props} />
            </React.Suspense>
          )}
        </div>
      )}
    </section>
  );
};
