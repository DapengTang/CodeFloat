import { useMemo, useState } from 'react';
import type { Problem, ProblemPack } from '../types';
import type { Workspace, UpdateWorkspace } from './useWorkspace';

export function useProblem(
  pack: ProblemPack | null,
  workspace: Workspace,
  update: UpdateWorkspace,
  showToast: (msg: string) => void
) {
  const {
    lastCategory: selectedCategory,
    lastProblemId: selectedProblemId,
    solvedIds,
    starredIds,
    reviewNotes,
  } = workspace;
  const [onlyUnsolved, setOnlyUnsolved] = useState(false);
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [difficultyFilter, setDifficultyFilter] = useState<'ALL' | 'Easy' | 'Medium' | 'Hard'>('ALL');
  const [quickSearchOpen, setQuickSearchOpen] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');

  const solvedSet = useMemo(() => new Set(solvedIds), [solvedIds]);
  const starredSet = useMemo(() => new Set(starredIds), [starredIds]);

  const categories = useMemo(() => {
    if (!pack) return [];
    const map = new Map<string, Problem[]>();
    for (const p of pack.problems) {
      const list = map.get(p.category) || [];
      list.push(p);
      map.set(p.category, list);
    }
    return Array.from(map.entries()).map(([name, items]) => ({
      name,
      items,
      solvedCount: items.filter((it) => solvedSet.has(it.id)).length,
    }));
  }, [pack, solvedSet]);

  const visibleProblems = useMemo(() => {
    if (!pack) return [];
    let list =
      selectedCategory === 'ALL'
        ? pack.problems
        : pack.problems.filter((p) => p.category === selectedCategory);
    if (onlyUnsolved) {
      list = list.filter((p) => !solvedSet.has(p.id));
    }
    if (onlyStarred) {
      list = list.filter((p) => starredSet.has(p.id));
    }
    if (difficultyFilter !== 'ALL') {
      list = list.filter((p) => p.difficulty === difficultyFilter);
    }
    return list;
  }, [pack, selectedCategory, onlyUnsolved, onlyStarred, difficultyFilter, solvedSet, starredSet]);

  const currentProblem: Problem | null = useMemo(() => {
    if (visibleProblems.length > 0) {
      return visibleProblems.find((p) => p.id === selectedProblemId) || visibleProblems[0];
    }
    if (!pack) return null;
    return pack.problems.find((p) => p.id === selectedProblemId) || pack.problems[0] || null;
  }, [visibleProblems, pack, selectedProblemId]);

  const handleSwitchProblem = (delta: number) => {
    if (visibleProblems.length === 0 || !currentProblem) return;
    const idx = visibleProblems.findIndex((p) => p.id === currentProblem.id);
    const safeIdx = idx === -1 ? 0 : idx;
    const nextIdx = (safeIdx + delta + visibleProblems.length) % visibleProblems.length;
    update('lastProblemId', visibleProblems[nextIdx].id);
  };

  const handleSelectCategory = (cat: string) => {
    update('lastCategory', cat);
    if (!pack) return;
    let nextList = cat === 'ALL' ? pack.problems : pack.problems.filter((p) => p.category === cat);
    if (onlyUnsolved) {
      nextList = nextList.filter((p) => !solvedSet.has(p.id));
    }
    if (nextList.length > 0 && !nextList.some((p) => p.id === selectedProblemId)) {
      update('lastProblemId', nextList[0].id);
    }
  };

  const handleToggleSolved = (id: string) => {
    const exists = solvedSet.has(id);
    showToast(exists ? '已取消完成标记，可重新刷题' : '已标记为已完成');
    update('solvedIds', (prev) => (exists ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleToggleStar = (id: string) => {
    const exists = starredSet.has(id);
    showToast(exists ? '已取消标星' : '已加入 ⭐ 重点复习');
    update('starredIds', (prev) => (exists ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleRandomProblem = () => {
    if (!visibleProblems.length) return showToast('当前筛选条件下没有题目');
    const pool =
      visibleProblems.length > 1 && currentProblem
        ? visibleProblems.filter((p) => p.id !== currentProblem.id)
        : visibleProblems;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    if (picked) {
      update('lastMode', 'problem');
      update('lastProblemId', picked.id);
      showToast(`随机抽中 #${picked.number} ${picked.title}`);
    }
  };

  const quickSearchMatches = useMemo(() => {
    if (!pack) return [];
    const q = quickSearchQuery.trim().toLowerCase();
    if (!q) return pack.problems.slice(0, 20);
    return pack.problems
      .filter((p) => {
        const hay =
          `${p.number} ${p.title} ${p.category} ${p.difficulty} ${reviewNotes[p.id] || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 25);
  }, [pack, quickSearchQuery, reviewNotes]);

  return {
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
  };
}
