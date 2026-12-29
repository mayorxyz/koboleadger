import type { ReactNode } from 'react';

interface StampProps {
  children: ReactNode;
  variant?: 'outline' | 'solid' | 'dashed';
  tilt?: 'left' | 'right' | 'none';
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

/**
 * Tactile black-and-white distressed rubber ink stamp badge used across
 * receipts, daily closings, and stock statuses.
 */
export function Stamp({
  children,
  variant = 'outline',
  tilt = 'none',
  size = 'xs',
  className = '',
}: StampProps) {
  const baseClass =
    variant === 'solid'
      ? 'stamp-box-solid'
      : variant === 'dashed'
      ? 'stamp-box-dashed'
      : 'stamp-box';

  const tiltClass =
    tilt === 'left' ? '-rotate-3' : tilt === 'right' ? 'rotate-2' : '';

  const sizeClass =
    size === 'md'
      ? 'px-2.5 py-1 text-[10.5px] sm:px-3.5 sm:py-1.5 sm:text-xs'
      : size === 'sm'
      ? 'px-2 py-0.5 text-[9.5px] sm:px-2.5 sm:py-1 sm:text-[11px]'
      : 'px-1.5 py-0.5 text-[9px] sm:text-[10px]';

  return (
    <span
      className={`${baseClass} ${tiltClass} ${sizeClass} shrink-0 whitespace-nowrap select-none ${className}`}
    >
      {children}
    </span>
  );
}

interface SignatureMarkProps {
  label?: string;
  name?: string;
  compact?: boolean;
  className?: string;
}

/**
 * Realistic ballpoint/fountain-pen handwritten signature with varying stroke
 * pressure and natural ink line above a dotted signature rule.
 */
export function SignatureMark({
  label = 'Authorized signature',
  name,
  compact = false,
  className = '',
}: SignatureMarkProps) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className={`relative flex items-end gap-1.5 overflow-hidden ${compact ? 'h-8' : 'h-10 sm:h-12'}`}>
        <span className="font-mono text-xs font-bold text-[var(--ink-muted)] select-none pb-0.5">
          ×
        </span>
        <svg
          viewBox="0 0 210 52"
          fill="none"
          aria-hidden="true"
          className={`${compact ? 'h-7 w-28 sm:w-32' : 'h-9 w-36 sm:h-11 sm:w-44'} max-w-full shrink text-[var(--ink)]`}
        >
          {/* Primary ink loop with slight pressure variation */}
          <path
            d="M5 38 C 14 10, 24 4, 21 31 C 19 42, 13 43, 18 35 C 26 22, 34 15, 38 22 C 42 29, 34 39, 44 33 C 54 27, 57 11, 63 14 C 69 17, 59 38, 70 33 C 79 29, 86 20, 91 27 C 96 34, 102 18, 111 23 C 120 28, 125 22, 135 25 C 147 28, 162 20, 178 23 C 188 25, 196 22, 204 20"
            stroke="currentColor"
            strokeWidth="1.95"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.92"
          />
          {/* Subtle pen-lift echo stroke (real ballpoint double-pressure feel) */}
          <path
            d="M17 44 C 68 38, 134 35, 192 37"
            stroke="currentColor"
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.68"
          />
          {/* Tiny ink dot / flourish at end of signature */}
          <circle cx="198" cy="37" r="1.25" fill="currentColor" opacity="0.72" />
          {/* Faint quick dot above letter */}
          <circle cx="90" cy="14" r="1.1" fill="currentColor" opacity="0.6" />
        </svg>
      </div>
      <div className="dotted-rule mt-0.5 pt-1 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
        <span className="truncate">{label}</span>
        {name && <span className="shrink-0 truncate max-w-[45%]">{name}</span>}
      </div>
    </div>
  );
}

interface ReceiptBarcodeProps {
  code: string;
  className?: string;
}

/**
 * Crisp monochrome thermal receipt barcode strip.
 */
export function ReceiptBarcode({ code, className = '' }: ReceiptBarcodeProps) {
  return (
    <div className={`text-center ${className}`} aria-hidden="true">
      <div className="receipt-barcode" />
      <p className="mt-1 font-mono text-[10px] tracking-[0.24em] uppercase text-[var(--ink-muted)] ink-print">
        *{code}*
      </p>
    </div>
  );
}

interface TearLineProps {
  label?: string;
  className?: string;
}

/**
 * Printed horizontal dotted tear line with optional centered mono label.
 */
export function TearLine({ label, className = '' }: TearLineProps) {
  if (!label) {
    return <div className={`dotted-rule ${className}`} aria-hidden="true" />;
  }
  return (
    <div className={`flex items-center gap-2 ${className}`} aria-hidden="true">
      <span className="dotted-rule flex-1" />
      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)] whitespace-nowrap ink-print">
        {label}
      </span>
      <span className="dotted-rule flex-1" />
    </div>
  );
}

interface TapeStripProps {
  className?: string;
}

/**
 * Subtle frosted matte tape strip pinning a physical paper receipt to the desk.
 */
export function TapeStrip({ className = '' }: TapeStripProps) {
  return <div className={`tape-strip no-print ${className}`} aria-hidden="true" />;
}
