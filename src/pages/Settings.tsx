import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Download,
  Upload,
  HardDrive,
  Trash2,
  Sparkles,
  AlertCircle,
  FileSpreadsheet,
  Sun,
  Moon,
  HelpCircle,
} from 'lucide-react';
import {
  db,
  DB_VERSION,
  getStorageStatus,
  requestPersistentStorage,
  SETTING_KEYS,
  setSetting,
} from '../db/schema';
import {
  eraseAllData,
  exportBackup,
  importBackup,
  validateBackup,
  type BackupPayload,
  type BackupSummary,
} from '../services/backup';
import { loadDemoData } from '../services/demo';
import { formatDateTime } from '../services/dates';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ExcelExportModal } from '../components/ExcelExportModal';
import { ExcelExportSheet } from '../components/ExcelExportSheet';
import { HelpGuideSheet } from '../components/HelpGuideSheet';
import { prepareEverythingExcelFile } from '../services/excelExport';
import { useToast } from '../components/Toast';
import { useTheme } from '../hooks/useTheme';
import { Stamp } from '../components/PaperMarks';

export function Settings() {
  const { showToast } = useToast();
  const { theme, setTheme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [shopName, setShopName] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    supported: boolean;
    persisted: boolean;
    usageBytes?: number;
    quotaBytes?: number;
  } | null>(null);
  const [pendingRestore, setPendingRestore] = useState<{
    payload: BackupPayload;
    summary: BackupSummary;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [excelOpen, setExcelOpen] = useState(false);
  const [exportAllOpen, setExportAllOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const meta = useLiveQuery(async () => {
    const [nameRec, backupRec, productsCount, salesCount] = await Promise.all([
      db.settings.get(SETTING_KEYS.SHOP_NAME),
      db.settings.get(SETTING_KEYS.LAST_BACKUP_AT),
      db.products.count(),
      db.sales.count(),
    ]);
    return {
      shopName: nameRec?.value ?? '',
      lastBackupAt: backupRec?.value ?? '',
      productsCount,
      salesCount,
    };
  }, []);

  useEffect(() => {
    if (meta?.shopName !== undefined && shopName === '') {
      setShopName(meta.shopName);
    }
  }, [meta?.shopName]);

  useEffect(() => {
    getStorageStatus().then(setStorageInfo);
  }, []);

  async function handleSaveName(e: FormEvent) {
    e.preventDefault();
    const trimmed = shopName.trim();
    if (!trimmed) {
      showToast('Enter a shop name.', 'error');
      return;
    }
    setSavingName(true);
    try {
      await setSetting(SETTING_KEYS.SHOP_NAME, trimmed);
      showToast('Shop name saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save name.', 'error');
    } finally {
      setSavingName(false);
    }
  }

  async function handleRequestPersist() {
    const result = await requestPersistentStorage();
    const fresh = await getStorageStatus();
    setStorageInfo(fresh);
    if (result.persisted) {
      showToast('Persistent storage granted.');
    } else if (!result.supported) {
      showToast('This browser does not support persistent storage requests.', 'error');
    } else {
      showToast('Browser kept storage temporary. Keep regular JSON backups.', 'error');
    }
  }

  async function handleExport() {
    setBusy(true);
    try {
      const payload = await exportBackup();
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const a = document.createElement('a');
      a.href = url;
      a.download = `koboledger-backup-${dateStamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      showToast('Backup file downloaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelected(e: ChangeEvent<HTMLInputElement>) {
    setImportError(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = validateBackup(text);
      if (!result.ok) {
        setImportError(result.error);
        return;
      }
      setPendingRestore({ payload: result.payload, summary: result.summary });
    } catch {
      setImportError('Could not read the selected file.');
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return;
    setBusy(true);
    try {
      await importBackup(pendingRestore.payload);
      setPendingRestore(null);
      setImportError(null);
      const refreshed = await db.settings.get(SETTING_KEYS.SHOP_NAME);
      setShopName(refreshed?.value ?? '');
      showToast('Backup restored successfully.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Restore failed. Existing data is unchanged.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleLoadDemo() {
    setBusy(true);
    try {
      await loadDemoData();
      const refreshed = await db.settings.get(SETTING_KEYS.SHOP_NAME);
      setShopName(refreshed?.value ?? '');
      showToast('Demo data loaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load demo data.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleEraseAll() {
    setBusy(true);
    try {
      await eraseAllData();
      setEraseOpen(false);
      setShopName('');
      showToast('All data erased from this device.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not erase data.', 'error');
    } finally {
      setBusy(false);
    }
  }

  const formatBytes = (bytes?: number) => {
    if (!bytes) return 'Unknown';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="fade-lift mx-auto min-w-0 max-w-2xl space-y-4 sm:space-y-5">
      <div className="pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
        <h1 className="page-title text-[var(--ink)]">
          Settings
        </h1>
        <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--ink-muted)]">
          Schema v{DB_VERSION} · Local IndexedDB storage
        </p>
      </div>

      {/* Appearance */}
      <section className="paper-sheet p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="section-title text-[var(--ink)]">
              Paper Theme
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Switch between white receipt paper and inverted black ink mode.
            </p>
          </div>
          <div
            role="group"
            aria-label="Theme selection"
            className="flex shrink-0 items-center border-[1.5px] border-[var(--ink)] bg-[var(--paper)]"
          >
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              className={`inline-flex min-h-[38px] items-center gap-1.5 border-r border-[var(--ink)] px-3 font-mono text-[11px] uppercase whitespace-nowrap sm:px-3.5 sm:text-xs ${
                theme === 'light'
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`inline-flex min-h-[38px] items-center gap-1.5 px-3 font-mono text-[11px] uppercase whitespace-nowrap sm:px-3.5 sm:text-xs ${
                theme === 'dark'
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
              Dark
            </button>
          </div>
        </div>
      </section>

      {/* Shop Identity */}
      <section className="paper-sheet p-3.5 sm:p-5">
        <h2 className="section-title text-[var(--ink)]">
          Shop Name
        </h2>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          Printed on navigation, receipts, and Excel reports.
        </p>
        <form onSubmit={handleSaveName} className="mt-3.5 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="text"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="Your shop name"
            className="paper-input min-h-[42px] min-w-0 flex-1 px-3 text-base sm:text-sm"
          />
          <button
            type="submit"
            disabled={savingName}
            className="ink-btn min-h-[42px] shrink-0 rounded-[2px] px-4 text-[11px] uppercase disabled:opacity-50 whitespace-nowrap sm:text-xs"
          >
            {savingName ? 'Saving…' : 'Save'}
          </button>
        </form>
      </section>

      {/* Backup & Restore */}
      <section className="paper-sheet space-y-3.5 p-3.5 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="section-title text-[var(--ink)]">
              Backup &amp; Restore
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
              Clearing browser data removes local records. Save a JSON backup regularly
              to Google Drive, WhatsApp, or your laptop.
            </p>
          </div>
          {meta?.lastBackupAt && (
            <Stamp variant="outline">
              BACKED UP
            </Stamp>
          )}
        </div>
        {meta?.lastBackupAt && (
          <p className="font-mono text-[11px] text-[var(--ink-muted)]">
            Last backup: {formatDateTime(new Date(meta.lastBackupAt).getTime())}
          </p>
        )}

        <div className="dotted-rule pt-3.5 grid grid-cols-1 gap-2 min-[380px]:flex min-[380px]:flex-wrap">
          <button
            type="button"
            onClick={handleExport}
            disabled={busy}
            className="ink-btn inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase disabled:opacity-50 whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="paper-btn inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase disabled:opacity-50 whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Restore file
          </button>

          <button
            type="button"
            onClick={() => setExcelOpen(true)}
            disabled={busy}
            className="paper-btn inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase disabled:opacity-50 whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Date-range Excel
          </button>

          <button
            type="button"
            onClick={() => setExportAllOpen(true)}
            disabled={busy}
            className="paper-btn paper-sheet-sm inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase disabled:opacity-50 whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export everything
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileSelected}
            className="sr-only"
          />
        </div>

        {importError && (
          <div
            role="alert"
            className="flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{importError}</span>
          </div>
        )}
      </section>

      {/* Offline Install */}
      <section className="paper-sheet space-y-2.5 p-3.5 sm:p-5">
        <h2 className="section-title text-[var(--ink)]">
          Install For Offline Use
        </h2>
        <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
          Install KoboLedger to your home screen or desktop so it opens fast and sells
          without internet.
        </p>
        <PWAInstallButton variant="settings" />
      </section>

      {/* Quick Help Guide */}
      <section className="paper-sheet flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-5">
        <div className="min-w-0 flex-1">
          <h2 className="section-title text-[var(--ink)]">
            Quick Help Guide
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Short steps on how to sell, restock, and back up your records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap sm:px-3.5 sm:text-xs"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          Open guide
        </button>
      </section>

      {/* Storage Persistence */}
      <section className="paper-sheet space-y-3 p-3.5 sm:p-5">
        <div className="flex items-start gap-2.5">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink)]" />
          <div className="min-w-0">
            <h2 className="section-title text-[var(--ink)]">
              Device Storage
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-muted)]">
              {storageInfo === null
                ? 'Checking…'
                : storageInfo.persisted
                ? 'Persistent storage granted — browser will not clear data automatically.'
                : 'Best-effort storage — browser may clear data if device runs very low on space.'}
            </p>
            {storageInfo?.usageBytes !== undefined && (
              <p className="mt-1 break-words money text-[10.5px] text-[var(--ink)]">
                Using {formatBytes(storageInfo.usageBytes)}
                {meta
                  ? ` · ${meta.productsCount} products · ${meta.salesCount} sales`
                  : ''}
              </p>
            )}
          </div>
        </div>

        {storageInfo && !storageInfo.persisted && storageInfo.supported && (
          <button
            type="button"
            onClick={handleRequestPersist}
            className="paper-btn min-h-[40px] rounded-[2px] px-3.5 text-[11px] uppercase sm:text-xs"
          >
            Request persistent storage
          </button>
        )}
      </section>

      {/* Data Management */}
      <section className="paper-sheet space-y-3 p-3.5 sm:p-5 border-dashed">
        <div>
          <h2 className="section-title text-[var(--ink)]">
            Data Management
          </h2>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Load sample shop records when empty, or erase all local records to start fresh.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-2 min-[380px]:flex min-[380px]:flex-wrap">
          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={busy || (meta?.productsCount ?? 0) > 0}
            className="paper-btn inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase disabled:opacity-40 whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Load demo data
          </button>

          <button
            type="button"
            onClick={() => setEraseOpen(true)}
            disabled={busy}
            className="paper-btn inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-[2px] border-dashed px-3 text-[11px] uppercase disabled:opacity-50 whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Erase all data
          </button>
        </div>
        {(meta?.productsCount ?? 0) > 0 && (
          <p className="font-mono text-[10.5px] text-[var(--ink-muted)]">
            Erase existing data first if you want to load the demo dataset.
          </p>
        )}
      </section>

      {/* Restore Confirmation Dialog */}
      <ConfirmDialog
        open={pendingRestore !== null}
        title="Replace all data with backup?"
        description="Restoring runs in a single transaction. If anything fails, your current records remain untouched."
        confirmLabel="Restore backup"
        busy={busy}
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestore(null)}
      >
        {pendingRestore && (
          <div className="space-y-1 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] p-3.5 text-xs text-[var(--ink)]">
            <p className="font-mono font-bold uppercase">
              Backup from {formatDateTime(new Date(pendingRestore.summary.exportedAt).getTime())}
            </p>
            <p className="break-words money text-[11px] text-[var(--ink-muted)]">
              {pendingRestore.summary.productsCount} products ·{' '}
              {pendingRestore.summary.salesCount} sales ·{' '}
              {pendingRestore.summary.stockMovementsCount} movements ·{' '}
              {pendingRestore.summary.dailyClosingsCount} closings ·{' '}
              {pendingRestore.summary.expensesCount} expenses
            </p>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={eraseOpen}
        title="Erase all shop data?"
        description="This deletes every product, sale, movement record, and setting on this device. Export a JSON backup first if you want to keep a copy."
        confirmLabel="Erase everything"
        destructive
        busy={busy}
        onConfirm={handleEraseAll}
        onCancel={() => setEraseOpen(false)}
      />

      <ExcelExportModal open={excelOpen} onClose={() => setExcelOpen(false)} />
      <ExcelExportSheet
        open={exportAllOpen}
        title="Export everything to Excel"
        description="Creates one offline Excel workbook with separate sheets for Summary (charts), Sales, Sale Items, Products, Stock History, Restock, Dead Stock, Best & Worst, Daily Closing, and Expenses. Voided sales are clearly marked and excluded from totals. No staff PINs are included."
        builder={(onProgress) => prepareEverythingExcelFile(undefined, onProgress)}
        onClose={() => setExportAllOpen(false)}
      />
      <HelpGuideSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
