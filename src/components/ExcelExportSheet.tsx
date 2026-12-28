import { useEffect, useState } from 'react';
import {
  FileSpreadsheet,
  Download,
  Share2,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  canShareExcelFile,
  shareExcelFile,
  triggerExcelDownload,
  type ExportProgressCallback,
  type PreparedExcelFile,
} from '../services/excelExport';
import { useToast } from './Toast';

interface ExcelExportSheetProps {
  open: boolean;
  title: string;
  description: string;
  builder: (onProgress: ExportProgressCallback) => Promise<PreparedExcelFile>;
  onClose: () => void;
}

/**
 * Reusable mobile-friendly bottom sheet for one-click offline Excel exports.
 * Shows build progress, empty-range notice, Download, and Share (when supported).
 */
export function ExcelExportSheet({
  open,
  title,
  description,
  builder,
  onClose,
}: ExcelExportSheetProps) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<'building' | 'ready' | 'error'>('building');
  const [progress, setProgress] = useState('Starting export…');
  const [prepared, setPrepared] = useState<PreparedExcelFile | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStatus('building');
    setProgress('Reading local records…');
    setPrepared(null);
    setErrorMsg(null);

    builder((msg) => {
      if (!cancelled) setProgress(msg);
    })
      .then((file) => {
        if (cancelled) return;
        setPrepared(file);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Could not build the Excel file.');
        setStatus('error');
      });

    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const shareSupported = prepared ? canShareExcelFile(prepared) : false;

  function handleDownload() {
    if (!prepared) return;
    triggerExcelDownload(prepared);
    showToast(`Downloaded ${prepared.filename}`);
  }

  async function handleShare() {
    if (!prepared) return;
    setSharing(true);
    try {
      const outcome = await shareExcelFile(prepared);
      if (outcome === 'shared') {
        showToast('Excel file shared.');
      } else if (outcome === 'unsupported') {
        showToast('File sharing is not supported on this browser. Use Download instead.', 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share file.', 'error');
    } finally {
      setSharing(false);
    }
  }

  function handleRetry() {
    setStatus('building');
    setProgress('Retrying export…');
    setErrorMsg(null);
    builder((msg) => setProgress(msg))
      .then((file) => {
        setPrepared(file);
        setStatus('ready');
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Could not build the Excel file.');
        setStatus('error');
      });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && status !== 'building') onClose();
      }}
    >
      <div className="sheet-enter max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-[#E2E8F0] bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-xl sm:rounded-xl sm:p-6 dark:border-[#334155] dark:bg-[#0F172A]">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-600" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-[#065F46] dark:text-emerald-400" />
            <h2
              id="excel-sheet-title"
              className="truncate text-base font-semibold text-[#0F172A] sm:text-lg dark:text-slate-100"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
          {description}
        </p>

        {status === 'building' && (
          <div className="mt-5 flex items-center gap-3 rounded-xl bg-slate-50 p-4 text-sm text-[#334155] dark:bg-slate-800/70 dark:text-slate-200">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#065F46] dark:text-emerald-400" />
            <span className="min-w-0 break-words">{progress}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="mt-5 space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#334155] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleRetry}
                className="min-h-[44px] rounded-lg bg-[#065F46] px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-[#047857] dark:bg-emerald-600"
              >
                Try again
              </button>
            </div>
          </div>
        )}

        {status === 'ready' && prepared && (
          <div className="mt-5 space-y-4">
            <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-[#ECFDF5] p-4 dark:border-emerald-900/60 dark:bg-emerald-950/40">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46] dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Excel file ready offline</span>
              </div>
              <p className="break-all font-mono text-xs text-[#0F172A] dark:text-slate-200">
                {prepared.filename}
              </p>
              <p className="text-xs text-[#475569] tabular-nums dark:text-slate-300">
                {prepared.summaryLine} · {(prepared.blob.size / 1024).toFixed(0)} KB
              </p>
              {prepared.isEmpty && (
                <p className="pt-1 text-xs font-medium text-[#B45309] dark:text-amber-300">
                  No matching rows were found — the workbook includes headers and a note.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:justify-end">
              {shareSupported && (
                <button
                  type="button"
                  onClick={handleShare}
                  disabled={sharing}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Share2 className="h-4 w-4 shrink-0" />
                  {sharing ? 'Opening share…' : 'Share'}
                </button>
              )}
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#065F46] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#047857] whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <Download className="h-4 w-4 shrink-0" />
                Download .xlsx
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
