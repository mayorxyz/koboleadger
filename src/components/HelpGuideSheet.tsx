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
      'Tap Sell and tap any product to add it to the cart.',
      'Adjust quantities, add a discount if needed, and pick Cash, Transfer, or POS.',
      'Tap Complete sale. Stock updates immediately, and you can open or void the sale later in Sales.',
    ],
  },
  {
    id: 'restock',
    title: 'How to restock',
    icon: Package,
    to: '/products',
    cta: 'Open Products',
    steps: [
      'Go to Products and tap the item you received (or tap Import to load many items from Excel).',
      'Tap Restock, enter the units added, and update the unit cost if the supplier price changed.',
      'Cost is saved using a weighted average so profit stays realistic. Use Adjust count only for corrections or damage.',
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
      'To move phones or recover cleared browser data, tap Restore from file and pick your backup. Use Export everything for a readable Excel copy.',
    ],
  },
];

export function HelpGuideSheet({ open, onClose }: HelpGuideSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-enter flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[#E2E8F0] bg-white shadow-xl sm:rounded-xl dark:border-[#334155] dark:bg-[#0F172A]">
        {/* Header */}
        <div className="shrink-0 border-b border-[#F1F5F9] px-5 pt-3 pb-3 sm:px-6 sm:pt-5 dark:border-slate-800">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-600" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <HelpCircle className="h-5 w-5 shrink-0 text-[#065F46] dark:text-emerald-400" />
              <div>
                <h2
                  id="help-guide-title"
                  className="text-base font-semibold text-[#0F172A] sm:text-lg dark:text-slate-100"
                >
                  Quick help guide
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Sell, restock, and keep your shop records safe
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close help guide"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:px-6">
          {GUIDES.map(({ id, title, icon: Icon, to, cta, steps }) => (
            <section
              key={id}
              className="rounded-xl border border-[#E2E8F0] bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                  <Icon className="h-4 w-4 shrink-0 text-[#065F46] dark:text-emerald-400" />
                  {title}
                </h3>
                <Link
                  to={to}
                  onClick={onClose}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium text-[#065F46] transition-colors hover:bg-emerald-50 whitespace-nowrap dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                >
                  {cta}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <ol className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-[#475569] dark:text-slate-300">
                {steps.map((text, idx) => (
                  <li key={idx} className="flex gap-2">
                    <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white font-mono text-[10px] font-semibold text-[#065F46] ring-1 ring-[#E2E8F0] dark:bg-slate-900 dark:text-emerald-400 dark:ring-slate-700">
                      {idx + 1}
                    </span>
                    <span>{text}</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}

          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs leading-relaxed text-[#92400E] dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>Offline tip:</strong> All sales, products, and Excel imports/exports
              work without internet and stay on this device until you back them up.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-[#E2E8F0] bg-white px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-6 dark:border-slate-800 dark:bg-[#0F172A]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-lg bg-[#065F46] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
