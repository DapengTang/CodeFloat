import React from 'react';
import type { Problem } from '../types';
import { Badge } from './ui/Badge';

interface ProblemDrawerProps {
  problem: Problem;
}

const diffVariant: Record<Problem['difficulty'], 'green' | 'amber' | 'red'> = {
  Easy: 'green',
  Medium: 'amber',
  Hard: 'red',
};

const diffLabel: Record<Problem['difficulty'], string> = {
  Easy: '简单',
  Medium: '中等',
  Hard: '困难',
};

export const ProblemDrawer: React.FC<ProblemDrawerProps> = ({ problem }) => {
  return (
    <article className="min-h-0 flex-1 overflow-y-auto p-4">
      <h2 className="mb-2 text-[16px] font-semibold leading-snug text-[var(--text-primary)]">
        <span className="mr-2 text-[var(--text-muted)]">#{problem.number}</span>{problem.title}
      </h2>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={diffVariant[problem.difficulty]}>{diffLabel[problem.difficulty]}</Badge>
        <Badge variant="neutral">{problem.category}</Badge>
      </div>
      <div>
        <p className="mb-5 text-[13px] leading-6 text-[var(--text-primary)]/90">
          {problem.description}
        </p>
        <div className="flex flex-col gap-3">
          {problem.examples.map((ex, i) => (
            <div
              key={i}
              className="cf-mono [overflow-wrap:anywhere] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)]/80 px-2.5 py-1.5 text-[11.5px] leading-relaxed text-[var(--text-secondary)]"
            >
              <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">示例 {i+1}</div>
              <div>
                <span className="font-semibold text-[var(--text-primary)]">输入 </span>
                {ex.input}
              </div>
              <div>
                <span className="font-semibold text-[var(--text-primary)]">输出 </span>
                {ex.output}
              </div>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
};
