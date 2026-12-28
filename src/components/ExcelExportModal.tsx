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
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !exporting) onClose();
      }}
    >
      <form
        onSubmit={handleBuild}
        className="sheet-enter max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl border border-[#E2E8F0] bg-white px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shadow-xl sm:rounded-xl sm:p-6 dark:border-slate-700 dark:bg-[#0F172A]"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-600" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-[#065F46] dark:text-emerald-400" />
            <h2
              id="excel-export-title"
              className="truncate text-base font-semibold text-[#0F172A] sm:text-lg dark:text-slate-100"
            >
              Export to Excel
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={exporting}
            aria-label="Close dialog"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
          Creates an offline <span className="font-mono">.xlsx</span> workbook for{' '}
          <span className="font-medium text-[#0F172A] dark:text-slate-200">{shopName}</span>{' '}
          with Summary (charts), Sales, Sale Items, Products, Restock, and Expenses. Works
          in Excel, Google Sheets, and WPS Office.
        </p>

        {/* Quick Date Presets */}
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
              className="min-h-[40px] rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-medium text-[#475569] transition-colors hover:bg-slate-50 hover:text-[#0F172A] whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label
              htmlFor="excel-start-date"
              className="block text-xs font-medium text-[#475569] dark:text-slate-300"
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
              className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-[#CBD5E1] bg-white px-3 text-base text-[#0F172A] focus:border-[#065F46] focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="min-w-0">
            <label
              htmlFor="excel-end-date"
              className="block text-xs font-medium text-[#475569] dark:text-slate-300"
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
              className="mt-1 min-h-[44px] w-full min-w-0 rounded-lg border border-[#CBD5E1] bg-white px-3 text-base text-[#0F172A] focus:border-[#065F46] focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <p className="mt-3 break-all rounded-lg bg-slate-50 px-3 py-2 font-mono text-xs text-[#475569] dark:bg-slate-800/80 dark:text-slate-300">
          {filenamePreview}
        </p>

        {exporting && progress && (
          <div className="mt-3 flex items-center gap-2.5 rounded-lg bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-[#334155] dark:bg-slate-800/70 dark:text-slate-200">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#065F46] dark:text-emerald-400" />
            <span>{progress}</span>
          </div>
        )}

        {prepared && !exporting && (
          <div className="mt-3 space-y-1.5 rounded-lg border border-emerald-200 bg-[#ECFDF5] p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#065F46] dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                Ready offline · {(prepared.blob.size / 1024).toFixed(0)} KB ·{' '}
                {prepared.sheetCount} sheets
              </span>
            </div>
            {prepared.isEmpty && (
              <p className="text-xs font-medium text-[#B45309] dark:text-amber-300">
                No sales or expenses were recorded in this range — headers and current stock
                are still included.
              </p>
            )}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{errorMsg}</span>
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
          {!prepared ? (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={exporting}
                className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#334155] transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="min-h-[44px] rounded-lg bg-[#065F46] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {exporting ? 'Building Excel…' : 'Prepare Excel'}
              </button>
            </>
          ) : (
            <>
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
            </>
          )}
        </div>
      </form>
    </div>
  );
}
