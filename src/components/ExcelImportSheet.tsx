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
import { Stamp } from './PaperMarks';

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--scrim)] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLocked) onClose();
      }}
    >
      <div className="sheet-enter paper-sheet-raised flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden border-b-0 sm:border-b-[1.5px]">
        <div className="shrink-0 border-b-[1.5px] border-dotted border-[var(--ink)] px-3.5 pt-3 pb-2.5 sm:px-5 sm:pt-4">
          <div className="mx-auto mb-3 h-1 w-10 bg-[var(--ink)] sm:hidden" />
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-[var(--ink)] sm:h-5 sm:w-5" />
              <div className="min-w-0">
                <h2
                  id="excel-import-title"
                  className="break-words font-mono text-xs font-bold uppercase tracking-[0.05em] text-[var(--ink)] sm:text-sm"
                >
                  Import Products (Excel)
                </h2>
                <p className="font-mono text-[10px] text-[var(--ink-muted)] sm:text-[11px]">
                  Offline · .xlsx files only
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isLocked}
              aria-label="Close import dialog"
              className="paper-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3.5 py-3.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:px-5">
          {step === 'upload' && (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-[var(--ink-soft)] sm:text-sm">
                Add many items at once instead of typing each one. Start with our sample
                template, or upload a Products sheet exported from this app.
              </p>

              <div className="paper-sheet bg-[var(--paper-alt)] p-4">
                <p className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
                  01. Need a starting sheet?
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Columns: <strong className="text-[var(--ink)]">Product</strong>, Category,
                  Cost (₦), <strong className="text-[var(--ink)]">Price (₦)</strong>, Stock,
                  Low-Stock Level.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    disabled={templateBusy}
                    className="paper-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[2px] px-4 text-xs uppercase disabled:opacity-50 whitespace-nowrap"
                  >
                    {templateBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    Download template (.xlsx)
                  </button>
                  {shareTemplateSupported && (
                    <button
                      type="button"
                      onClick={handleShareTemplate}
                      className="paper-btn inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Share
                    </button>
                  )}
                </div>
              </div>

              <div>
                <p className="mb-2 font-mono text-xs font-bold uppercase text-[var(--ink)]">
                  02. Choose your filled Excel file
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex min-h-[116px] w-full flex-col items-center justify-center gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper)] px-4 py-6 text-center transition-colors hover:bg-[var(--paper-alt)]"
                >
                  <span className="flex h-10 w-10 items-center justify-center border-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] text-[var(--ink)]">
                    <Upload className="h-4 w-4" />
                  </span>
                  <span className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
                    Tap to choose .xlsx file
                  </span>
                  <span className="text-xs text-[var(--ink-muted)]">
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
                  className="flex items-start gap-2.5 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] p-3.5 text-xs font-semibold text-[var(--ink)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="break-words">{parseError}</span>
                </div>
              )}
            </div>
          )}

          {(step === 'parsing' || step === 'importing') && (
            <div className="flex items-center gap-3 border border-dashed border-[var(--ink)] bg-[var(--paper-alt)] p-5 font-mono text-xs text-[var(--ink)]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
              <span>
                {step === 'parsing'
                  ? `Reading ${filename || 'Excel file'}…`
                  : `Saving ${importableCount} product(s) to your shop…`}
              </span>
            </div>
          )}

          {step === 'preview' && parsed && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-mono text-xs font-bold text-[var(--ink)]">
                    {filename}
                  </p>
                  <p className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Sheet: {parsed.sheetName}
                    {parsed.ignoredRowsCount > 0
                      ? ` · Ignored ${parsed.ignoredRowsCount} summary row(s)`
                      : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={resetToUpload}
                  className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase"
                >
                  <RefreshCw className="h-3 w-3" />
                  Change file
                </button>
              </div>

              <div className="grid grid-cols-3 border-[1.5px] border-[var(--ink)] text-center">
                <div className="min-w-0 border-r border-[var(--ink)] bg-[var(--paper)] px-1.5 py-2">
                  <p className="stat-money font-bold text-[var(--ink)]">
                    {parsed.newCount}
                  </p>
                  <p className="font-mono text-[9px] uppercase text-[var(--ink-muted)] sm:text-[10px]">
                    New
                  </p>
                </div>
                <div className="min-w-0 border-r border-[var(--ink)] bg-[var(--paper-alt)] px-1.5 py-2">
                  <p className="stat-money font-bold text-[var(--ink)]">
                    {parsed.existingCount}
                  </p>
                  <p className="font-mono text-[9px] uppercase text-[var(--ink-muted)] sm:text-[10px]">
                    Existing
                  </p>
                </div>
                <div className="hatch-bg min-w-0 px-1.5 py-2">
                  <p className="stat-money font-bold text-[var(--ink)]">
                    {parsed.errorCount + parsed.duplicateInFileCount}
                  </p>
                  <p className="font-mono text-[9px] uppercase text-[var(--ink-muted)] sm:text-[10px]">
                    Err/Dup
                  </p>
                </div>
              </div>

              {parsed.existingCount > 0 && (
                <div className="space-y-2 border-[1.5px] border-dotted border-[var(--ink)] bg-[var(--paper-alt)] p-3.5">
                  <p className="font-mono text-[11px] font-bold uppercase text-[var(--ink)]">
                    For the {parsed.existingCount} existing product(s):
                  </p>
                  <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setDuplicateMode('skip')}
                      className={`min-h-[44px] border-[1.5px] border-[var(--ink)] px-3 py-2 text-left text-xs ${
                        duplicateMode === 'skip'
                          ? 'bg-[var(--ink)] text-[var(--paper)]'
                          : 'bg-[var(--paper)] text-[var(--ink)]'
                      }`}
                    >
                      <span className="block font-mono font-bold uppercase">
                        Skip existing
                      </span>
                      <span className="text-[11px] opacity-80">
                        Keep current stock &amp; price
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateMode('update')}
                      className={`min-h-[44px] border-[1.5px] border-[var(--ink)] px-3 py-2 text-left text-xs ${
                        duplicateMode === 'update'
                          ? 'bg-[var(--ink)] text-[var(--paper)]'
                          : 'bg-[var(--paper)] text-[var(--ink)]'
                      }`}
                    >
                      <span className="block font-mono font-bold uppercase">
                        Update &amp; add stock
                      </span>
                      <span className="text-[11px] opacity-80">
                        Weighted-average cost
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="no-scrollbar flex items-center overflow-x-auto border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
                {(
                  [
                    ['all', `All (${parsed.rows.length})`],
                    ['ready', `Import (${importableCount})`],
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
                    className={`min-h-[40px] flex-1 border-r border-[var(--ink)] px-2.5 font-mono text-[11px] uppercase whitespace-nowrap last:border-r-0 ${
                      previewFilter === key
                        ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                        : 'text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <ul className="paper-sheet max-h-60 divide-y divide-dotted divide-[var(--ink)] overflow-y-auto overscroll-contain">
                {filteredRows.length === 0 ? (
                  <li className="px-4 py-6 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
                    No rows in this filter.
                  </li>
                ) : (
                  filteredRows.slice(0, 150).map((row) => {
                    const stampVariant =
                      row.status === 'new'
                        ? 'outline'
                        : row.status === 'existing'
                        ? 'dashed'
                        : 'solid';
                    const stampLabel =
                      row.status === 'new'
                        ? 'NEW'
                        : row.status === 'existing'
                        ? duplicateMode === 'update'
                          ? 'UPDATE'
                          : 'SKIP'
                        : row.status === 'duplicate_in_file'
                        ? 'DUP'
                        : 'ERROR';
                    return (
                      <li key={row.rowNumber} className="space-y-1 px-3.5 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="min-w-0 break-words text-xs font-semibold text-[var(--ink)]">
                            <span className="mr-1.5 font-mono text-[11px] font-normal text-[var(--ink-muted)]">
                              #{row.rowNumber}
                            </span>
                            {row.name}
                          </p>
                          <Stamp variant={stampVariant}>{stampLabel}</Stamp>
                        </div>
                        {row.status === 'error' ? (
                          <p className="font-mono text-[11px] text-[var(--ink)]">
                            {row.error}
                          </p>
                        ) : row.status === 'duplicate_in_file' ? (
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            Repeated name in this file — only the first row is used.
                          </p>
                        ) : (
                          <p className="money text-[11px] text-[var(--ink-muted)]">
                            {row.category} · Cost {formatNairaExact(row.costKobo)} →{' '}
                            {formatNairaExact(row.priceKobo)} · Qty {row.stock}
                            {row.status === 'existing' &&
                            duplicateMode === 'update' &&
                            row.existingStock !== undefined
                              ? ` (adds to ${row.existingStock})`
                              : ''}
                          </p>
                        )}
                      </li>
                    );
                  })
                )}
                {filteredRows.length > 150 && (
                  <li className="px-4 py-2.5 text-center font-mono text-[11px] text-[var(--ink-muted)]">
                    Showing first 150 of {filteredRows.length} rows — all valid rows import.
                  </li>
                )}
              </ul>
            </div>
          )}

          {step === 'done' && result && (
            <div className="space-y-4">
              <div className="space-y-2 border-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-[var(--ink)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    Import complete
                  </span>
                  <Stamp variant="outline" tilt="right">
                    DONE
                  </Stamp>
                </div>
                <p className="text-xs leading-relaxed text-[var(--ink-soft)] tabular-nums">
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
                  className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase"
                >
                  Import another
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="ink-btn min-h-[44px] rounded-[2px] px-5 text-xs uppercase"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>

        {step === 'preview' && parsed && (
          <div className="shrink-0 border-t-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:px-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importableCount === 0}
                className="ink-btn min-h-[44px] rounded-[2px] px-5 text-xs uppercase disabled:opacity-45"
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
