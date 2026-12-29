import { Link } from 'react-router-dom';
import {
  HelpCircle,
  ShoppingBag,
  Package,
  Download,
  X,
  ArrowRight,
  WifiOff,
} from 'lucide-react';
import { Stamp } from './PaperMarks';

interface HelpGuideSheetProps {
  open: boolean;
  onClose: () => void;
}

const GUIDES = [
  {
    id: 'sell',
    title: 'How to sell',
    icon: ShoppingBag,
    to: '/sell',
    cta: 'Open Sell',
    steps: [
      'Tap Sell and tap any product to print it onto the slip.',
      'Adjust quantities, add a discount if needed, and pick Cash, Transfer, or POS.',
      'Tap Complete sale. Stock updates live, and you can print or void the receipt in Sales.',
    ],
  },
  {
    id: 'restock',
    title: 'How to restock',
    icon: Package,
    to: '/products',
    cta: 'Open Products',
    steps: [
      'Go to Products and tap the item received (or tap Import to load items from Excel).',
      'Tap Restock, enter the units added, and update unit cost if the supplier price changed.',
      'Cost uses a weighted average so profit stays accurate. Use Correct count only for recounts or damage.',
    ],
  },
  {
    id: 'backup',
    title: 'How to back up',
    icon: Download,
    to: '/settings',
    cta: 'Open Settings',
    steps: [
      'Open Settings and tap Export JSON backup regularly.',
      'Save the file somewhere safe (Google Drive, WhatsApp, email, or a laptop).',
      'To move phones or recover cleared browser data, tap Restore from file and pick your backup.',
    ],
  },
];

export function HelpGuideSheet({ open, onClose }: HelpGuideSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-enter paper-sheet-raised flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden border-b-0 sm:border-b-[1.5px]">
        <div className="shrink-0 border-b-[1.5px] border-dotted border-[var(--ink)] px-3.5 pt-3 pb-2.5 sm:px-5 sm:pt-4">
          <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)] sm:hidden" />
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <HelpCircle className="h-4 w-4 shrink-0 text-[var(--ink)] sm:h-5 sm:w-5" />
              <div className="min-w-0">
                <h2
                  id="help-guide-title"
                  className="font-mono text-xs font-bold uppercase tracking-[0.06em] text-[var(--ink)] sm:text-sm"
                >
                  Quick Help Guide
                </h2>
                <p className="text-[11px] text-[var(--ink-muted)] sm:text-xs">
                  Sell, restock, and keep your shop records safe
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close help guide"
              className="paper-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3.5 py-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:px-5">
          {GUIDES.map(({ id, title, icon: Icon, to, cta, steps }) => (
            <section
              key={id}
              className="paper-sheet bg-[var(--paper-alt)] p-4"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-dotted border-[var(--ink)]">
                <h3 className="flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.06em] text-[var(--ink)]">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  {title}
                </h3>
                <Link
                  to={to}
                  onClick={onClose}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 font-mono text-[11px] font-bold uppercase text-[var(--ink)] underline underline-offset-4 whitespace-nowrap"
                >
                  {cta}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-[var(--ink-soft)]">
                {steps.map((text, idx) => (
                  <li key={idx} className="flex gap-2.5">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center border border-[var(--ink)] bg-[var(--paper)] font-mono text-[10px] font-bold text-[var(--ink)]">
                      {idx + 1}
                    </span>
                    <span>{text}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}

          <div className="flex items-start gap-2.5 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper)] p-3.5 text-xs leading-relaxed text-[var(--ink)]">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-1">
              <Stamp variant="solid" size="xs">
                OFFLINE TIP
              </Stamp>
              <p>
                All sales, products, and Excel imports/exports work without internet and
                stay on this device until you back them up.
              </p>
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="ink-btn min-h-[44px] w-full rounded-[2px] px-5 text-xs uppercase"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
