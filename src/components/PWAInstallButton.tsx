import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export function PWAInstallButton({ variant = 'settings' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <p className="text-sm text-[#047857] dark:text-emerald-400">
          Installed on this device and ready to work offline.
        </p>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          variant === 'sidebar'
            ? 'flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
            : 'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#065F46] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        Install app
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
              : 'inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
          }
        >
          <Smartphone className="h-4 w-4 shrink-0" />
          Install on iPhone
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="sheet-enter max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-t-2xl border border-[#E2E8F0] bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-xl sm:rounded-xl sm:p-6 dark:border-slate-700 dark:bg-[#0F172A]">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-600" />
              <div className="flex items-start justify-between gap-3">
                <h3
                  id="ios-install-title"
                  className="text-base font-semibold text-[#0F172A] dark:text-slate-100"
                >
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-[#64748B] transition-colors duration-150 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#475569] dark:text-slate-300">
                <li>1. Tap the Share button in Safari.</li>
                <li>2. Scroll down and tap Add to Home Screen.</li>
                <li>3. Tap Add to launch KoboLedger offline.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-lg bg-[#065F46] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <p className="text-sm text-[#64748B] dark:text-slate-400">
        Open this app in Chrome, Edge, or Safari and choose &ldquo;Install app&rdquo; or
        &ldquo;Add to Home Screen&rdquo; from your browser menu.
      </p>
    );
  }

  return null;
}
