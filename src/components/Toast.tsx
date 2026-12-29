import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';
import { Stamp } from './PaperMarks';

type ToastTone = 'success' | 'error';

interface ToastMessage {
  id: number;
  tone: ToastTone;
  text: string;
}

interface ToastContextValue {
  showToast: (text: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback((text: string, tone: ToastTone = 'success') => {
    const id = Date.now();
    setToast({ id, tone, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast && (
        <div
          className="no-print sheet-enter fixed right-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] left-3 z-50 mx-auto max-w-sm md:right-6 md:bottom-6 md:left-auto"
          role="status"
          aria-live="polite"
        >
          <div className="paper-sheet-raised flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-[var(--ink)]">
            {toast.tone === 'error' ? (
              <Stamp variant="solid" size="xs">
                <span className="flex items-center gap-1">
                  <AlertCircle className="h-3 w-3" /> ERR
                </span>
              </Stamp>
            ) : (
              <Stamp variant="outline" size="xs">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" /> OK
                </span>
              </Stamp>
            )}
            <span className="min-w-0 flex-1 break-words font-mono text-[11px] font-semibold text-[var(--ink)]">
              {toast.text}
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss message"
              className="flex h-9 w-9 shrink-0 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
