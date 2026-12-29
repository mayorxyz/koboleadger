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
        <p className="font-mono text-xs text-[var(--ink)]">
          [INSTALLED] Ready on this device for offline use.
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
            ? 'paper-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[2px] px-3 text-xs uppercase whitespace-nowrap'
            : 'ink-btn inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[2px] px-4 text-xs uppercase whitespace-nowrap'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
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
              ? 'paper-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[2px] px-3 text-xs uppercase whitespace-nowrap'
              : 'paper-btn inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[2px] px-4 text-xs uppercase whitespace-nowrap'
          }
        >
          <Smartphone className="h-3.5 w-3.5 shrink-0" />
          Install on iPhone
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
          >
            <div className="sheet-enter paper-sheet-raised max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain border-b-0 px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:border-b-[1.5px] sm:p-6">
              <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)] sm:hidden" />
              <div className="flex items-start justify-between gap-3 pb-3 border-b-[1.5px] border-dotted border-[var(--ink)]">
                <h3
                  id="ios-install-title"
                  className="font-mono text-sm font-bold uppercase text-[var(--ink)]"
                >
                  Install on iPhone
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close instructions"
                  className="paper-btn flex h-11 w-11 items-center justify-center rounded-[2px]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[var(--ink-soft)]">
                <li>1. Tap the Share button in Safari.</li>
                <li>2. Scroll down and tap Add to Home Screen.</li>
                <li>3. Tap Add to launch KoboLedger offline.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="ink-btn mt-5 min-h-[44px] w-full rounded-[2px] px-4 text-xs uppercase"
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
      <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
        Open this app in Chrome, Edge, or Safari and choose &ldquo;Install app&rdquo; or
        &ldquo;Add to Home Screen&rdquo; from your browser menu.
      </p>
    );
  }

  return null;
}
