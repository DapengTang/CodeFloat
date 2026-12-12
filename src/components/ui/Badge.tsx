import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium leading-none select-none',
  {
    variants: {
      variant: {
        neutral: 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)]',
        accent: 'bg-[var(--accent-soft)] text-[var(--accent-text)]',
        green: 'bg-[var(--green-bg)] text-[var(--green-text)]',
        amber: 'bg-[var(--amber-bg)] text-[var(--amber)]',
        red: 'bg-[var(--red-bg)] text-[var(--red-text)]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
