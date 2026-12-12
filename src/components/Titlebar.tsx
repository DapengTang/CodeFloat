import React, { useMemo, useState } from 'react';
import {
  PanelLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  ListChecks,
  Pin,
  Search,
  Settings,
  Star,
} from 'lucide-react';
import type { AppMode, Problem } from '../types';
import { cn } from '../lib/cn';
import { Button } from './ui/Button';
import { Popover, PopoverContent, PopoverTrigger } from './ui/Popover';
import { SegmentedControl } from './ui/SegmentedControl';

export interface CategoryGroup {
  name: string;
  items: Problem[];
  solvedCount: number;
}

interface TitlebarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  pinned: boolean;
  onTogglePin: () => void;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onOpenSearch: () => void;
  // Problem mode controls
  currentProblem: Problem | null;
  categories: CategoryGroup[];
  selectedCategory: string;
  onSelectCategory: (cat: string) => void;
  onSelectProblem: (problem: Problem) => void;
  onSwitchProblem: (delta: number) => void;
  totalSolved: number;
  totalProblems: number;
  solvedSet: Set<string>;
  starredSet: Set<string>;
  onToggleStar: (id: string) => void;
  sideCollapsed: boolean;
  onToggleSide: () => void;
  onlyUnsolved: boolean;
  onlyStarred: boolean;
  difficultyFilter: 'ALL' | 'Easy' | 'Medium' | 'Hard';
}

const diffDotColor: Record<Problem['difficulty'], string> = {
  Easy: 'bg-emerald-400',
  Medium: 'bg-amber-400',
  Hard: 'bg-rose-400',
};

export const Titlebar: React.FC<TitlebarProps> = ({
  mode,
  onModeChange,
  pinned,
  onTogglePin,
  settingsOpen,
  onToggleSettings,
  onOpenSearch,
  currentProblem,
  categories,
  selectedCategory,
  onSelectCategory,
  onSelectProblem,
  onSwitchProblem,
  totalSolved,
  totalProblems,
  solvedSet,
  starredSet,
  onToggleStar,
  sideCollapsed,
  onToggleSide,
  onlyUnsolved,
  onlyStarred,
  difficultyFilter,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const filteredGroups = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return categories
      .filter((c) => selectedCategory === 'ALL' || c.name === selectedCategory)
      .map((cat) => {
        const items = cat.items.filter((p) => {
          if (onlyUnsolved && solvedSet.has(p.id)) return false;
          if (onlyStarred && !starredSet.has(p.id)) return false;
          if (difficultyFilter !== 'ALL' && p.difficulty !== difficultyFilter) return false;
          if (!q) return true;
          return (
            String(p.number).includes(q) ||
            p.title.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
          );
        });
        return { ...cat, items };
      })
      .filter((cat) => cat.items.length > 0);
  }, [
    categories,
    selectedCategory,
    pickerQuery,
    onlyUnsolved,
    onlyStarred,
    difficultyFilter,
    solvedSet,
    starredSet,
  ]);

  const isStarred = currentProblem ? starredSet.has(currentProblem.id) : false;

  return (
    <header className="cf-drag flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] pr-2.5 pl-[76px] select-none">
      {/* Left: Mode Switch */}
      <div className="cf-no-drag flex shrink-0 items-center gap-2">
        <SegmentedControl
          size="xs"
          value={mode}
          onChange={onModeChange}
          options={[
            {
              value: 'free',
              label: (
                <>
                  <Code2 className="h-3 w-3" />
                  <span>自由</span>
                </>
              ),
            },
            {
              value: 'problem',
              label: (
                <>
                  <ListChecks className="h-3 w-3" />
                  <span>题单</span>
                </>
              ),
            },
          ]}
        />
      </div>

      {/* Center: Unified Problem Picker (replaces 2 native <select> bars) */}
      {mode === 'problem' && currentProblem ? (
        <div className="cf-no-drag flex min-w-0 flex-1 items-center justify-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onSwitchProblem(-1)}
            title="上一题 (⌘[)"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>

          <Popover
            open={pickerOpen}
            onOpenChange={(open) => {
              setPickerOpen(open);
              if (!open) setPickerQuery('');
            }}
          >
            <PopoverTrigger asChild>
              <button
                type="button"
                className="flex h-7 max-w-[260px] min-w-0 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
                title={`${currentProblem.category} · #${currentProblem.number} ${currentProblem.title}`}
              >
                <span
                  className={cn(
                    'h-2 w-2 shrink-0 rounded-full',
                    diffDotColor[currentProblem.difficulty]
                  )}
                />
                <span className="truncate">
                  <span className="text-[var(--text-muted)]">#{currentProblem.number}</span>{' '}
                  {currentProblem.title}
                </span>
                <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
              </button>
            </PopoverTrigger>

            <PopoverContent align="center" className="w-[340px] max-w-[92vw] p-0 overflow-hidden">
              {/* Search inside popover */}
              <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
                <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                <input
                  autoFocus
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="筛选题号、标题或模块..."
                  className="w-full bg-transparent text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
                />
                <span className="shrink-0 text-[10.5px] text-[var(--text-muted)]">
                  {totalSolved}/{totalProblems}
                </span>
              </div>

              {/* Category chips */}
              <div className="flex gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]/60 px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => onSelectCategory('ALL')}
                  className={cn(
                    'shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
                    selectedCategory === 'ALL'
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  全部
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.name}
                    type="button"
                    onClick={() => onSelectCategory(cat.name)}
                    className={cn(
                      'shrink-0 cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors',
                      selectedCategory === cat.name
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    {cat.name}{' '}
                    <span className="opacity-70">
                      {cat.solvedCount}/{cat.items.length}
                    </span>
                  </button>
                ))}
              </div>

              {/* Problem list */}
              <div className="max-h-[300px] overflow-y-auto p-1.5">
                {filteredGroups.map((group) => (
                  <div key={group.name} className="mb-1.5 last:mb-0">
                    <div className="px-2 py-1 text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)]">
                      {group.name} · {group.solvedCount}/{group.items.length}
                    </div>
                    {group.items.map((p) => {
                      const active = p.id === currentProblem.id;
                      const solved = solvedSet.has(p.id);
                      const starred = starredSet.has(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            onSelectProblem(p);
                            setPickerOpen(false);
                          }}
                          className={cn(
                            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition-colors',
                            active
                              ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                'h-1.5 w-1.5 shrink-0 rounded-full',
                                diffDotColor[p.difficulty]
                              )}
                            />
                            <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                              #{p.number}
                            </span>
                            <span className="truncate">{p.title}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {starred && (
                              <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            )}
                            {solved && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))}
                {filteredGroups.length === 0 && (
                  <div className="py-6 text-center text-[12px] text-[var(--text-muted)]">
                    当前筛选条件下没有题目
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onSwitchProblem(1)}
            title="下一题 (⌘])"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-[11.5px] font-medium text-[var(--text-muted)]">
          CodeFloat
        </div>
      )}

      {/* Right: Ghost icon controls */}
      <div className="cf-no-drag flex shrink-0 items-center gap-0.5">
        {mode === 'problem' && currentProblem && (
          <>
            <Button
              variant={isStarred ? 'starred' : 'ghost'}
              size="icon-sm"
              onClick={() => onToggleStar(currentProblem.id)}
              title={isStarred ? '取消标星' : '标星重点复习'}
            >
              <Star className={cn('h-3.5 w-3.5', isStarred && 'fill-current')} />
            </Button>
          </>
        )}

            <Button
              variant={!sideCollapsed ? 'active' : 'ghost'}
              size="icon-sm"
              onClick={onToggleSide}
              title={sideCollapsed ? '展开左栏' : '收起左栏'}
            >
              <PanelLeft className="h-3.5 w-3.5" />
            </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onOpenSearch}
          title="快速搜题 (⌘K)"
        >
          <Search className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant={pinned ? 'active' : 'ghost'}
          size="icon-sm"
          onClick={onTogglePin}
          title={pinned ? '取消窗口置顶 (⌥⇧C 呼出/隐藏)' : '窗口置顶悬浮 (⌥⇧C 呼出/隐藏)'}
        >
          <Pin className="h-3.5 w-3.5" />
        </Button>

        <Button
          variant={settingsOpen ? 'active' : 'ghost'}
          size="icon-sm"
          onClick={onToggleSettings}
          title="设置与隐蔽模式 (⌘,)"
        >
          <Settings className="h-3.5 w-3.5" />
        </Button>
      </div>
    </header>
  );
};
