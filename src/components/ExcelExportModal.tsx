import { useEffect, useState, type FormEvent } from 'react';
import {
  FileSpreadsheet,
  X,
  AlertCircle,
  Download,
  Share2,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import {
  canShareExcelFile,
  getExcelReportFilename,
  getShopName,
  prepareExcelReportFile,
  shareExcelFile,
  triggerExcelDownload,
  type PreparedExcelFile,
} from '../services/excelExport';
import { getLocalDateKey } from '../services/dates';
import { useToast } from './Toast';
import { Stamp } from './PaperMarks';

interface ExcelExportModalProps {
  open: boolean;
  onClose: () => void;
}

function getDaysAgoKey(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return getLocalDateKey(d);
}

function getMonthStartKey(): string {
  const d = new Date();
  return getLocalDateKey(new Date(d.getFullYear(), d.getMonth(), 1));
}

export function ExcelExportModal({ open, onClose }: ExcelExportModalProps) {
  const { showToast } = useToast();
  const todayKey = getLocalDateKey();
  const [startDate, setStartDate] = useState(() => getDaysAgoKey(6));
  const [endDate, setEndDate] = useState(todayKey);
  const [shopName, setShopName] = useState('KoboLedger');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [prepared, setPrepared] = useState<PreparedExcelFile | null>(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setProgress(null);
    setPrepared(null);
    getShopName().then(setShopName).catch(() => {});
  }, [open]);

  if (!open) return null;

  async function handleBuild(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setPrepared(null);
    if (!startDate || !endDate) {
      setErrorMsg('Pick both a start date and an end date.');
      return;
    }
    if (startDate > endDate) {
      setErrorMsg('Start date cannot be after end date.');
      return;
    }

    setExporting(true);
    setProgress('Reading local records…');
    try {
      const file = await prepareExcelReportFile(startDate, endDate, undefined, (msg) =>
        setProgress(msg)
      );
      setPrepared(file);
      setProgress(null);
      if (file.isEmpty) {
        showToast('Excel ready — no sales or expenses in that date range.');
      } else {
        showToast(`Excel report ready: ${file.filename}`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not create the Excel file.'
      );
      setProgress(null);
    } finally {
      setExporting(false);
    }
  }

  function handleDownload() {
    if (!prepared) return;
    triggerExcelDownload(prepared);
    showToast(`Downloaded ${prepared.filename}`);
  }

  async function handleShare() {
    if (!prepared) return;
    setSharing(true);
    try {
      const result = await shareExcelFile(prepared);
      if (result === 'shared') {
        showToast('Excel report shared.');
      } else if (result === 'unsupported') {
        showToast('File sharing is not supported on this device. Use Download.', 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share file.', 'error');
    } finally {
      setSharing(false);
    }
  }

  const filenamePreview =
    startDate && endDate && startDate <= endDate
      ? getExcelReportFilename(startDate, endDate, shopName)
      : getExcelReportFilename('START', 'END', shopName);
  const shareSupported = prepared ? canShareExcelFile(prepared) : false;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
    >
      <form
        onSubmit={handleBuild}
        className="sheet-enter paper-sheet-raised max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain border-b-0 px-3.5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:border-b-[1.5px] sm:p-5"
      >
        <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)] sm:hidden" />

        <div className="flex items-start justify-between gap-2.5 pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
          <div className="flex min-w-0 items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--ink)] sm:h-5 sm:w-5" />
            <h2
              id="excel-export-title"
              className="min-w-0 break-words font-mono text-xs font-bold uppercase tracking-[0.05em] text-[var(--ink)] sm:text-sm"
            >
              Export to Excel
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            aria-label="Close dialog"
            className="paper-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-[var(--ink-muted)]">
          Creates an offline <span className="font-mono">.xlsx</span> workbook for{' '}
          <strong className="text-[var(--ink)]">{shopName}</strong> with Summary (charts),
          Sales, Sale Items, Products, Restock, and Expenses.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { label: 'Last 7 days', start: getDaysAgoKey(6), end: todayKey },
            { label: 'Last 30 days', start: getDaysAgoKey(29), end: todayKey },
            { label: 'This month', start: getMonthStartKey(), end: todayKey },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setStartDate(preset.start);
                setEndDate(preset.end);
                setPrepared(null);
                setErrorMsg(null);
              }}
              className="paper-btn min-h-[40px] rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label
              htmlFor="excel-start-date"
              className="font-mono block text-[11px] font-bold uppercase text-[var(--ink)]"
            >
              Start date
            </label>
            <input
              id="excel-start-date"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPrepared(null);
                setErrorMsg(null);
              }}
              required
              className="paper-input mt-1 min-h-[44px] w-full min-w-0 px-3 font-mono text-base sm:text-xs"
            />
          </div>
          <div className="min-w-0">
            <label
              htmlFor="excel-end-date"
              className="font-mono block text-[11px] font-bold uppercase text-[var(--ink)]"
            >
              End date
            </label>
            <input
              id="excel-end-date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPrepared(null);
                setErrorMsg(null);
              }}
              required
              className="paper-input mt-1 min-h-[44px] w-full min-w-0 px-3 font-mono text-base sm:text-xs"
            />
          </div>
        </div>

        <p className="mt-3 break-all border border-dotted border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2 font-mono text-[11px] text-[var(--ink)]">
          {filenamePreview}
        </p>

        {exporting && progress && (
          <div className="mt-3 flex items-center gap-2.5 border border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 font-mono text-xs text-[var(--ink)]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
            <span>{progress}</span>
          </div>
        )}

        {prepared && !exporting && (
          <div className="mt-3 space-y-1.5 border-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-[var(--ink)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Ready offline
              </span>
              <Stamp variant="outline" size="xs">
                {(prepared.blob.size / 1024).toFixed(0)} KB · {prepared.sheetCount} SH
              </Stamp>
            </div>
            {prepared.isEmpty && (
              <p className="text-xs text-[var(--ink-muted)]">
                No sales or expenses were recorded in this range — headers and current
                stock are still included.
              </p>
            )}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
        )}

        <div className="dotted-rule mt-5 pt-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          {!prepared ? (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={exporting}
                className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="ink-btn min-h-[44px] rounded-[2px] px-5 text-xs uppercase disabled:opacity-50 whitespace-nowrap"
              >
                {exporting ? 'Building…' : 'Prepare Excel'}
              </button>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </form>
    </div>
  );
}
