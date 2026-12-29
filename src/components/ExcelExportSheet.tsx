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
import { Stamp } from './PaperMarks';

interface ExcelExportSheetProps {
  open: boolean;
  title: string;
  description: string;
  builder: (onProgress: ExportProgressCallback) => Promise<PreparedExcelFile>;
  onClose: () => void;
}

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-sheet-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && status !== 'building') onClose();
      }}
    >
      <div className="sheet-enter paper-sheet-raised max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain border-b-0 px-3.5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:border-b-[1.5px] sm:p-5">
        <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)] sm:hidden" />

        <div className="flex items-start justify-between gap-2.5 pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
          <div className="flex min-w-0 items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--ink)] sm:h-5 sm:w-5" />
            <h2
              id="excel-sheet-title"
              className="min-w-0 break-words font-mono text-xs font-bold uppercase tracking-[0.05em] text-[var(--ink)] sm:text-sm"
            >
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="paper-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[var(--ink-muted)]">
          {description}
        </p>

        {status === 'building' && (
          <div className="mt-5 flex items-center gap-3 border border-dashed border-[var(--ink)] bg-[var(--paper-alt)] p-4 font-mono text-xs text-[var(--ink)]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            <span className="min-w-0 break-words">{progress}</span>
          </div>
        )}

        {status === 'error' && (
          <div className="mt-5 space-y-4">
            <div
              role="alert"
              className="flex items-start gap-2.5 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] p-3.5 text-xs font-semibold text-[var(--ink)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="break-words">{errorMsg}</span>
            </div>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleRetry}
                className="ink-btn min-h-[44px] rounded-[2px] px-5 text-xs uppercase"
              >
                Try again
              </button>
            </div>
          </div>
        )}

        {status === 'ready' && prepared && (
          <div className="mt-5 space-y-4">
            <div className="space-y-1.5 border-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-[var(--ink)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Ready offline
                </span>
                <Stamp variant="outline" size="xs">
                  {(prepared.blob.size / 1024).toFixed(0)} KB
                </Stamp>
              </div>
              <p className="break-all font-mono text-[11px] text-[var(--ink)]">
                {prepared.filename}
              </p>
              <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                {prepared.summaryLine}
              </p>
              {prepared.isEmpty && (
                <p className="pt-1 text-xs text-[var(--ink-muted)]">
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
                  className="paper-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[2px] px-4 text-xs uppercase disabled:opacity-50 whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5 shrink-0" />
                  {sharing ? 'Opening…' : 'Share'}
                </button>
              )}
              <button
                type="button"
                onClick={handleDownload}
                className="ink-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[2px] px-5 text-xs uppercase whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                Download .xlsx
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
