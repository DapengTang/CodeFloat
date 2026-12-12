import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/cn';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors duration-150 select-none cursor-pointer disabled:pointer-events-none disabled:opacity-45 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent)]',
  {
    variants: {
      variant: {
        ghost:
          'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
        subtle:
          'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-active)] hover:border-[var(--border-strong)]',
        primary:
          'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] shadow-xs',
        success:
          'bg-[var(--green-bg)] text-[var(--green-text)] border border-[var(--green-border)] hover:brightness-110',
        active:
          'bg-[var(--accent-soft)] text-[var(--accent-text)] border border-[var(--accent-border)]',
        starred:
          'bg-[var(--amber-bg)] text-[var(--amber)] border border-[var(--amber-border)]',
        danger:
          'bg-[var(--red-bg)] text-[var(--red-text)] border border-[var(--red-border)] hover:brightness-110',
      },
      size: {
        xs: 'h-6 px-2 text-[11px]',
        sm: 'h-7 px-2.5 text-[12px]',
        md: 'h-8 px-3 text-[12.5px]',
        icon: 'h-7 w-7 p-0 text-[12px]',
        'icon-sm': 'h-6 w-6 p-0 text-[11.5px]',
      },
    },
    defaultVariants: {
      variant: 'ghost',
      size: 'sm',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = 'Button';
