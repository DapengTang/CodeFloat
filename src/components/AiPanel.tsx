import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  Copy,
  Loader2,
  MessageSquare,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CodeQuote } from '../types';
import type { DraftChat } from '../hooks/useAI';
import type { ResultPanelProps } from './ResultPanel';
import { Button } from './ui/Button';
import { Badge } from './ui/Badge';
import { cn } from '../lib/cn';
import { computeLineDiff } from '../lib/lineDiff';

const choices = [
  ['hint', '思路提示'],
  ['steps', '关键步骤'],
  ['pseudocode', '伪代码'],
  ['solution', '完整答案'],
] as const;

function lineLabel(quote: CodeQuote) {
  return quote.startLine === quote.endLine
    ? '第 ' + quote.startLine + ' 行'
    : '第 ' + quote.startLine + '–' + quote.endLine + ' 行';
}

function QuotePreview({ quote }: { quote: CodeQuote }) {
  return (
    <pre className="cf-mono max-h-28 overflow-auto rounded-md bg-[var(--bg-chrome)] p-2 text-[11.5px] leading-5">
      {quote.code
        .replace(/\n$/, '')
        .split('\n')
        .map((text, index) => (
          <span key={index} className="flex gap-3">
            <span className="select-none text-[var(--text-muted)]">{quote.startLine + index}</span>
            <span className="min-w-0">{text || ' '}</span>
          </span>
        ))}
    </pre>
  );
}

function ReplyText({ text }: { text: string }) {
  // Render text and code directly as React children, never model-supplied HTML.
  return (
    <div className="space-y-2 whitespace-pre-wrap break-words text-[13px] leading-relaxed">
      {text.split(/\x60\x60\x60[^\n\x60]*\n([\s\S]*?)\x60\x60\x60/g).map((part, index) =>
        index % 2 ? (
          <pre
            key={index}
            className="cf-mono overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5 text-xs leading-relaxed"
          >
            {part.trimEnd()}
          </pre>
        ) : (
          part.trim() && (
            <div key={index}>
              {part
                .trim()
                .split(/(\x60[^\x60\n]+\x60|\*\*[^\n]+?\*\*)/)
                .map((chunk, i) =>
                  i % 2 === 0 ? (
                    chunk
                  ) : chunk.startsWith('**') ? (
                    <strong key={i}>{chunk.slice(2, -2)}</strong>
                  ) : (
                    <code key={i} className="cf-mono rounded bg-[var(--bg-active)] px-1 text-xs">
                      {chunk.slice(1, -1)}
                    </code>
                  )
                )}
            </div>
          )
        )
      )}
    </div>
  );
}

function Conversation({ chat, onCopy }: { chat: DraftChat; onCopy: (text: string) => void }) {
  const { turns, pending } = chat.thread;
  const latest = useRef<HTMLDivElement>(null);
  useEffect(() => {
    latest.current?.scrollIntoView({ block: 'start' });
  }, [turns, pending]);
  if (!turns.length && !pending) {
    return (
      <div className="my-auto flex flex-col items-center gap-2 py-5 text-center">
        <MessageSquare size={22} strokeWidth={1.6} className="text-[var(--accent-text)]" />
        <p className="text-[14px] font-semibold">
          {chat.scope === 'selection' && chat.quote ? '已引用' + lineLabel(chat.quote) : '想问哪段代码？'}
        </p>
        <p className="max-w-[280px] text-[12px] leading-5 text-[var(--text-secondary)]">
          {chat.scope === 'selection' ? (
            '在下方输入问题，可先预览要发送的代码。'
          ) : (
            <>
              在右侧选中代码，按 <kbd className="rounded border border-[var(--border-strong)] px-1">⌘L</kbd>{' '}
              引用选区，
              <br />
              也可以直接在下方提问。
            </>
          )}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-4" role="log" aria-label="当前草稿的对话">
      {[...turns, ...(pending ? [{ ...pending, answer: null }] : [])].map((turn, index, items) => (
        <div key={index} ref={index === items.length - 1 ? latest : null} className="space-y-3">
          <div className="ml-auto w-fit max-w-[94%] rounded-xl rounded-br-sm bg-[var(--accent-soft)] px-3 py-2">
            {turn.quote && (
              <details className="mb-1 text-[11px] text-[var(--accent-text)]">
                <summary className="cursor-pointer">
                  {turn.scope === 'file' ? '全文 · ' : ''}
                  {lineLabel(turn.quote)}
                </summary>
                <QuotePreview quote={turn.quote} />
              </details>
            )}
            <p className="whitespace-pre-wrap [overflow-wrap:anywhere] text-[13px] leading-relaxed">
              {turn.question}
            </p>
          </div>
          {turn.answer !== null ? (
            <>
              <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <Sparkles size={13} className="text-[var(--accent-text)]" /> AI
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="ml-auto"
                  title="复制回复"
                  onClick={() => onCopy(turn.answer ?? '')}
                >
                  <Copy size={13} />
                </Button>
              </div>
              <ReplyText text={turn.answer} />
            </>
          ) : (
            <div role="status" className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Loader2 size={13} className="animate-spin" />
              正在回答…
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function QuestionBox({ chat, busy }: { chat: DraftChat; busy: boolean }) {
  const { thread, scope, quote, selected, historyCount } = chat;
  const [preview, setPreview] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (chat.focusRequested) {
      field.current?.focus();
      chat.focusHandled();
    }
  }, [chat.focusRequested, chat.focusHandled]);
  const canSend = !busy && !thread.pending && !!thread.input.trim();
  function submit() {
    if (!canSend) return;
    setPreview(false);
    void chat.send();
    field.current?.focus();
  }
  return (
    <div className="cf-question-box mx-3 mb-3 flex shrink-0 flex-col gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-editor)] p-2.5 focus-within:border-[var(--accent)]">
      <div
        className="flex flex-wrap items-center gap-1 text-[11px]"
        role="group"
        aria-label="本次附带的代码"
      >
        {selected && (
          <button aria-pressed={scope === 'selection'} onClick={() => chat.chooseScope('selection')}>
            {lineLabel(selected)}
          </button>
        )}
        <button aria-pressed={scope === 'file'} onClick={() => chat.chooseScope('file')}>
          附上全文
        </button>
        <button aria-pressed={scope === 'none'} onClick={() => chat.chooseScope('none')}>
          不附代码
        </button>
        {quote && (
          <button
            className="ml-auto inline-flex items-center"
            aria-expanded={preview}
            onClick={() => setPreview((v) => !v)}
          >
            预览
            <ChevronDown size={12} className={preview ? 'rotate-180' : ''} />
          </button>
        )}
      </div>
      {preview && quote && <QuotePreview quote={quote} />}
      <textarea
        aria-label="向 AI 提问"
        rows={2}
        value={thread.input}
        readOnly={!!thread.pending}
        ref={field}
        placeholder={
          thread.pending
            ? '正在等待回复…'
            : historyCount && thread.followUp
              ? '继续追问…'
              : scope === 'selection'
                ? '这几行有什么问题？'
                : scope === 'file'
                  ? '想问这份代码的什么问题？'
                  : '输入问题，或在右侧选中代码…'
        }
        onChange={(e) => chat.patch({ input: e.target.value, error: undefined })}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        className="min-h-[42px] w-full resize-none bg-transparent px-1 text-[13px] leading-5 outline-none placeholder:text-[var(--text-muted)]"
      />
      {thread.error && (
        <p role="alert" className="max-h-16 overflow-y-auto break-words text-xs text-[var(--red-text)]">
          {thread.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1 text-[11px] text-[var(--text-muted)]">
        {historyCount > 0 ? (
          <button
            type="button"
            aria-pressed={thread.followUp}
            onClick={() => chat.patch({ followUp: !thread.followUp })}
            title="只带上引用内容相同的最近问答，最多六轮"
          >
            {thread.followUp ? '接续前 ' + historyCount + ' 轮' : '不带历史'}
          </button>
        ) : (
          <span className="cf-question-shortcut">Shift + Enter 换行</span>
        )}
        <Button
          variant="primary"
          size="xs"
          className="ml-auto"
          disabled={!canSend}
          onClick={submit}
          title="发送问题 (Enter)"
          aria-label="发送问题"
        >
          <ArrowUp size={13} />
          发送
        </Button>
      </div>
    </div>
  );
}

export default function AiPanel({
  chat,
  aiLoading,
  aiResponse,
  aiElapsed,
  onRunAi,
  editingStyle,
  onToggleEditingStyle,
  styleProfile,
  onStyleProfileChange,
  onSaveStyleProfile,
  aiConfig,
  onOpenSettings,
  onJumpToLine,
  onToggleAiPatchView,
  aiPatchView,
  onApplyCode,
  onCopyText,
  codeStyle,
  activeCode,
}: ResultPanelProps) {
  const snippet = aiResponse?.diagnoseData?.codeSnippet;
  const diff = useMemo(
    () => (snippet ? computeLineDiff(activeCode, snippet) : null),
    [activeCode, snippet]
  );
  const hasChat = chat.thread.turns.length > 0 || !!chat.thread.pending;
  const busy = !!aiLoading;
  const showConversation = !aiResponse && !busy && !editingStyle;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="cf-ai-quick flex shrink-0 flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 py-2.5">
        <Button
          variant="subtle"
          size="xs"
          title="使用整份代码和运行信息进行预设分析"
          disabled={busy || !!chat.thread.pending}
          onClick={() => onRunAi('diagnose')}
        >
          <Sparkles className="h-3 w-3" />
          {aiLoading === 'diagnose' ? '分析中...' : chat.selected ? '分析全文' : '分析当前代码'}
        </Button>
        {choices.map(([action, label]) => (
          <Button
            key={action}
            size="xs"
            variant={aiResponse?.action === action ? 'active' : 'subtle'}
            disabled={busy || !!chat.thread.pending}
            title="使用当前完整草稿的快捷操作"
            onClick={() => onRunAi(action)}
          >
            {label}
          </Button>
        ))}
        <Button variant={editingStyle ? 'active' : 'ghost'} size="xs" onClick={onToggleEditingStyle}>
          <SlidersHorizontal className="h-3 w-3" />
          偏好档案
        </Button>
      </div>

      {hasChat && !editingStyle && (
        <div className="flex shrink-0 items-center justify-between px-3 pt-2 text-xs text-[var(--text-secondary)]">
          {showConversation ? (
            <span>当前草稿 · 本次会话</span>
          ) : (
            <Button size="xs" variant="ghost" onClick={chat.open}>
              返回对话
            </Button>
          )}
          <Button variant="ghost" size="xs" onClick={() => chat.clear(chat.draftKey)}>
            <Trash2 size={12} />
            清空对话
          </Button>
        </div>
      )}
      <div
        key={editingStyle ? 'profile' : showConversation ? 'thread' : 'preset'}
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3"
      >
        {editingStyle ? (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]/60 p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-[var(--text-muted)]">
                个人编码偏好（生成答案与评审时自动遵循）
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="subtle"
                  size="xs"
                  disabled={aiLoading !== null}
                  onClick={() => onRunAi('summarize_style')}
                >
                  <Sparkles className="h-3 w-3" />
                  {aiLoading === 'summarize_style' ? '总结中...' : '从历史代码总结'}
                </Button>
                <Button variant="success" size="xs" onClick={onSaveStyleProfile}>
                  <Save className="h-3 w-3" />
                  保存偏好
                </Button>
              </div>
            </div>
            <textarea
              value={styleProfile}
              onChange={(e) => onStyleProfileChange(e.target.value)}
              placeholder="在这里写下你的编码偏好，例如：双指针用 l, r；优先使用 defaultdict..."
              className="min-h-[96px] w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2.5 text-[12px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        ) : (
          <>
            {!aiConfig.apiKey &&
              !aiConfig.hasKey &&
              !/localhost|127\.0\.0\.1/.test(aiConfig.baseUrl) &&
              !aiResponse && (
                <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-3 text-[12px] text-[var(--text-secondary)]">
                  尚未配置 AI 模型。前往「设置」填入 DeepSeek / OpenAI / Gemini 或本地 Ollama 地址即可使用。
                  <div className="mt-2">
                    <Button variant="subtle" size="xs" onClick={onOpenSettings}>
                      <Settings className="h-3 w-3" />
                      前往设置配置 AI
                    </Button>
                  </div>
                </div>
              )}

            {aiLoading && (
              <div className="flex items-center gap-2 rounded-lg border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-2 text-[12px] font-medium text-[var(--accent-text)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>
                  {aiLoading === 'diagnose'
                    ? 'AI 正在分析当前代码...'
                    : aiLoading === 'solution'
                      ? 'AI 正在按你的偏好生成参考答案...'
                      : aiLoading === 'summarize_style'
                        ? '正在总结偏好…'
                        : aiLoading === 'mnemonic'
                          ? '正在生成口诀…'
                          : '正在生成提示…'}
                  （已耗时 {aiElapsed}s）
                </span>
              </div>
            )}

            {aiResponse && !aiResponse.ok && (
              <div className="flex items-start gap-2 rounded-lg border border-[var(--amber-border)] bg-[var(--amber-bg)] px-2.5 py-2 text-[12px]">
                <Badge variant="amber">AI 提示</Badge>
                <span className="text-[var(--text-primary)]">{aiResponse.error}</span>
              </div>
            )}

            {aiResponse && aiResponse.ok && aiResponse.diagnoseData && (
              <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {aiResponse.diagnoseData.verdict}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="neutral">时间 {aiResponse.diagnoseData.timeComplexity}</Badge>
                    <Badge variant="neutral">空间 {aiResponse.diagnoseData.spaceComplexity}</Badge>
                  </div>
                </div>

                {aiResponse.diagnoseData.issues.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">问题定位</span>
                    {aiResponse.diagnoseData.issues.map((issue, idx) => (
                      <div
                        key={idx}
                        onClick={() => issue.line && onJumpToLine(issue.line)}
                        title={issue.line ? '点击跳转到对应行' : undefined}
                        className={cn(
                          'flex items-baseline gap-1.5 text-[12px] leading-relaxed text-[var(--text-primary)]',
                          issue.line && 'cursor-pointer hover:text-[var(--accent-text)]'
                        )}
                      >
                        {issue.line && (
                          <Badge variant="red" className="cf-mono shrink-0">
                            第 {issue.line} 行
                          </Badge>
                        )}
                        <Badge variant="neutral" className="shrink-0">
                          {issue.type}
                        </Badge>
                        <span>{issue.detail}</span>
                      </div>
                    ))}
                  </div>
                )}

                {aiResponse.diagnoseData.suggestions.length > 0 && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">改进建议</span>
                    <ul className="list-disc space-y-1 pl-4 text-[12px] leading-relaxed text-[var(--text-primary)]/90">
                      {aiResponse.diagnoseData.suggestions.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {aiResponse.diagnoseData.codeSnippet &&
                  (() => {
                    if (!diff) return null;
                    return (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-[11px] font-medium text-[var(--text-muted)]">
                            参考修改
                            <span className="cf-mono inline-flex gap-1.5 font-semibold">
                              <span className="text-emerald-400">+{diff.added}</span>
                              <span className="text-rose-400">-{diff.removed}</span>
                            </span>
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            <Button variant="subtle" size="xs" onClick={onToggleAiPatchView}>
                              {aiPatchView === 'diff' ? '完整代码' : '查看差异'}
                            </Button>
                            <Button
                              variant="success"
                              size="xs"
                              onClick={() => onApplyCode(aiResponse.diagnoseData!.codeSnippet!)}
                            >
                              一键应用修复
                            </Button>
                            <Button
                              variant="subtle"
                              size="xs"
                              onClick={() => onCopyText(aiResponse.diagnoseData!.codeSnippet!)}
                            >
                              <Copy className="h-3 w-3" />
                              复制
                            </Button>
                          </div>
                        </div>
                        {aiPatchView === 'diff' ? (
                          <pre className="cf-mono overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-editor)] py-1.5 text-[11.5px] leading-relaxed">
                            {diff.lines.map((line, idx) => (
                              <div
                                key={idx}
                                className={cn(
                                  'flex px-2.5',
                                  line.kind === 'add' && 'bg-emerald-500/15',
                                  line.kind === 'del' && 'bg-rose-500/15 opacity-80'
                                )}
                              >
                                <span className="w-3.5 shrink-0 select-none opacity-65">
                                  {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
                                </span>
                                <span>{line.text}</span>
                              </div>
                            ))}
                          </pre>
                        ) : (
                          <pre className="cf-mono overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-editor)] p-2.5 text-[11.5px] leading-relaxed">
                            {aiResponse.diagnoseData.codeSnippet}
                          </pre>
                        )}
                      </div>
                    );
                  })()}
              </div>
            )}

            {aiResponse && aiResponse.ok && aiResponse.solutionData && (
              <div className="flex flex-col gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    参考解法（{codeStyle === 'acm' ? 'ACM 纯函数' : 'Class 模式'}）
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="neutral">时间 {aiResponse.solutionData.timeComplexity}</Badge>
                    <Badge variant="neutral">空间 {aiResponse.solutionData.spaceComplexity}</Badge>
                  </div>
                </div>
                {aiResponse.solutionData.approach && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">核心思路</span>
                    <p className="text-[12.5px] leading-relaxed text-[var(--text-primary)]/90">
                      {aiResponse.solutionData.approach}
                    </p>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--text-muted)]">
                      按偏好生成的代码
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="success"
                        size="xs"
                        onClick={() => onApplyCode(aiResponse.solutionData!.code)}
                      >
                        填入编辑器
                      </Button>
                      <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => onCopyText(aiResponse.solutionData!.code)}
                      >
                        <Copy className="h-3 w-3" />
                        复制
                      </Button>
                    </div>
                  </div>
                  <pre className="cf-mono overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-editor)] p-2.5 text-[11.5px] leading-relaxed">
                    {aiResponse.solutionData.code}
                  </pre>
                </div>
              </div>
            )}

            {aiResponse &&
              aiResponse.ok &&
              !aiResponse.diagnoseData &&
              !aiResponse.solutionData &&
              aiResponse.content && (
                <div className="flex flex-col gap-2">
                  {aiResponse.extractedCode && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="success"
                        size="xs"
                        onClick={() => onApplyCode(aiResponse.extractedCode!)}
                      >
                        填入编辑器
                      </Button>
                      <Button
                        variant="subtle"
                        size="xs"
                        onClick={() => onCopyText(aiResponse.extractedCode!)}
                      >
                        <Copy className="h-3 w-3" />
                        复制代码
                      </Button>
                    </div>
                  )}
                  <pre className="cf-mono whitespace-pre-wrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3 text-[12px] leading-relaxed text-[var(--text-primary)]">
                    {aiResponse.content}
                  </pre>
                </div>
              )}

            {showConversation && <Conversation chat={chat} onCopy={onCopyText} />}
          </>
        )}
      </div>
      {!editingStyle && <QuestionBox chat={chat} busy={busy} />}
    </div>
  );
}
