import { useCallback, useRef, useState } from 'react';
import type { CodeStyleMode, ExecutionResult, PracticeRecord, Problem } from '../types';
import type { UpdateWorkspace } from './useWorkspace';

export const intervals = [1, 3, 7, 14, 30];
export function planReview(now: number, level: number) {
  const date = new Date(now);
  date.setDate(date.getDate() + intervals[level]);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function recordAttempt(
  prev: PracticeRecord | undefined,
  result: ExecutionResult,
  code: string,
  style: CodeStyleMode,
  now: number,
  timedSeconds?: number,
  assisted = false
): PracticeRecord {
  const passed = !!result.summary?.allPassed;
  // Repeated submits before the due date should not skip multiple review stages.
  const level =
    !passed || !prev?.lastPassed
      ? 0
      : Math.min(intervals.length - 1, prev.level + Number(prev.dueAt <= now));
  const failed = result.testResults?.find((test) => !test.passed);
  const previous = prev?.mistakes ?? [];
  const mistake = {
    at: now,
    code,
    style,
    reason: (
      failed?.error ||
      result.diagnostics.find((d) => d.kind !== 'warning')?.message ||
      (failed ? '用例 ' + failed.index + ' 答案不符' : '未通过')
    ).slice(0, 500),
    input: failed?.inputDisplay.slice(0, 2000),
    actual: failed?.actualDisplay.slice(0, 2000),
    expected: failed?.expectedDisplay.slice(0, 2000),
  };
  return {
    history: [...(prev?.history ?? []), { at: now, passed, assisted, style }],
    attempts: (prev?.attempts ?? 0) + 1,
    passes: (prev?.passes ?? 0) + Number(passed),
    firstPassedAt: prev?.firstPassedAt ?? (passed ? now : undefined),
    lastAt: now,
    lastPassed: passed,
    level,
    dueAt: passed && prev?.lastPassed && prev.dueAt > now ? prev.dueAt : planReview(now, level),
    lastTimedSeconds: timedSeconds ?? prev?.lastTimedSeconds,
    mistakes: passed ? previous : [mistake, ...previous.filter((m) => m.code !== code)].slice(0, 3),
  };
}

export type Timer = { id: string; start: number | null; elapsed: number; limit: number };
export function elapsedSeconds(timer: Timer, now: number) {
  return Math.floor((timer.elapsed + (timer.start === null ? 0 : now - timer.start)) / 1000);
}

export function useReview(update: UpdateWorkspace) {
  const helped = useRef(new Set<string>());
  const markHelp = (draft: string) => {
    if (!draft.startsWith('free')) helped.current.add(draft);
  };
  const [reviewOpen, setReviewOpen] = useState(false);
  const [timer, setTimer] = useState<Timer | null>(null);
  const onJudge = useCallback(
    (p: Problem, code: string, style: CodeStyleMode, res: ExecutionResult) => {
      if (res.stopped || (!res.summary && !res.timedOut)) return;
      const now = Date.now();
      const assisted = helped.current.delete(p.id + ':' + style);
      const timed = timer?.id === p.id ? elapsedSeconds(timer, now) : undefined;
      update('practice', (prev) => ({
        ...prev,
        [p.id]: recordAttempt(prev[p.id], res, code, style, now, timed, assisted),
      }));
      if (res.summary?.allPassed) {
        update('solvedIds', (prior) => (prior.includes(p.id) ? prior : [...prior, p.id]));
        update('acCodes', (prior) => ({ ...prior, [p.id]: code }));
        if (timed !== undefined) setTimer((current) => (current === timer ? null : current));
      }
    },
    [timer, update]
  );

  const grade = (id: string, easy: boolean) => {
    const now = Date.now();
    update('practice', (prev) => {
      const record = prev[id];
      if (!record) return prev;
      const level = easy ? Math.min(intervals.length - 1, record.level + 1) : 0;
      return { ...prev, [id]: { ...record, level, dueAt: planReview(now, level) } };
    });
  };
  function toggleTimer() {
    const now = Date.now();
    setTimer(
      (t) =>
        t &&
        (t.start === null
          ? { ...t, start: now }
          : { ...t, elapsed: t.elapsed + now - t.start, start: null })
    );
  }
  return { markHelp, reviewOpen, setReviewOpen, timer, setTimer, toggleTimer, grade, onJudge };
}
