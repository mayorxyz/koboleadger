import React from 'react';
import { Link } from 'react-router-dom';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionTo,
  onAction,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <div className="paper-sheet flex flex-col items-center justify-center border-dashed px-4 py-8 text-center sm:px-6 sm:py-10">
      <div className="mb-4 flex h-12 w-12 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] text-[var(--ink)]">
        {icon}
      </div>
      <h2 className="font-mono text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
        {title}
      </h2>
      <p className="mt-2 max-w-sm text-xs leading-relaxed text-[var(--ink-muted)]">
        {description}
      </p>
      {(actionLabel || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && actionTo && (
            <Link
              to={actionTo}
              className="ink-btn inline-flex min-h-[44px] items-center justify-center rounded-[2px] px-5 text-xs uppercase whitespace-nowrap shrink-0"
            >
              {actionLabel}
            </Link>
          )}
          {actionLabel && !actionTo && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="ink-btn inline-flex min-h-[44px] items-center justify-center rounded-[2px] px-5 text-xs uppercase whitespace-nowrap shrink-0"
            >
              {actionLabel}
            </button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
