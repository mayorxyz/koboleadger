import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Download,
  Share2,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  importProductsBatch,
  parseProductsExcelFile,
  prepareProductImportTemplateFile,
  type ImportBatchResult,
  type ImportDuplicateMode,
  type ParsedImportResult,
} from '../services/excelImport';
import {
  canShareExcelFile,
  shareExcelFile,
  triggerExcelDownload,
  type PreparedExcelFile,
} from '../services/excelExport';
import { formatNairaExact } from '../services/money';
import { useToast } from './Toast';

interface ExcelImportSheetProps {
  open: boolean;
  onClose: () => void;
}

type Step = 'upload' | 'parsing' | 'preview' | 'importing' | 'done';
type PreviewFilter = 'all' | 'ready' | 'issues';

export function ExcelImportSheet({ open, onClose }: ExcelImportSheetProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importingRef = useRef(false);

  const [step, setStep] = useState<Step>('upload');
  const [filename, setFilename] = useState('');
  const [parsed, setParsed] = useState<ParsedImportResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [duplicateMode, setDuplicateMode] = useState<ImportDuplicateMode>('skip');
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [result, setResult] = useState<ImportBatchResult | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateReady, setTemplateReady] = useState<PreparedExcelFile | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('upload');
    setFilename('');
    setParsed(null);
    setParseError(null);
    setDuplicateMode('skip');
    setPreviewFilter('all');
    setResult(null);
    setTemplateReady(null);
    importingRef.current = false;
  }, [open]);

  const importableCount = useMemo(() => {
    if (!parsed) return 0;
    return parsed.newCount + (duplicateMode === 'update' ? parsed.existingCount : 0);
  }, [parsed, duplicateMode]);

  const filteredRows = useMemo(() => {
    if (!parsed) return [];
    if (previewFilter === 'ready') {
      return parsed.rows.filter(
        (r) => r.status === 'new' || (r.status === 'existing' && duplicateMode === 'update')
      );
    }
    if (previewFilter === 'issues') {
      return parsed.rows.filter(
        (r) => r.status === 'error' || r.status === 'duplicate_in_file' || r.status === 'existing'
      );
    }
    return parsed.rows;
  }, [parsed, previewFilter, duplicateMode]);

  if (!open) return null;

  const isLocked = step === 'parsing' || step === 'importing';
  const shareTemplateSupported = templateReady ? canShareExcelFile(templateReady) : false;

  async function handleDownloadTemplate() {
    setTemplateBusy(true);
    try {
      const file = templateReady ?? (await prepareProductImportTemplateFile());
      setTemplateReady(file);
      triggerExcelDownload(file);
      showToast('Template downloaded.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not create template.',
        'error'
      );
    } finally {
      setTemplateBusy(false);
    }
  }

  async function handleShareTemplate() {
    if (!templateReady) return;
    try {
      const outcome = await shareExcelFile(templateReady);
      if (outcome === 'shared') showToast('Template shared.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not share template.', 'error');
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParseError(null);
    setFilename(file.name);
    setStep('parsing');
    try {
      const data = await parseProductsExcelFile(file);
      if (data.rows.length === 0) {
        setParseError(
          'No product rows were found below the headers. Fill in at least one product and try again.'
        );
        setStep('upload');
        return;
      }
      setParsed(data);
      setStep('preview');
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : 'Could not read that Excel file.'
      );
      setStep('upload');
    }
  }

  async function handleConfirmImport() {
    if (!parsed || importableCount === 0 || importingRef.current) return;
    importingRef.current = true;
    setStep('importing');
    try {
      const outcome = await importProductsBatch(parsed.rows, duplicateMode);
      setResult(outcome);
      setStep('done');
      const parts: string[] = [];
      if (outcome.addedCount > 0) parts.push(`${outcome.addedCount} added`);
      if (outcome.updatedCount > 0) parts.push(`${outcome.updatedCount} updated`);
      showToast(parts.length > 0 ? `Imported: ${parts.join(', ')}.` : 'Nothing imported.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Import failed. No changes were saved.',
        'error'
      );
      setStep('preview');
    } finally {
      importingRef.current = false;
    }
  }

  function resetToUpload() {
    setStep('upload');
    setFilename('');
    setParsed(null);
    setParseError(null);
    setPreviewFilter('all');
    setResult(null);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLocked) onClose();
      }}
    >
      <div className="sheet-enter flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-[#E2E8F0] bg-white shadow-xl sm:rounded-xl dark:border-[#334155] dark:bg-[#0F172A]">
        {/* Header */}
        <div className="shrink-0 px-5 pt-3 pb-3 sm:px-6 sm:pt-5 border-b border-[#F1F5F9] dark:border-slate-800">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 sm:hidden dark:bg-slate-600" />
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <FileSpreadsheet className="h-5 w-5 shrink-0 text-[#065F46] dark:text-emerald-400" />
              <div className="min-w-0">
                <h2
                  id="excel-import-title"
                  className="truncate text-base font-semibold text-[#0F172A] sm:text-lg dark:text-slate-100"
                >
                  Import products from Excel
                </h2>
                <p className="text-xs text-[#64748B] dark:text-slate-400">
                  Works offline · .xlsx files only
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isLocked}
              aria-label="Close import dialog"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#64748B] transition-colors hover:bg-slate-100 hover:text-[#0F172A] disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] sm:px-6">
          {step === 'upload' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[#475569] sm:text-sm dark:text-slate-300">
                Add many items at once instead of typing each one. Start with our sample
                template, or upload a Products Excel sheet you exported from this app.
              </p>

              {/* Step 1: Template */}
              <div className="rounded-xl border border-[#E2E8F0] bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-800/40">
                <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                  1. Need a starting sheet?
                </p>
                <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
                  Columns: <span className="font-medium text-[#334155] dark:text-slate-200">Product</span>, Category, Cost (₦),{' '}
                  <span className="font-medium text-[#334155] dark:text-slate-200">Price (₦)</span>, Stock, Low-Stock Level.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    disabled={templateBusy}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap sm:text-sm dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {templateBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
                    )}
                    Download template (.xlsx)
                  </button>
                  {shareTemplateSupported && (
                    <button
                      type="button"
                      onClick={handleShareTemplate}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap sm:text-sm dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100"
                    >
                      <Share2 className="h-4 w-4" />
                      Share
                    </button>
                  )}
                </div>
              </div>

              {/* Step 2: File picker */}
              <div>
                <p className="mb-2 text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                  2. Choose your filled Excel file
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[116px] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#CBD5E1] bg-white px-4 py-6 text-center transition-colors hover:border-[#065F46] hover:bg-[#ECFDF5]/40 dark:border-slate-700 dark:bg-[#0F172A] dark:hover:border-emerald-500 dark:hover:bg-emerald-950/20"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/70 dark:text-emerald-400">
                    <Upload className="h-5 w-5" />
                  </span>
                  <span className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                    Tap to choose .xlsx file
                  </span>
                  <span className="text-xs text-[#64748B] dark:text-slate-400">
                    You will review every row before anything is saved
                  </span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </div>

              {parseError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="break-words">{parseError}</span>
                </div>
              )}
            </div>
          )}

          {(step === 'parsing' || step === 'importing') && (
            <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-5 text-sm text-[#334155] dark:bg-slate-800/70 dark:text-slate-200">
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#065F46] dark:text-emerald-400" />
              <span>
                {step === 'parsing'
                  ? `Reading ${filename || 'Excel file'}…`
                  : `Saving ${importableCount} product(s) to your shop…`}
              </span>
            </div>
          )}

          {step === 'preview' && parsed && (
            <div className="space-y-4">
              {/* File info */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-medium text-[#0F172A] dark:text-slate-100">
                    {filename}
                  </p>
                  <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                    Sheet: {parsed.sheetName}
                    {parsed.ignoredRowsCount > 0
                      ? ` · Ignored ${parsed.ignoredRowsCount} summary row(s)`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetToUpload}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] px-3 text-xs font-medium text-[#475569] hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Change file
                </button>
              </div>

              {/* Counts strip */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-emerald-200 bg-[#ECFDF5] px-2 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
                  <p className="font-mono text-base font-bold tabular-nums text-[#065F46] dark:text-emerald-300">
                    {parsed.newCount}
                  </p>
                  <p className="text-[11px] font-medium text-[#047857] dark:text-emerald-400">
                    New
                  </p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2.5 dark:border-amber-900/60 dark:bg-amber-950/40">
                  <p className="font-mono text-base font-bold tabular-nums text-[#B45309] dark:text-amber-300">
                    {parsed.existingCount}
                  </p>
                  <p className="text-[11px] font-medium text-[#92400E] dark:text-amber-400">
                    Already in shop
                  </p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 px-2 py-2.5 dark:border-red-900/60 dark:bg-red-950/40">
                  <p className="font-mono text-base font-bold tabular-nums text-[#B91C1C] dark:text-red-300">
                    {parsed.errorCount + parsed.duplicateInFileCount}
                  </p>
                  <p className="text-[11px] font-medium text-[#991B1B] dark:text-red-400">
                    Skipped / Error
                  </p>
                </div>
              </div>

              {/* Existing products policy */}
              {parsed.existingCount > 0 && (
                <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                    For the {parsed.existingCount} product(s) already in your shop:
                  </p>
                  <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setDuplicateMode('skip')}
                      className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        duplicateMode === 'skip'
                          ? 'border-[#065F46] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-[#E2E8F0] bg-white text-[#475569] dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300'
                      }`}
                    >
                      <span className="block font-semibold">Skip existing</span>
                      <span className="text-[11px] opacity-80">Keep current stock & price</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateMode('update')}
                      className={`min-h-[44px] rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        duplicateMode === 'update'
                          ? 'border-[#065F46] bg-[#ECFDF5] text-[#065F46] dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-200'
                          : 'border-[#E2E8F0] bg-white text-[#475569] dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300'
                      }`}
                    >
                      <span className="block font-semibold">Update & add stock</span>
                      <span className="text-[11px] opacity-80">Weighted-average cost</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Preview filter */}
              <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {(
                  [
                    ['all', `All (${parsed.rows.length})`],
                    ['ready', `Will import (${importableCount})`],
                    [
                      'issues',
                      `Issues (${
                        parsed.existingCount + parsed.duplicateInFileCount + parsed.errorCount
                      })`,
                    ],
                  ] as Array<[PreviewFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreviewFilter(key)}
                    className={`min-h-[38px] flex-1 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors ${
                      previewFilter === key
                        ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                        : 'text-[#475569] dark:text-slate-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Row list (stacked cards for mobile) */}
              <ul className="max-h-60 divide-y divide-[#F1F5F9] overflow-y-auto overscroll-contain rounded-xl border border-[#E2E8F0] bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0F172A]">
                {filteredRows.length === 0 ? (
                  <li className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-slate-400">
                    No rows in this filter.
                  </li>
                ) : (
                  filteredRows.slice(0, 150).map((row) => {
                    const badge =
                      row.status === 'new'
                        ? {
                            label: 'New',
                            cls: 'bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300',
                          }
                        : row.status === 'existing'
                        ? {
                            label: duplicateMode === 'update' ? 'Update' : 'Skip',
                            cls: 'bg-amber-50 text-[#B45309] dark:bg-amber-950/50 dark:text-amber-300',
                          }
                        : row.status === 'duplicate_in_file'
                        ? {
                            label: 'Duplicate',
                            cls: 'bg-slate-100 text-[#475569] dark:bg-slate-800 dark:text-slate-300',
                          }
                        : {
                            label: 'Error',
                            cls: 'bg-red-50 text-[#B91C1C] dark:bg-red-950/50 dark:text-red-300',
                          };
                    return (
                      <li key={row.rowNumber} className="space-y-1 px-3.5 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 break-words text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                            <span className="mr-1.5 font-mono text-[11px] font-normal text-[#94A3B8]">
                              #{row.rowNumber}
                            </span>
                            {row.name}
                          </p>
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        {row.status === 'error' ? (
                          <p className="text-[11px] text-[#B91C1C] dark:text-red-300">
                            {row.error}
                          </p>
                        ) : row.status === 'duplicate_in_file' ? (
                          <p className="text-[11px] text-[#64748B] dark:text-slate-400">
                            Repeated name in this file — only the first row is used.
                          </p>
                        ) : (
                          <p className="font-mono text-[11px] tabular-nums text-[#64748B] dark:text-slate-400">
                            {row.category} · Cost {formatNairaExact(row.costKobo)} → Price{' '}
                            {formatNairaExact(row.priceKobo)} · Qty {row.stock}
                            {row.status === 'existing' && duplicateMode === 'update' && row.existingStock !== undefined
                              ? ` (adds to ${row.existingStock})`
                              : ''}
                          </p>
                        )}
                      </li>
                    );
                  })
                )}
                {filteredRows.length > 150 && (
                  <li className="px-4 py-2.5 text-center text-[11px] text-[#64748B] dark:text-slate-400">
                    Showing first 150 of {filteredRows.length} rows — all valid rows will be imported.
                  </li>
                )}
              </ul>
            </div>
          )}

          {step === 'done' && result && (
            <div className="space-y-4">
              <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-[#ECFDF5] p-4 dark:border-emerald-900/60 dark:bg-emerald-950/40">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#065F46] dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>Import complete</span>
                </div>
                <p className="text-xs leading-relaxed text-[#334155] tabular-nums dark:text-slate-200">
                  Added <strong>{result.addedCount}</strong> new product(s)
                  {result.updatedCount > 0 ? (
                    <>
                      , updated <strong>{result.updatedCount}</strong> existing
                    </>
                  ) : null}
                  {result.skippedCount > 0 ? (
                    <>
                      , skipped <strong>{result.skippedCount}</strong>
                    </>
                  ) : null}
                  .
                </p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={resetToUpload}
                  className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  Import another file
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] rounded-lg bg-[#065F46] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#047857] dark:bg-emerald-600"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer for Preview Step */}
        {step === 'preview' && parsed && (
          <div className="shrink-0 border-t border-[#E2E8F0] bg-white px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-6 dark:border-slate-800 dark:bg-[#0F172A]">
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#334155] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importableCount === 0}
                className="min-h-[44px] rounded-lg bg-[#065F46] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {importableCount === 0
                  ? 'Nothing to import'
                  : `Import ${importableCount} product${importableCount === 1 ? '' : 's'}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
