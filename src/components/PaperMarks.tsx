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
