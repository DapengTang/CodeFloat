import React, { useEffect, useRef, useState } from 'react';
import { Check, Search, Star } from 'lucide-react';
import type { Problem } from '../types';
import { cn } from '../lib/cn';
import { Badge } from './ui/Badge';

interface QuickSearchModalProps {
  open: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  matches: Problem[];
  currentProblemId: string | null;
  solvedSet: Set<string>;
  starredSet: Set<string>;
  onSelect: (p: Problem) => void;
  onClose: () => void;
}

const diffVariant: Record<Problem['difficulty'], 'green' | 'amber' | 'red'> = {
  Easy: 'green',
  Medium: 'amber',
  Hard: 'red',
};

export const QuickSearchModal: React.FC<QuickSearchModalProps> = ({
  open,
  query,
  onQueryChange,
  matches,
  currentProblemId,
  solvedSet,
  starredSet,
  onSelect,
  onClose,
}) => {
  const results = useRef<HTMLDivElement>(null);
  const [highlightIdx, setHighlightIdx] = useState(0);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, open]);

  useEffect(() => {
    results.current?.children[highlightIdx]?.scrollIntoView({ block: 'nearest' });
  }, [open, highlightIdx, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-60 flex items-start justify-center bg-black/50 px-3 pt-[52px] backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex w-[460px] max-w-full flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-panel)] shadow-[0_24px_60px_rgba(0,0,0,0.55)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]/80 px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setHighlightIdx((i) => Math.min(i + 1, Math.max(0, matches.length - 1)));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setHighlightIdx((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && matches.length > 0) {
                onSelect(matches[highlightIdx] || matches[0]);
              }
            }}
            placeholder="输入题号、标题、模块或口诀关键词..."
            className="flex-1 bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
          />
          <kbd className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div ref={results} className="flex max-h-[320px] flex-col gap-0.5 overflow-y-auto p-1.5">
          {matches.map((p, idx) => {
            const active = idx === highlightIdx;
            const isCurrent = currentProblemId === p.id;
            const solved = solvedSet.has(p.id);
            const starred = starredSet.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => onSelect(p)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors',
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-primary)]/90 hover:bg-[var(--bg-hover)]'
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="cf-mono shrink-0 text-[11px] text-[var(--text-muted)]">
                    #{p.number}
                  </span>
                  <span className="truncate font-medium">{p.title}</span>
                  {isCurrent && <Badge variant="accent">当前</Badge>}
                </span>

                <span className="flex shrink-0 items-center gap-1.5">
                  {starred && <Star className="h-3 w-3 fill-amber-400 text-amber-400" />}
                  {solved && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                  <span className="text-[11px] text-[var(--text-muted)]">{p.category}</span>
                  <Badge variant={diffVariant[p.difficulty]}>{p.difficulty}</Badge>
                </span>
              </button>
            );
          })}
          {matches.length === 0 && (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              没有匹配的题目
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
