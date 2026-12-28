import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Printer,
  Share2,
  Copy,
  AlertCircle,
  BarChart3,
  ClipboardList,
  PackageX,
  Wallet,
  FileSpreadsheet,
} from 'lucide-react';
import { db, SETTING_KEYS } from '../db/schema';
import { ExcelExportModal } from '../components/ExcelExportModal';
import { ExcelExportSheet } from '../components/ExcelExportSheet';
import {
  prepareDailyClosingsExcelFile,
  prepareDeadStockExcelFile,
  prepareRestockExcelFile,
  prepareSellersExcelFile,
  type ExportProgressCallback,
  type PreparedExcelFile,
} from '../services/excelExport';
import { getPhase1Reports } from '../services/reports';
import { getDailyCashPreview, listDailyClosings, saveDailyClosing } from '../services/closing';
import {
  formatNairaExact,
  koboToInputValue,
  parseNairaToKobo,
} from '../services/money';
import {
  formatDateHeading,
  formatDateTime,
  getLocalDateKey,
} from '../services/dates';
import { useToast } from '../components/Toast';

type ReportTab = 'sellers' | 'dead' | 'restock' | 'closing';

const TABS: Array<{ key: ReportTab; label: string }> = [
  { key: 'restock', label: 'Restock list' },
  { key: 'sellers', label: 'Best & worst' },
  { key: 'dead', label: 'Dead stock' },
  { key: 'closing', label: 'Daily closing' },
];

export function Reports() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();

  const initialTabParam = searchParams.get('tab') as ReportTab | null;
  const activeTab: ReportTab =
    initialTabParam && TABS.some((t) => t.key === initialTabParam)
      ? initialTabParam
      : 'restock';

  const setActiveTab = (tab: ReportTab) => {
    setSearchParams({ tab }, { replace: true });
  };

  // Sellers filters
  const [windowDays, setWindowDays] = useState<7 | 30 | 365>(30);
  const [rankBy, setRankBy] = useState<'units' | 'profit'>('units');
  const [excelOpen, setExcelOpen] = useState(false);
  const [sheetExport, setSheetExport] = useState<{
    title: string;
    description: string;
    builder: (onProgress: ExportProgressCallback) => Promise<PreparedExcelFile>;
  } | null>(null);

  // Daily closing form state
  const todayKey = getLocalDateKey();
  const [closingDate, setClosingDate] = useState(todayKey);
  const [openingInput, setOpeningInput] = useState('');
  const [countedInput, setCountedInput] = useState('');
  const [closingNote, setClosingNote] = useState('');
  const [closingError, setClosingError] = useState<string | null>(null);
  const [savingClosing, setSavingClosing] = useState(false);

  const data = useLiveQuery(async () => {
    const [reports, cashPreview, closingsHistory, shopRec] = await Promise.all([
      getPhase1Reports({ windowDays }),
      getDailyCashPreview(closingDate),
      listDailyClosings(14),
      db.settings.get(SETTING_KEYS.SHOP_NAME),
    ]);
    return {
      reports,
      cashPreview,
      closingsHistory,
      shopName: shopRec?.value?.trim() || 'KoboLedger',
    };
  }, [windowDays, closingDate]);

  // Pre-fill existing closing when switching dates
  useEffect(() => {
    const existing = data?.cashPreview.existingClosing;
    if (existing) {
      setOpeningInput(koboToInputValue(existing.openingFloatKobo));
      setCountedInput(koboToInputValue(existing.countedCashKobo));
      setClosingNote(existing.note);
    } else if (data?.cashPreview) {
      setOpeningInput('');
      setCountedInput('');
      setClosingNote('');
    }
    setClosingError(null);
  }, [closingDate, data?.cashPreview.existingClosing?.id, data?.cashPreview.existingClosing?.closedAt]);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 rounded-lg bg-slate-200/70 dark:bg-[#1E293B]" />
        <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]" />
      </div>
    );
  }

  const { reports, cashPreview, closingsHistory, shopName } = data;

  const buildRestockText = () => {
    const lines = [
      `${shopName} — Restock List (${todayKey})`,
      '',
      ...reports.restockItems.map(
        (item) =>
          `- ${item.name}: order ${item.suggestedQty} (have ${item.stock}, est. ${formatNairaExact(item.estimatedCostKobo)})`
      ),
      '',
      `Total estimated cost: ${formatNairaExact(reports.restockTotalCostKobo)}`,
    ];
    return lines.join('\n');
  };

  async function handleCopyRestock() {
    const text = buildRestockText();
    try {
      await navigator.clipboard.writeText(text);
      showToast('Restock list copied.');
    } catch {
      showToast('Could not copy automatically. Use Print or select text manually.', 'error');
    }
  }

  async function handleShareRestock() {
    const text = buildRestockText();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `${shopName} — Restock List`,
          text,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyRestock();
  }

  const openingKobo = openingInput.trim() === '' ? 0 : parseNairaToKobo(openingInput);
  const countedKobo = countedInput.trim() === '' ? null : parseNairaToKobo(countedInput);
  const expectedCashKobo =
    openingKobo !== null ? openingKobo + cashPreview.cashSalesKobo : null;
  const diffKobo =
    expectedCashKobo !== null && countedKobo !== null
      ? countedKobo - expectedCashKobo
      : null;

  async function handleSaveClosing(e: FormEvent) {
    e.preventDefault();
    setClosingError(null);
    if (openingKobo === null) {
      setClosingError('Enter a valid opening cash float (e.g. 5000).');
      return;
    }
    if (countedKobo === null) {
      setClosingError('Enter the cash amount counted in the drawer.');
      return;
    }
    setSavingClosing(true);
    try {
      await saveDailyClosing({
        dateKey: closingDate,
        openingFloatKobo: openingKobo,
        countedCashKobo: countedKobo,
        note: closingNote,
      });
      showToast(`Daily closing saved for ${closingDate}.`);
    } catch (err) {
      setClosingError(
        err instanceof Error ? err.message : 'Could not save daily closing.'
      );
    } finally {
      setSavingClosing(false);
    }
  }

  const bestList = rankBy === 'units' ? reports.bestByUnits : reports.bestByProfit;

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl dark:text-[#F1F5F9]">
            Reports
          </h1>
          <p className="mt-0.5 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            Voided sales are excluded. All amounts use exact whole kobo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExcelOpen(true)}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap sm:text-sm dark:bg-[#059669] dark:hover:bg-[#10B981]"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Date-range Excel
        </button>
      </div>

      {/* Tab Bar */}
      <div className="no-print no-scrollbar flex gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`min-h-[44px] flex-1 shrink-0 rounded-md px-3.5 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap sm:text-sm ${
              activeTab === tab.key
                ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* RESTOCK LIST */}
      {activeTab === 'restock' && (
        <section className="min-w-0 space-y-5">
          <div className="no-print flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Restock list
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                Items at or below their low-stock alert level, topped up to cover 14 days
                of sales or 2× the alert level.
              </p>
            </div>
            {reports.restockItems.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setSheetExport({
                      title: 'Export restock list',
                      description: `Exports ${reports.restockItems.length} item(s) to restock with estimated cost and an embedded bar chart.`,
                      builder: (onProgress) =>
                        prepareRestockExcelFile(
                          reports.restockItems,
                          reports.restockTotalCostKobo,
                          undefined,
                          onProgress
                        ),
                    })
                  }
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#065F46] dark:text-[#34D399]" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={handleCopyRestock}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={handleShareRestock}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#065F46] px-3.5 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap dark:bg-[#059669] dark:hover:bg-[#10B981]"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
              </div>
            )}
          </div>

          {reports.activeProductsCount === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-12 text-center dark:border-[#1E293B] dark:bg-[#111827]">
              <ClipboardList className="mx-auto h-7 w-7 text-[#94A3B8] dark:text-[#64748B]" />
              <p className="mt-2.5 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Not enough data yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                Add products with low-stock alert levels to generate a restock list.
              </p>
              <Link
                to="/products/new"
                className="mt-4 inline-flex min-h-[44px] items-center rounded-lg bg-[#065F46] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#047857] dark:bg-[#059669] dark:hover:bg-[#10B981]"
              >
                Add product
              </Link>
            </div>
          ) : reports.restockItems.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-10 text-center dark:border-[#1E293B] dark:bg-[#111827]">
              <p className="text-sm font-semibold text-[#047857] dark:text-[#34D399]">
                Nothing needs restocking right now
              </p>
              <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                All {reports.activeProductsCount} active products are above their
                low-stock alert levels.
              </p>
            </div>
          ) : (
            <div className="print-receipt overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]">
              <div className="border-b border-[#E2E8F0] px-5 py-4 dark:border-[#1E293B]">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                      {shopName} — Restock list
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                      {todayKey} · {reports.restockItems.length}{' '}
                      {reports.restockItems.length === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                      Estimated total
                    </p>
                    <p className="font-mono text-lg font-bold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                      {formatNairaExact(reports.restockTotalCostKobo)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="hidden grid-cols-[minmax(0,1.8fr)_5rem_5.5rem_minmax(7rem,1fr)_minmax(7.5rem,1fr)] items-center gap-4 border-b border-[#E2E8F0] bg-slate-50/70 px-5 py-3 text-xs font-medium text-[#64748B] lg:grid dark:border-[#1E293B] dark:bg-[#1E293B]/50 dark:text-[#94A3B8]">
                <div className="min-w-0">Item</div>
                <div className="text-right whitespace-nowrap">In stock</div>
                <div className="text-right whitespace-nowrap">Order qty</div>
                <div className="text-right whitespace-nowrap">Unit cost</div>
                <div className="text-right whitespace-nowrap">Est. cost</div>
              </div>

              <ul className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                {reports.restockItems.map((item) => (
                  <li
                    key={item.productId}
                    className="grid grid-cols-1 gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1.8fr)_5rem_5.5rem_minmax(7rem,1fr)_minmax(7.5rem,1fr)] lg:items-center lg:gap-4"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/products/${item.productId}`}
                        className="break-words text-sm font-semibold text-[#0F172A] transition-colors hover:text-[#065F46] dark:text-[#F1F5F9] dark:hover:text-[#34D399]"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-1 break-words text-xs leading-relaxed text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                        {item.category} · Alert at {item.lowStockLevel}
                        {item.avgDailySales > 0
                          ? ` · ${item.avgDailySales.toFixed(1)}/day`
                          : ''}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-4 lg:contents">
                      <div className="min-w-0 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          In stock
                        </span>
                        <span
                          className={`mt-0.5 block font-mono text-sm font-semibold tabular-nums whitespace-nowrap lg:mt-0 ${
                            item.stock === 0
                              ? 'text-[#B91C1C] dark:text-[#F87171]'
                              : 'text-[#B45309] dark:text-[#FBBF24]'
                          }`}
                        >
                          {item.stock}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          Order qty
                        </span>
                        <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-[#0F172A] whitespace-nowrap lg:mt-0 dark:text-[#F1F5F9]">
                          {item.suggestedQty}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          Unit cost
                        </span>
                        <span className="mt-0.5 block font-mono text-sm tabular-nums text-[#475569] whitespace-nowrap lg:mt-0 dark:text-[#CBD5E1]">
                          {formatNairaExact(item.unitCostKobo)}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          Est. cost
                        </span>
                        <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-[#0F172A] whitespace-nowrap lg:mt-0 dark:text-[#F1F5F9]">
                          {formatNairaExact(item.estimatedCostKobo)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* BEST & WORST SELLERS */}
      {activeTab === 'sellers' && (
        <section className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]">
              {(
                [
                  { days: 7, label: '7 days' },
                  { days: 30, label: '30 days' },
                  { days: 365, label: '12 months' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setWindowDays(opt.days)}
                  className={`min-h-[38px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    windowDays === opt.days
                      ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                      : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]">
                <button
                  type="button"
                  onClick={() => setRankBy('units')}
                  className={`min-h-[40px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    rankBy === 'units'
                      ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                      : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  By units
                </button>
                <button
                  type="button"
                  onClick={() => setRankBy('profit')}
                  className={`min-h-[40px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    rankBy === 'profit'
                      ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                      : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  By profit
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setSheetExport({
                    title: 'Export best & worst sellers',
                    description: `Exports sellers for the last ${windowDays} days ranked by ${rankBy === 'units' ? 'units sold' : 'net profit'}, with a chart on Summary.`,
                    builder: (onProgress) =>
                      prepareSellersExcelFile(
                        reports,
                        windowDays,
                        rankBy,
                        undefined,
                        onProgress
                      ),
                  })
                }
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
                Export
              </button>
            </div>
          </div>

          {reports.completedSalesInWindow === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-12 text-center dark:border-[#1E293B] dark:bg-[#111827]">
              <BarChart3 className="mx-auto h-7 w-7 text-[#94A3B8] dark:text-[#64748B]" />
              <p className="mt-2.5 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Not enough sales data for this period
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                No completed sales were recorded in the last {windowDays} days. Try a
                wider date range or record a sale first.
              </p>
            </div>
          ) : (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Best Sellers */}
              <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Best sellers
                  </h2>
                  <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Ranked by {rankBy === 'units' ? 'units sold' : 'net profit'}
                  </span>
                </div>
                <ul className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                  {bestList.map((item, idx) => (
                    <li
                      key={item.productId}
                      className="flex items-start justify-between gap-3 py-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/products/${item.productId}`}
                          className="block break-words text-sm font-medium text-[#0F172A] transition-colors hover:text-[#065F46] dark:text-[#F1F5F9] dark:hover:text-[#34D399]"
                        >
                          {idx + 1}. {item.name}
                        </Link>
                        <p className="mt-0.5 break-words text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                          {item.qtySold} sold · Revenue {formatNairaExact(item.revenueKobo)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                          rankBy === 'profit'
                            ? item.profitKobo < 0
                              ? 'text-[#B91C1C] dark:text-[#F87171]'
                              : 'text-[#047857] dark:text-[#34D399]'
                            : 'text-[#0F172A] dark:text-[#F1F5F9]'
                        }`}
                      >
                        {rankBy === 'units'
                          ? `${item.qtySold} units`
                          : formatNairaExact(item.profitKobo)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Worst Sellers */}
              <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-[#1E293B] dark:bg-[#111827]">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                    Worst sellers
                  </h2>
                  <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Fewest units sold
                  </span>
                </div>
                {reports.activeProductsCount < 2 ? (
                  <p className="py-8 text-center text-sm text-[#64748B] dark:text-[#94A3B8]">
                    Add at least two active products to compare best and worst sellers.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                    {reports.worstSellers.map((item) => (
                      <li
                        key={item.productId}
                        className="flex items-start justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/products/${item.productId}`}
                            className="block break-words text-sm font-medium text-[#0F172A] transition-colors hover:text-[#065F46] dark:text-[#F1F5F9] dark:hover:text-[#34D399]"
                          >
                            {item.name}
                          </Link>
                          <p className="mt-0.5 break-words text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                            {item.category} · {item.stock} in stock
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                            item.qtySold === 0
                              ? 'text-[#B45309] dark:text-[#FBBF24]'
                              : 'text-[#475569] dark:text-[#CBD5E1]'
                          }`}
                        >
                          {item.qtySold} sold
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* DEAD STOCK */}
      {activeTab === 'dead' && (
        <section className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
              In-stock products added 30+ days ago with zero sales in the last 30 days.
            </p>
            <button
              type="button"
              onClick={() =>
                setSheetExport({
                  title: 'Export dead stock report',
                  description: `Exports ${reports.deadStock.length} dead stock item(s) with money tied up and a bar chart on Summary.`,
                  builder: (onProgress) =>
                    prepareDeadStockExcelFile(reports, undefined, onProgress),
                })
              }
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
              Export
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827]">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Dead stock items
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                {reports.deadStock.length}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827]">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                Money tied up
              </p>
              <p
                className={`mt-1.5 break-words font-mono text-xl font-semibold tabular-nums ${
                  reports.deadStockTotalValueKobo > 0
                    ? 'text-[#B45309] dark:text-[#FBBF24]'
                    : 'text-[#0F172A] dark:text-[#F1F5F9]'
                }`}
              >
                {formatNairaExact(reports.deadStockTotalValueKobo)}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-[#1E293B] dark:bg-[#111827]">
              <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                New items skipped
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                {reports.ignoredNewProductsCount}
              </p>
            </div>
          </div>

          {reports.eligibleForDeadStockCount === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-12 text-center dark:border-[#1E293B] dark:bg-[#111827]">
              <PackageX className="mx-auto h-7 w-7 text-[#94A3B8] dark:text-[#64748B]" />
              <p className="mt-2.5 text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Not enough history for dead stock yet
              </p>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                Dead stock tracks items added at least 30 days ago with zero sales in the
                last 30 days. Newly added products ({reports.ignoredNewProductsCount}) are
                ignored so they aren’t flagged too early.
              </p>
            </div>
          ) : reports.deadStock.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-6 py-10 text-center dark:border-[#1E293B] dark:bg-[#111827]">
              <p className="text-sm font-semibold text-[#047857] dark:text-[#34D399]">
                No dead stock found
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                All {reports.eligibleForDeadStockCount} eligible in-stock products have
                sold at least once in the last 30 days.
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]">
              <div className="hidden grid-cols-[minmax(0,2fr)_4.5rem_minmax(7rem,1fr)_minmax(8rem,1.15fr)] items-center gap-4 border-b border-[#E2E8F0] bg-slate-50/70 px-5 py-3 text-xs font-medium text-[#64748B] lg:grid dark:border-[#1E293B] dark:bg-[#1E293B]/50 dark:text-[#94A3B8]">
                <div className="min-w-0">Product</div>
                <div className="text-right whitespace-nowrap">Stock</div>
                <div className="text-right whitespace-nowrap">Unit cost</div>
                <div className="text-right whitespace-nowrap">Money tied up</div>
              </div>
              <ul className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                {reports.deadStock.map((item) => (
                  <li
                    key={item.productId}
                    className="grid grid-cols-1 gap-3 px-5 py-4 lg:grid-cols-[minmax(0,2fr)_4.5rem_minmax(7rem,1fr)_minmax(8rem,1.15fr)] lg:items-center lg:gap-4"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/products/${item.productId}`}
                        className="break-words text-sm font-semibold text-[#0F172A] transition-colors hover:text-[#065F46] dark:text-[#F1F5F9] dark:hover:text-[#34D399]"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-1 break-words text-xs leading-relaxed text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                        {item.category} ·{' '}
                        {item.daysSinceLastSale !== null
                          ? `Last sold ${item.daysSinceLastSale} days ago`
                          : `Never sold (added ${item.daysSinceAdded} days ago)`}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3 lg:contents">
                      <div className="min-w-0 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          Stock
                        </span>
                        <span className="mt-0.5 block font-mono text-sm tabular-nums text-[#0F172A] whitespace-nowrap lg:mt-0 dark:text-[#F1F5F9]">
                          {item.stock}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          Unit cost
                        </span>
                        <span className="mt-0.5 block font-mono text-sm tabular-nums text-[#475569] whitespace-nowrap lg:mt-0 dark:text-[#CBD5E1]">
                          {formatNairaExact(item.costKobo)}
                        </span>
                      </div>
                      <div className="col-span-2 min-w-0 sm:col-span-1 lg:text-right">
                        <span className="block text-[11px] font-medium text-[#64748B] lg:hidden dark:text-[#94A3B8]">
                          Money tied up
                        </span>
                        <span className="mt-0.5 block font-mono text-sm font-semibold tabular-nums text-[#B45309] whitespace-nowrap lg:mt-0 dark:text-[#FBBF24]">
                          {formatNairaExact(item.valueTiedUpKobo)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* DAILY CLOSING */}
      {activeTab === 'closing' && (
        <section className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveClosing}
            className="min-w-0 space-y-5 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 lg:col-span-6 dark:border-[#1E293B] dark:bg-[#111827]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
                <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                  Daily closing
                </h2>
              </div>
              <input
                type="date"
                value={closingDate}
                onChange={(e) => setClosingDate(e.target.value)}
                aria-label="Closing date"
                className="min-h-[40px] max-w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:focus:border-[#34D399]"
              />
            </div>

            {cashPreview.saleCount === 0 && (
              <p className="rounded-lg bg-slate-50 px-4 py-3 text-xs leading-relaxed text-[#64748B] dark:bg-[#1E293B]/60 dark:text-[#94A3B8]">
                No completed sales recorded on {formatDateHeading(closingDate)} (
                {closingDate}). Expected cash equals your opening float.
              </p>
            )}

            <div className="space-y-2 rounded-lg bg-slate-50 p-4 text-sm dark:bg-[#1E293B]/60">
              <div className="flex items-baseline justify-between gap-3 text-[#475569] dark:text-[#CBD5E1]">
                <span>Cash sales ({cashPreview.cashSaleCount})</span>
                <span className="shrink-0 font-mono tabular-nums">
                  {formatNairaExact(cashPreview.cashSalesKobo)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <span>Transfer (not in drawer)</span>
                <span className="shrink-0 font-mono tabular-nums">
                  {formatNairaExact(cashPreview.transferSalesKobo)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 text-xs text-[#64748B] dark:text-[#94A3B8]">
                <span>POS (not in drawer)</span>
                <span className="shrink-0 font-mono tabular-nums">
                  {formatNairaExact(cashPreview.posSalesKobo)}
                </span>
              </div>
              {cashPreview.voidedCount > 0 && (
                <p className="pt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
                  {cashPreview.voidedCount} voided{' '}
                  {cashPreview.voidedCount === 1 ? 'sale' : 'sales'} excluded.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor="closing-float"
                  className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]"
                >
                  Opening cash float (₦)
                </label>
                <input
                  id="closing-float"
                  type="text"
                  inputMode="decimal"
                  value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)}
                  placeholder="0"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:placeholder:text-[#64748B] dark:focus:border-[#34D399]"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="closing-counted"
                  className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]"
                >
                  Counted cash (₦)
                </label>
                <input
                  id="closing-counted"
                  type="text"
                  inputMode="decimal"
                  value={countedInput}
                  onChange={(e) => setCountedInput(e.target.value)}
                  placeholder="0.00"
                  required
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:placeholder:text-[#64748B] dark:focus:border-[#34D399]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-[#F1F5F9] pt-4 text-sm dark:border-[#1E293B]">
              <span className="text-[#475569] dark:text-[#CBD5E1]">
                Expected cash in drawer
              </span>
              <span className="font-mono text-base font-bold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                {expectedCashKobo !== null ? formatNairaExact(expectedCashKobo) : '—'}
              </span>
            </div>

            {diffKobo !== null && (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-4 py-3 text-sm dark:bg-[#1E293B]/60">
                <span className="font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  {diffKobo === 0 ? 'Balanced' : diffKobo < 0 ? 'Short' : 'Over'}
                </span>
                <span
                  className={`shrink-0 font-mono font-bold tabular-nums ${
                    diffKobo === 0
                      ? 'text-[#047857] dark:text-[#34D399]'
                      : diffKobo < 0
                      ? 'text-[#B91C1C] dark:text-[#F87171]'
                      : 'text-[#B45309] dark:text-[#FBBF24]'
                  }`}
                >
                  {diffKobo > 0 ? `+${formatNairaExact(diffKobo)}` : formatNairaExact(diffKobo)}
                </span>
              </div>
            )}

            <div>
              <label
                htmlFor="closing-note"
                className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]"
              >
                Note (optional)
              </label>
              <input
                id="closing-note"
                type="text"
                value={closingNote}
                onChange={(e) => setClosingNote(e.target.value)}
                placeholder="e.g. Took ₦2,000 for transport change"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:placeholder:text-[#64748B] dark:focus:border-[#34D399]"
              />
            </div>

            {closingError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/40 dark:text-[#FCA5A5]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{closingError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingClosing}
              className="min-h-[44px] w-full rounded-lg bg-[#065F46] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#047857] disabled:opacity-60 dark:bg-[#059669] dark:hover:bg-[#10B981]"
            >
              {savingClosing
                ? 'Saving…'
                : cashPreview.existingClosing
                ? 'Update closing'
                : 'Save daily closing'}
            </button>
          </form>

          {/* Closing History */}
          <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-6 lg:col-span-6 dark:border-[#1E293B] dark:bg-[#111827]">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                Closing history
              </h2>
              <button
                type="button"
                onClick={() =>
                  setSheetExport({
                    title: 'Export daily closings',
                    description: `Exports ${closingsHistory.length} daily closing record(s) with an expected vs counted cash chart.`,
                    builder: (onProgress) =>
                      prepareDailyClosingsExcelFile(closingsHistory, undefined, onProgress),
                  })
                }
                className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
              >
                <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
                Export
              </button>
            </div>
            {closingsHistory.length === 0 ? (
              <p className="py-10 text-center text-sm leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                No daily closings saved yet. Count your drawer at the end of the day to
                keep a record.
              </p>
            ) : (
              <ul className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                {closingsHistory.map((c) => (
                  <li key={c.id} className="py-1.5">
                    <button
                      type="button"
                      onClick={() => setClosingDate(c.dateKey)}
                      className="flex w-full items-start justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-[#1E293B]/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                          {formatDateHeading(c.dateKey)} · {c.dateKey}
                        </p>
                        <p className="mt-1 break-words font-mono text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                          Exp {formatNairaExact(c.expectedCashKobo)} · Counted{' '}
                          {formatNairaExact(c.countedCashKobo)}
                        </p>
                        {c.note && (
                          <p className="mt-1 break-words text-xs text-[#475569] dark:text-[#CBD5E1]">
                            {c.note}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-[#94A3B8] dark:text-[#64748B]">
                          Saved {formatDateTime(c.closedAt)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 font-mono text-xs font-semibold tabular-nums ${
                          c.differenceKobo === 0
                            ? 'text-[#047857] dark:text-[#34D399]'
                            : c.differenceKobo < 0
                            ? 'text-[#B91C1C] dark:text-[#F87171]'
                            : 'text-[#B45309] dark:text-[#FBBF24]'
                        }`}
                      >
                        {c.differenceKobo === 0
                          ? 'Balanced'
                          : c.differenceKobo < 0
                          ? `Short ${formatNairaExact(Math.abs(c.differenceKobo))}`
                          : `Over +${formatNairaExact(c.differenceKobo)}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <ExcelExportModal open={excelOpen} onClose={() => setExcelOpen(false)} />
      {sheetExport && (
        <ExcelExportSheet
          open={true}
          title={sheetExport.title}
          description={sheetExport.description}
          builder={sheetExport.builder}
          onClose={() => setSheetExport(null)}
        />
      )}
    </div>
  );
}
