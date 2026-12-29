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
import { Stamp, SignatureMark, TearLine, TapeStrip } from '../components/PaperMarks';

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

  const [windowDays, setWindowDays] = useState<7 | 30 | 365>(30);
  const [rankBy, setRankBy] = useState<'units' | 'profit'>('units');
  const [excelOpen, setExcelOpen] = useState(false);
  const [sheetExport, setSheetExport] = useState<{
    title: string;
    description: string;
    builder: (onProgress: ExportProgressCallback) => Promise<PreparedExcelFile>;
  } | null>(null);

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
        <div className="paper-sheet h-10 w-44 opacity-50" />
        <div className="paper-sheet h-64 opacity-50" />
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
    <div className="fade-lift min-w-0 space-y-5">
      <div className="no-print flex flex-wrap items-end justify-between gap-2.5 pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
        <div className="min-w-0">
          <h1 className="page-title text-[var(--ink)]">
            Reports
          </h1>
          <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--ink-muted)]">
            Voided slips excluded · Exact whole kobo
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExcelOpen(true)}
          className="ink-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap sm:px-4 sm:text-xs"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Date-range Excel
        </button>
      </div>

      {/* Tab Bar */}
      <div className="no-print no-scrollbar flex overflow-x-auto border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`min-h-[40px] flex-1 shrink-0 border-r border-[var(--ink)] px-2.5 font-mono text-[10.5px] uppercase tracking-[0.04em] whitespace-nowrap last:border-r-0 sm:px-3.5 sm:text-xs ${
              activeTab === tab.key
                ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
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
              <h2 className="font-mono text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
                Market Restock List
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[var(--ink-muted)]">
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
                  className="paper-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={handleCopyRestock}
                  className="paper-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </button>
                <button
                  type="button"
                  onClick={handleShareRestock}
                  className="paper-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="ink-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Print
                </button>
              </div>
            )}
          </div>

          {reports.activeProductsCount === 0 ? (
            <div className="paper-sheet px-6 py-12 text-center">
              <ClipboardList className="mx-auto h-6 w-6 text-[var(--ink-muted)]" />
              <p className="mt-2.5 font-mono text-sm font-bold uppercase text-[var(--ink)]">
                Not enough data yet
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                Add products with low-stock alert levels to generate a restock list.
              </p>
              <Link
                to="/products/new"
                className="ink-btn mt-4 inline-flex min-h-[44px] items-center rounded-[2px] px-4 text-xs uppercase"
              >
                Add product
              </Link>
            </div>
          ) : reports.restockItems.length === 0 ? (
            <div className="paper-sheet flex flex-col items-center gap-3 px-6 py-10 text-center">
              <Stamp variant="outline" tilt="left" size="sm">
                ALL STOCKED
              </Stamp>
              <p className="text-xs text-[var(--ink-muted)]">
                All {reports.activeProductsCount} active products are above their
                low-stock alert levels.
              </p>
            </div>
          ) : (
            <div className="relative">
              <TapeStrip className="z-10 -mb-[14px]" />
              <div className="receipt-slip print-receipt px-3.5 py-5 sm:px-6 sm:py-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2.5 pb-3.5">
                  <div className="min-w-0">
                    <p className="ink-print receipt-meta font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      *** PURCHASE ORDER SLIP ***
                    </p>
                    <p className="font-mono mt-0.5 break-words text-sm font-bold uppercase text-[var(--ink)] sm:text-base">
                      {shopName} — Restock
                    </p>
                    <p className="mt-0.5 font-mono text-[10.5px] text-[var(--ink-muted)]">
                      {todayKey} · {reports.restockItems.length}{' '}
                      {reports.restockItems.length === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
                      Estimated total
                    </p>
                    <p className="stat-money font-bold text-[var(--ink)]">
                      {formatNairaExact(reports.restockTotalCostKobo)}
                    </p>
                  </div>
                </div>

                <div className="hidden grid-cols-[minmax(0,1.8fr)_3.75rem_3.75rem_5.5rem_6rem] items-center gap-2.5 border-y-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2 font-mono text-[10.5px] font-bold uppercase text-[var(--ink)] lg:grid">
                  <div className="min-w-0">Item</div>
                  <div className="text-right whitespace-nowrap">Have</div>
                  <div className="text-right whitespace-nowrap">Order</div>
                  <div className="text-right whitespace-nowrap">Unit cost</div>
                  <div className="text-right whitespace-nowrap">Est. cost</div>
                </div>

                <ul className="divide-y divide-dotted divide-[var(--ink)]">
                  {reports.restockItems.map((item) => (
                    <li
                      key={item.productId}
                      className="grid grid-cols-1 gap-2.5 px-1 py-3 lg:grid-cols-[minmax(0,1.8fr)_3.75rem_3.75rem_5.5rem_6rem] lg:items-center lg:gap-2.5 lg:px-3"
                    >
                    <div className="min-w-0">
                      <Link
                        to={`/products/${item.productId}`}
                        className="break-words text-sm font-semibold text-[var(--ink)] hover:underline"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-0.5 break-words font-mono text-[11px] text-[var(--ink-muted)]">
                        {item.category} · ALERT ≤ {item.lowStockLevel}
                        {item.avgDailySales > 0
                          ? ` · ${item.avgDailySales.toFixed(1)}/day`
                          : ''}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4 lg:contents">
                      <div className="min-w-0 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          In stock
                        </span>
                        <span className="money text-sm font-bold text-[var(--ink)]">
                          {item.stock === 0 ? '0 (OUT)' : item.stock}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          Order qty
                        </span>
                        <span className="money text-sm font-bold text-[var(--ink)]">
                          {item.suggestedQty}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          Unit cost
                        </span>
                        <span className="money text-xs text-[var(--ink-muted)]">
                          {formatNairaExact(item.unitCostKobo)}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          Est. cost
                        </span>
                        <span className="money text-sm font-bold text-[var(--ink)]">
                          {formatNairaExact(item.estimatedCostKobo)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="double-rule mt-2 pt-3 flex items-baseline justify-between gap-4 font-mono">
                <span className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--ink)]">
                  Estimated Total
                </span>
                <span className="money text-lg font-bold text-[var(--ink)]">
                  {formatNairaExact(reports.restockTotalCostKobo)}
                </span>
              </div>

                <div className="paper-crease my-5" aria-hidden="true" />
                <SignatureMark label="Approved by" name={shopName} />
              </div>
            </div>
          )}
        </section>
      )}

      {/* BEST & WORST SELLERS */}
      {activeTab === 'sellers' && (
        <section className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex max-w-full flex-wrap items-center border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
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
                  className={`min-h-[40px] shrink-0 border-r border-[var(--ink)] px-3 font-mono text-xs uppercase whitespace-nowrap last:border-r-0 ${
                    windowDays === opt.days
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="no-scrollbar flex max-w-full items-center overflow-x-auto border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
                <button
                  type="button"
                  onClick={() => setRankBy('units')}
                  className={`min-h-[40px] shrink-0 border-r border-[var(--ink)] px-3 font-mono text-xs uppercase whitespace-nowrap ${
                    rankBy === 'units'
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                  }`}
                >
                  By units
                </button>
                <button
                  type="button"
                  onClick={() => setRankBy('profit')}
                  className={`min-h-[40px] shrink-0 px-3 font-mono text-xs uppercase whitespace-nowrap ${
                    rankBy === 'profit'
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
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
                className="paper-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export
              </button>
            </div>
          </div>

          {reports.completedSalesInWindow === 0 ? (
            <div className="paper-sheet px-6 py-12 text-center">
              <BarChart3 className="mx-auto h-6 w-6 text-[var(--ink-muted)]" />
              <p className="mt-2.5 font-mono text-sm font-bold uppercase text-[var(--ink)]">
                Not enough sales data
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
                No completed sales were recorded in the last {windowDays} days. Try a
                wider range or record a sale first.
              </p>
            </div>
          ) : (
            <div className="grid gap-4 sm:gap-5 xl:grid-cols-2">
              <div className="paper-sheet min-w-0 p-3.5 sm:p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b-[1.5px] border-[var(--ink)]">
                  <h2 className="font-mono text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
                    Best Sellers
                  </h2>
                  <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    By {rankBy === 'units' ? 'units' : 'net profit'}
                  </span>
                </div>
                <ul className="divide-y divide-dotted divide-[var(--ink)]">
                  {bestList.map((item, idx) => (
                    <li
                      key={item.productId}
                      className="flex items-start justify-between gap-3 py-3.5"
                    >
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/products/${item.productId}`}
                          className="block break-words text-sm font-semibold text-[var(--ink)] hover:underline"
                        >
                          <span className="font-mono mr-1 text-xs text-[var(--ink-muted)]">
                            {idx + 1}.
                          </span>
                          {item.name}
                        </Link>
                        <p className="mt-0.5 break-words font-mono text-[11px] text-[var(--ink-muted)]">
                          {item.qtySold} sold · Rev {formatNairaExact(item.revenueKobo)}
                        </p>
                      </div>
                      <span className="shrink-0 money text-sm font-bold text-[var(--ink)]">
                        {rankBy === 'units'
                          ? `${item.qtySold} units`
                          : formatNairaExact(item.profitKobo)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="paper-sheet min-w-0 p-3.5 sm:p-5">
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 pb-2.5 border-b-[1.5px] border-[var(--ink)]">
                  <h2 className="font-mono text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
                    Worst Sellers
                  </h2>
                  <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    Fewest units sold
                  </span>
                </div>
                {reports.activeProductsCount < 2 ? (
                  <p className="py-8 text-center text-xs text-[var(--ink-muted)]">
                    Add at least two active products to compare best and worst sellers.
                  </p>
                ) : (
                  <ul className="divide-y divide-dotted divide-[var(--ink)]">
                    {reports.worstSellers.map((item) => (
                      <li
                        key={item.productId}
                        className="flex items-start justify-between gap-3 py-3.5"
                      >
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/products/${item.productId}`}
                            className="block break-words text-sm font-semibold text-[var(--ink)] hover:underline"
                          >
                            {item.name}
                          </Link>
                          <p className="mt-0.5 break-words font-mono text-[11px] text-[var(--ink-muted)]">
                            {item.category} · {item.stock} in stock
                          </p>
                        </div>
                        {item.qtySold === 0 ? (
                          <Stamp variant="dashed">0 SOLD</Stamp>
                        ) : (
                          <span className="shrink-0 money text-sm font-semibold text-[var(--ink-muted)]">
                            {item.qtySold} sold
                          </span>
                        )}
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
            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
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
              className="paper-btn inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 min-[380px]:grid-cols-3 sm:gap-3">
            <div className="paper-sheet min-w-0 p-3.5 sm:p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Dead stock items
              </p>
              <p className="mt-1 stat-money font-bold text-[var(--ink)]">
                {reports.deadStock.length}
              </p>
            </div>
            <div className="paper-sheet min-w-0 p-3.5 sm:p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Money tied up
              </p>
              <p className="mt-1 stat-money font-bold text-[var(--ink)]">
                {formatNairaExact(reports.deadStockTotalValueKobo)}
              </p>
            </div>
            <div className="paper-sheet min-w-0 p-3.5 sm:p-4">
              <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                New skipped
              </p>
              <p className="mt-1 stat-money font-bold text-[var(--ink-muted)]">
                {reports.ignoredNewProductsCount}
              </p>
            </div>
          </div>

          {reports.eligibleForDeadStockCount === 0 ? (
            <div className="paper-sheet px-6 py-12 text-center">
              <PackageX className="mx-auto h-6 w-6 text-[var(--ink-muted)]" />
              <p className="mt-2.5 font-mono text-sm font-bold uppercase text-[var(--ink)]">
                Not enough history yet
              </p>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-[var(--ink-muted)]">
                Dead stock tracks items added 30+ days ago with zero sales in the last 30
                days. Newly added items ({reports.ignoredNewProductsCount}) are skipped.
              </p>
            </div>
          ) : reports.deadStock.length === 0 ? (
            <div className="paper-sheet flex flex-col items-center gap-3 px-6 py-10 text-center">
              <Stamp variant="outline" size="sm">
                NO DEAD STOCK
              </Stamp>
              <p className="text-xs text-[var(--ink-muted)]">
                All {reports.eligibleForDeadStockCount} eligible products sold at least
                once in the last 30 days.
              </p>
            </div>
          ) : (
            <div className="paper-sheet overflow-hidden">
              <div className="hidden grid-cols-[minmax(0,2fr)_3.75rem_5.75rem_6.25rem] items-center gap-3 border-b-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase text-[var(--ink)] lg:grid">
                <div className="min-w-0">Product</div>
                <div className="text-right whitespace-nowrap">Stock</div>
                <div className="text-right whitespace-nowrap">Unit cost</div>
                <div className="text-right whitespace-nowrap">Tied up</div>
              </div>
              <ul className="divide-y divide-dotted divide-[var(--ink)]">
                {reports.deadStock.map((item) => (
                  <li
                    key={item.productId}
                    className="grid grid-cols-1 gap-2.5 px-3.5 py-3.5 sm:px-4 lg:grid-cols-[minmax(0,2fr)_3.75rem_5.75rem_6.25rem] lg:items-center lg:gap-3"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/products/${item.productId}`}
                        className="break-words text-sm font-semibold text-[var(--ink)] hover:underline"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-0.5 break-words font-mono text-[11px] text-[var(--ink-muted)]">
                        {item.category} ·{' '}
                        {item.daysSinceLastSale !== null
                          ? `Last sold ${item.daysSinceLastSale}d ago`
                          : `Never sold (added ${item.daysSinceAdded}d ago)`}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3 lg:contents">
                      <div className="min-w-0 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          Stock
                        </span>
                        <span className="money text-sm text-[var(--ink)]">
                          {item.stock}
                        </span>
                      </div>
                      <div className="min-w-0 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          Unit cost
                        </span>
                        <span className="money text-xs text-[var(--ink-muted)]">
                          {formatNairaExact(item.costKobo)}
                        </span>
                      </div>
                      <div className="col-span-2 min-w-0 sm:col-span-1 lg:text-right">
                        <span className="block font-mono text-[10px] uppercase text-[var(--ink-muted)] lg:hidden">
                          Tied up
                        </span>
                        <span className="money text-sm font-bold text-[var(--ink)]">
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

      {/* DAILY CLOSING — Printed End-of-Day Cash Drawer Slip */}
      {activeTab === 'closing' && (
        <section className="grid gap-5 xl:grid-cols-12">
          <div className="relative min-w-0 xl:col-span-6">
            <TapeStrip className="z-10 -mb-[14px]" />
            <form
              onSubmit={handleSaveClosing}
              className="receipt-slip space-y-4 px-3.5 py-5 sm:px-6"
            >
              <div className="flex flex-col items-stretch gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-2">
                  <Wallet className="h-4 w-4 shrink-0 text-[var(--ink)]" />
                  <div className="min-w-0">
                    <p className="ink-print receipt-meta font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      *** END OF DAY ***
                    </p>
                    <h2 className="ink-print text-xs font-bold uppercase text-[var(--ink)] sm:text-sm">
                      Cash Drawer Slip
                    </h2>
                  </div>
                </div>
                <input
                  type="date"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  aria-label="Closing date"
                  className="paper-input min-h-[40px] max-w-full px-3 font-mono text-base sm:text-xs"
                />
              </div>

            <TearLine />

            {cashPreview.saleCount === 0 && (
              <p className="border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">
                No completed sales recorded on {formatDateHeading(closingDate)} (
                {closingDate}). Expected cash equals your opening float.
              </p>
            )}

            <div className="space-y-2 border-[1.5px] border-dotted border-[var(--ink)] bg-[var(--paper-alt)] p-4 font-mono text-xs">
              <div className="flex items-baseline justify-between gap-3 font-bold text-[var(--ink)]">
                <span>CASH SALES ({cashPreview.cashSaleCount})</span>
                <span className="shrink-0 money">
                  {formatNairaExact(cashPreview.cashSalesKobo)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 text-[var(--ink-muted)]">
                <span>TRANSFER (NON-CASH)</span>
                <span className="shrink-0 money">
                  {formatNairaExact(cashPreview.transferSalesKobo)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 text-[var(--ink-muted)]">
                <span>POS (NON-CASH)</span>
                <span className="shrink-0 money">
                  {formatNairaExact(cashPreview.posSalesKobo)}
                </span>
              </div>
              {cashPreview.voidedCount > 0 && (
                <p className="pt-1 dotted-rule-soft text-[11px] text-[var(--ink-muted)]">
                  {cashPreview.voidedCount} voided slip(s) excluded.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor="closing-float"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ink)]"
                >
                  Opening float (₦)
                </label>
                <input
                  id="closing-float"
                  type="text"
                  inputMode="decimal"
                  value={openingInput}
                  onChange={(e) => setOpeningInput(e.target.value)}
                  placeholder="0"
                  className="paper-input money mt-1.5 min-h-[44px] w-full px-3 text-base sm:text-sm"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor="closing-counted"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ink)]"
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
                  className="paper-input money mt-1.5 min-h-[44px] w-full px-3 text-base sm:text-sm"
                />
              </div>
            </div>

            <div className="double-rule flex flex-wrap items-baseline justify-between gap-2 pt-3 font-mono">
              <span className="text-xs font-bold uppercase text-[var(--ink)]">
                Expected in drawer
              </span>
              <span className="money text-base font-bold text-[var(--ink)]">
                {expectedCashKobo !== null ? formatNairaExact(expectedCashKobo) : '—'}
              </span>
            </div>

            {diffKobo !== null && (
              <div className="flex items-center justify-between gap-3 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-4 py-3">
                <Stamp
                  variant={diffKobo === 0 ? 'outline' : diffKobo < 0 ? 'solid' : 'dashed'}
                  tilt={diffKobo === 0 ? 'right' : 'none'}
                  size="sm"
                >
                  {diffKobo === 0 ? 'BALANCED' : diffKobo < 0 ? 'SHORT' : 'OVER'}
                </Stamp>
                <span className="money text-sm font-bold text-[var(--ink)]">
                  {diffKobo > 0 ? `+${formatNairaExact(diffKobo)}` : formatNairaExact(diffKobo)}
                </span>
              </div>
            )}

            <div>
              <label
                htmlFor="closing-note"
                className="font-mono block text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--ink)]"
              >
                Note (optional)
              </label>
              <input
                id="closing-note"
                type="text"
                value={closingNote}
                onChange={(e) => setClosingNote(e.target.value)}
                placeholder="e.g. Took ₦2,000 for transport change"
                className="paper-input mt-1.5 min-h-[44px] w-full px-3 text-base sm:text-sm"
              />
            </div>

            {closingError && (
              <div
                role="alert"
                className="flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{closingError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingClosing}
              className="ink-btn min-h-[46px] w-full rounded-[2px] px-4 text-xs uppercase tracking-[0.08em] disabled:opacity-50"
            >
              {savingClosing
                ? 'Saving…'
                : cashPreview.existingClosing
                ? 'Update closing slip'
                : 'Save daily closing'}
            </button>

              <div className="paper-crease" aria-hidden="true" />
              <SignatureMark label="Counted & signed" name={shopName} compact />
            </form>
          </div>

          {/* Closing History */}
          <div className="paper-sheet min-w-0 p-3.5 sm:p-5 xl:col-span-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b-[1.5px] border-[var(--ink)]">
              <h2 className="font-mono text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
                Closing History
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
                className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-3 text-xs uppercase whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Export
              </button>
            </div>
            {closingsHistory.length === 0 ? (
              <p className="py-10 text-center text-xs leading-relaxed text-[var(--ink-muted)]">
                No daily closings saved yet. Count your drawer at the end of the day to
                keep a signed record.
              </p>
            ) : (
              <ul className="divide-y divide-dotted divide-[var(--ink)]">
                {closingsHistory.map((c) => (
                  <li key={c.id} className="py-1">
                    <button
                      type="button"
                      onClick={() => setClosingDate(c.dateKey)}
                      className="flex w-full items-start justify-between gap-3 px-2 py-3 text-left transition-colors hover:bg-[var(--paper-alt)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
                          {formatDateHeading(c.dateKey)} · {c.dateKey}
                        </p>
                        <p className="mt-1 money text-[11px] text-[var(--ink-muted)]">
                          EXP {formatNairaExact(c.expectedCashKobo)} · CNT{' '}
                          {formatNairaExact(c.countedCashKobo)}
                        </p>
                        {c.note && (
                          <p className="mt-1 break-words text-xs text-[var(--ink-soft)]">
                            {c.note}
                          </p>
                        )}
                        <p className="mt-1 font-mono text-[10px] text-[var(--ink-muted)]">
                          Saved {formatDateTime(c.closedAt)}
                        </p>
                      </div>
                      <Stamp
                        variant={
                          c.differenceKobo === 0
                            ? 'outline'
                            : c.differenceKobo < 0
                            ? 'solid'
                            : 'dashed'
                        }
                      >
                        {c.differenceKobo === 0
                          ? 'OK'
                          : c.differenceKobo < 0
                          ? `-${formatNairaExact(Math.abs(c.differenceKobo))}`
                          : `+${formatNairaExact(c.differenceKobo)}`}
                      </Stamp>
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
