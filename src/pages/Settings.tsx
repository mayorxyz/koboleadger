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
    <div className="mx-auto min-w-0 max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
          Settings
        </h1>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Database schema v{DB_VERSION} · Stored locally in IndexedDB
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Appearance
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              Switch between light and dark themes for comfortable viewing day or night.
            </p>
          </div>
          <div
            role="group"
            aria-label="Theme selection"
            className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]"
          >
            <button
              type="button"
              onClick={() => setTheme('light')}
              aria-pressed={theme === 'light'}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
                theme === 'light'
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Sun className="h-4 w-4" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              aria-pressed={theme === 'dark'}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-md px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap sm:text-sm ${
                theme === 'dark'
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
              }`}
            >
              <Moon className="h-4 w-4" />
              Dark
            </button>
          </div>
        </div>
      </section>

      {/* Shop Identity */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          Shop name
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
          Shown in navigation and printed receipts.
        </p>
        <form onSubmit={handleSaveName} className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="Your shop name"
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:placeholder:text-[#64748B] dark:focus:border-[#34D399]"
          />
          <button
            type="submit"
            disabled={savingName}
            className="min-h-[44px] shrink-0 rounded-lg bg-[#065F46] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#047857] disabled:opacity-60 whitespace-nowrap dark:bg-[#059669] dark:hover:bg-[#10B981]"
          >
            {savingName ? 'Saving…' : 'Save'}
          </button>
        </form>
      </section>

      {/* Backup & Restore */}
      <section className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Backup and restore
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            Clearing browser data removes local records. Export a JSON backup regularly
            and save it to Google Drive, WhatsApp, or your laptop.
          </p>
          {meta?.lastBackupAt && (
            <p className="mt-2 text-xs font-medium text-[#047857] dark:text-[#34D399]">
              Last backup: {formatDateTime(new Date(meta.lastBackupAt).getTime())}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExport}
            disabled={busy}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#065F46] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#047857] disabled:opacity-60 whitespace-nowrap dark:bg-[#059669] dark:hover:bg-[#10B981]"
          >
            <Download className="h-4 w-4" />
            Export JSON backup
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <Upload className="h-4 w-4" />
            Restore from file
          </button>

          <button
            type="button"
            onClick={() => setExcelOpen(true)}
            disabled={busy}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
            Date-range Excel
          </button>

          <button
            type="button"
            onClick={() => setExportAllOpen(true)}
            disabled={busy}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-[#065F46]/40 bg-[#ECFDF5] px-4 py-2.5 text-sm font-medium text-[#065F46] transition-colors duration-150 hover:bg-emerald-100 disabled:opacity-60 whitespace-nowrap dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
          >
            <FileSpreadsheet className="h-4 w-4" />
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
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/40 dark:text-[#FCA5A5]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="break-words">{importError}</span>
          </div>
        )}
      </section>

      {/* Offline Install */}
      <section className="space-y-3 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
          Install for offline use
        </h2>
        <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
          Install KoboLedger to your home screen or desktop so it opens fast and sells
          even without an internet connection.
        </p>
        <PWAInstallButton variant="settings" />
      </section>

      {/* Quick Help Guide */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Quick help guide
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            Short step-by-step guide on how to sell, restock, and back up your records.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
        >
          <HelpCircle className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
          Open guide
        </button>
      </section>

      {/* Storage Persistence */}
      <section className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <div className="flex items-start gap-3">
          <HardDrive className="mt-0.5 h-5 w-5 shrink-0 text-[#475569] dark:text-[#94A3B8]" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Device storage status
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              {storageInfo === null
                ? 'Checking…'
                : storageInfo.persisted
                ? 'Persistent storage granted — the browser will not clear data automatically.'
                : 'Best-effort storage — the browser may clear data if the device runs very low on space.'}
            </p>
            {storageInfo?.usageBytes !== undefined && (
              <p className="mt-1.5 break-words font-mono text-xs text-[#475569] tabular-nums dark:text-[#CBD5E1]">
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
            className="min-h-[44px] rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            Request persistent storage
          </button>
        )}
      </section>

      {/* Demo Data & Danger Zone */}
      <section className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
            Data management
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            Load sample shop records when empty, or erase all local records to start fresh.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={busy || (meta?.productsCount ?? 0) > 0}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <Sparkles className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
            Load demo data
          </button>

          <button
            type="button"
            onClick={() => setEraseOpen(true)}
            disabled={busy}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-medium text-[#B91C1C] transition-colors hover:bg-red-50 disabled:opacity-60 whitespace-nowrap dark:border-red-900/60 dark:bg-[#111827] dark:text-[#F87171] dark:hover:bg-red-950/40"
          >
            <Trash2 className="h-4 w-4" />
            Erase all data
          </button>
        </div>
        {(meta?.productsCount ?? 0) > 0 && (
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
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
          <div className="space-y-1 rounded-lg bg-slate-50 p-3.5 text-xs text-[#475569] dark:bg-[#1E293B]/60 dark:text-[#CBD5E1]">
            <p className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              Backup from {formatDateTime(new Date(pendingRestore.summary.exportedAt).getTime())}
            </p>
            <p className="break-words font-mono tabular-nums">
              {pendingRestore.summary.productsCount} products ·{' '}
              {pendingRestore.summary.salesCount} sales ·{' '}
              {pendingRestore.summary.stockMovementsCount} movements ·{' '}
              {pendingRestore.summary.dailyClosingsCount} closings ·{' '}
              {pendingRestore.summary.expensesCount} expenses
            </p>
          </div>
        )}
      </ConfirmDialog>

      {/* Erase Confirmation Dialog */}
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
