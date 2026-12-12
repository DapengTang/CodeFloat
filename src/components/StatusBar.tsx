import React from 'react';
import { AlertTriangle, EyeOff, Terminal, XCircle } from 'lucide-react';
import type { AppMode, ViewStyleMode } from '../types';

type Cursor = { line: number; column: number };
export function createCursorStore() {
  let current: Cursor = { line: 1, column: 1 };
  const observers = new Set<() => void>();
  return {
    get: () => current,
    set: (next: Cursor) => {
      if (next.line === current.line && next.column === current.column) return;
      current = next;
      observers.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      observers.add(listener);
      return () => {
        observers.delete(listener);
      };
    },
  };
}
type CursorStore = ReturnType<typeof createCursorStore>;
export function CursorPosition({ store }: { store: CursorStore }) {
  const cursor = React.useSyncExternalStore(store.subscribe, store.get, store.get);
  return (
    <>
      行 {cursor.line}，列 {cursor.column}
    </>
  );
}

import { elapsedSeconds, type useReview } from '../hooks/useReview';

export function TimerControls({ review }: { review: ReturnType<typeof useReview> }) {
  const { timer } = review;
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    setNow(Date.now());
    if (!timer || timer.start === null) return;
    const id = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [timer]);
  if (!timer) return null;
  const remaining = timer.limit - elapsedSeconds(timer, Math.max(timer.start ?? 0, now));
  const seconds = Math.abs(remaining);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <button
      title={timer.start === null ? '继续计时' : '暂停计时'}
      onClick={review.toggleTimer}
      className={
        'cf-mono cursor-pointer whitespace-nowrap text-xs ' +
        (remaining <= 0 ? 'text-[var(--red-text)]' : 'text-[var(--accent-text)]')
      }
    >
      {timer.start === null ? '▶ ' : 'Ⅱ '}
      {remaining <= 0 ? '+' : ''}
      {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
    </button>
  );
}

interface StatusBarProps {
  practice: React.ReactNode;
  mode: AppMode;
  totalSolved: number;
  totalProblems: number;
  solveRound: number;
  cursor: CursorStore;
  syntaxCount: number;
  runtimeCount: number;
  warningCount: number;
  onOpenProblems: () => void;
  onApplyViewStyle: (style: ViewStyleMode) => void;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  mode,
  totalSolved,
  totalProblems,
  solveRound,
  cursor,
  practice,
  syntaxCount,
  runtimeCount,
  warningCount,
  onOpenProblems,
  onApplyViewStyle,
}) => {
  const errCount = syntaxCount + runtimeCount;
  const pct = totalProblems > 0 ? Math.round((totalSolved / totalProblems) * 100) : 0;

  return (
    <footer className="flex h-[24px] shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 text-[11px] text-[var(--text-muted)] select-none">
      {/* Left: Progress + Diagnostics */}
      <div className="flex min-w-0 items-center gap-3">
        {mode === 'problem' && totalProblems > 0 && (
          <div
            className="flex items-center gap-1.5"
            title={`第 ${solveRound} 轮进度：已完成 ${totalSolved} / ${totalProblems} 题 (${pct}%)`}
          >
            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--bg-elevated)]">
              <div
                className="h-full rounded-full bg-emerald-400/80 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="cf-mono text-[10.5px] text-[var(--text-secondary)]">
              {totalSolved}/{totalProblems}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenProblems}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          title="查看报错与输出"
        >
          <span
            className={
              errCount > 0
                ? 'inline-flex items-center gap-0.5 text-[var(--red-text)]'
                : 'inline-flex items-center gap-0.5'
            }
          >
            <XCircle className="h-3 w-3" />
            {errCount}
          </span>
          <span
            className={
              warningCount > 0
                ? 'inline-flex items-center gap-0.5 text-[var(--amber)]'
                : 'inline-flex items-center gap-0.5'
            }
          >
            <AlertTriangle className="h-3 w-3" />
            {warningCount}
          </span>
        </button>
      </div>

      {practice}
      {/* Right: Cursor + Quick stealth switch */}
      <div className="flex shrink-0 items-center gap-2.5">
        <span className="cf-mono hidden text-[10.5px] sm:inline">
          <CursorPosition store={cursor} />
        </span>
        <span className="hidden text-[10.5px] sm:inline">Python · 4 空格</span>
        <div className="flex items-center gap-0.5 border-l border-[var(--border-subtle)] pl-2">
          <button
            type="button"
            onClick={() => onApplyViewStyle('zen')}
            title="切换极简纯代码模式 (⌘\)"
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <EyeOff className="h-2.5 w-2.5" />
            极简
          </button>
          <button
            type="button"
            onClick={() => onApplyViewStyle('vscode')}
            title="切换 VS Code 隐蔽模式"
            className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Terminal className="h-2.5 w-2.5" />
            VS Code
          </button>
        </div>
      </div>
    </footer>
  );
};
