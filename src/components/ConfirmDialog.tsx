import React from 'react';
import { X } from 'lucide-react';
import { Stamp } from './PaperMarks';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  children?: React.ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  children,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="sheet-enter paper-sheet-raised max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain border-b-0 px-3.5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:border-b-[1.5px] sm:p-5">
        <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)] sm:hidden" />

        <div className="flex items-start justify-between gap-2.5 pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
          <div className="min-w-0">
            {destructive && (
              <Stamp variant="dashed" size="xs" className="mb-1.5">
                CONFIRM
              </Stamp>
            )}
            <h2
              id="confirm-dialog-title"
              className="font-mono break-words text-sm font-bold uppercase tracking-tight text-[var(--ink)] sm:text-base"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close dialog"
            className="paper-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
          {description}
        </p>

        {children && <div className="mt-4">{children}</div>}

        <div className="dotted-rule mt-6 pt-4 flex flex-col-reverse gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase whitespace-nowrap shrink-0"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`ink-btn min-h-[44px] rounded-[2px] px-5 text-xs uppercase whitespace-nowrap shrink-0 disabled:opacity-50 ${
              destructive ? 'ring-2 ring-[var(--ink)] ring-offset-2 ring-offset-[var(--paper)]' : ''
            }`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
