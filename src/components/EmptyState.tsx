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
    <div className="flex flex-col items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-6 py-12 text-center dark:border-slate-800 dark:bg-[#0F172A]">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-[#475569] dark:bg-slate-800 dark:text-slate-300">
        {icon}
      </div>
      <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
        {title}
      </h2>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-[#64748B] dark:text-slate-400">
        {description}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
        {actionLabel && actionTo && (
          <Link
            to={actionTo}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#065F46] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
          >
            {actionLabel}
          </Link>
        )}
        {actionLabel && !actionTo && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[#065F46] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0"
          >
            {actionLabel}
          </button>
        )}
        {secondaryAction}
      </div>
    </div>
  );
}
