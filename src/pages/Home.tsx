import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  PackagePlus,
  ShoppingBag,
  Store,
  Sparkles,
} from 'lucide-react';
import { db, SETTING_KEYS, setSetting } from '../db/schema';
import { getDashboardSummary } from '../services/reports';
import { formatNaira, formatNairaExact } from '../services/money';
import { formatDateHeading } from '../services/dates';
import { loadDemoData } from '../services/demo';
import { SalesChart } from '../components/SalesChart';
import { useToast } from '../components/Toast';
import { Stamp, SignatureMark, ReceiptBarcode, TearLine, TapeStrip } from '../components/PaperMarks';

export function Home() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [shopNameDraft, setShopNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const data = useLiveQuery(async () => {
    const [summary, shopSetting, totalProducts, totalSales] = await Promise.all([
      getDashboardSummary(),
      db.settings.get(SETTING_KEYS.SHOP_NAME),
      db.products.count(),
      db.sales.count(),
    ]);
    return {
      summary,
      shopName: shopSetting?.value?.trim() || '',
      totalProducts,
      totalSales,
    };
  }, []);

  if (!data) {
    return (
      <div className="space-y-6">
        <div className="paper-sheet h-36 opacity-50" />
        <div className="paper-sheet h-44 opacity-50" />
        <div className="paper-sheet h-64 opacity-50" />
      </div>
    );
  }

  const { summary, shopName, totalProducts, totalSales } = data;
  const isFirstRun = !shopName && totalProducts === 0 && totalSales === 0;

  async function handleSaveShopName(e: FormEvent) {
    e.preventDefault();
    const trimmed = shopNameDraft.trim();
    if (!trimmed) return;
    setSavingName(true);
    try {
      await setSetting(SETTING_KEYS.SHOP_NAME, trimmed);
      showToast('Shop name saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save shop name.', 'error');
    } finally {
      setSavingName(false);
    }
  }

  async function handleLoadDemo() {
    setLoadingDemo(true);
    try {
      await loadDemoData();
      showToast('Sample shop data loaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load sample data.', 'error');
    } finally {
      setLoadingDemo(false);
    }
  }

  if (isFirstRun) {
    return (
      <div className="fade-lift mx-auto max-w-xl py-4">
        <div className="relative">
          <TapeStrip className="z-10 -mb-[14px]" />
          <div className="receipt-slip px-3.5 py-4 sm:px-6 sm:py-5">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <p className="ink-print receipt-meta font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  *** NEW SHOP REGISTER ***
                </p>
                <h1 className="page-title mt-1 text-[var(--ink)]">
                  Set up your shop ledger
                </h1>
              </div>
              <Stamp variant="outline" tilt="right" size="sm">
                OPEN
              </Stamp>
            </div>

          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
            Everything prints and stays on this device. Works offline with zero internet.
            Write your shop name below to open your register.
          </p>

          <TearLine className="my-5" />

          <form onSubmit={handleSaveShopName} className="space-y-4">
            <div className="flex items-start gap-3">
              <Store className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink)]" />
              <div className="min-w-0 flex-1">
                <label
                  htmlFor="first-run-shop-name"
                  className="font-mono block text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  01. Shop Name
                </label>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  Printed at the top of every receipt and Excel report.
                </p>
                <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                  <input
                    id="first-run-shop-name"
                    type="text"
                    value={shopNameDraft}
                    onChange={(e) => setShopNameDraft(e.target.value)}
                    placeholder="e.g. Àlàbí Provision Store"
                    className="paper-input min-h-[48px] flex-1 px-3.5 text-base"
                    required
                  />
                  <button
                    type="submit"
                    disabled={savingName || !shopNameDraft.trim()}
                    className="ink-btn min-h-[48px] shrink-0 rounded-[2px] px-6 text-xs uppercase tracking-[0.1em] disabled:opacity-45 whitespace-nowrap"
                  >
                    Save name
                  </button>
                </div>
              </div>
            </div>

            <div className="dotted-rule grid gap-2 pt-4 font-mono text-xs text-[var(--ink-muted)] sm:grid-cols-2">
              <p>
                <strong className="text-[var(--ink)]">02. Add products</strong> — cost,
                price, stock.
              </p>
              <p>
                <strong className="text-[var(--ink)]">03. Record sales</strong> — receipt
                &amp; profit live.
              </p>
            </div>
          </form>

          <TearLine label="DEMO" className="my-5" />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-bold uppercase text-[var(--ink)]">
                Want to test it first?
              </p>
              <p className="text-xs text-[var(--ink-muted)]">
                Load sample items and 7 days of receipts.
              </p>
            </div>
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="paper-btn inline-flex min-h-[44px] items-center gap-2 rounded-[2px] px-4 text-xs uppercase tracking-[0.06em] disabled:opacity-60 whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {loadingDemo ? 'Loading…' : 'Load sample data'}
            </button>
          </div>

          <SignatureMark label="Prepared by" name="Shop Owner" className="mt-6" />
          </div>
        </div>
      </div>
    );
  }

  const todayMarginPct =
    summary.todaySalesKobo > 0
      ? Math.round((summary.todayProfitKobo / summary.todaySalesKobo) * 100)
      : 0;

  const actionItems = summary.lowStockProducts.slice(0, 6);

  return (
    <div className="fade-lift min-w-0 space-y-5 sm:space-y-6">
      {/* 1. TODAY'S SALES — Printed Daily Register Slip */}
      <div className="relative">
        <TapeStrip className="z-10 -mb-[14px]" />
        <section aria-label="Today's sales" className="receipt-slip px-3.5 py-4 sm:px-6 sm:py-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="ink-print receipt-meta font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)] break-words">
                *** DAILY REGISTER · {summary.todayKey} ***
              </p>
              <p className="ink-print mt-0.5 text-[11px] uppercase tracking-[0.06em] text-[var(--ink)]">
                {formatDateHeading(summary.todayKey)}
              </p>
            </div>
            <Stamp variant="outline" tilt="right" size="sm">
              {summary.todaySaleCount > 0 ? 'ACTIVE' : 'READY'}
            </Stamp>
          </div>

          <div className="dotted-rule my-3 sm:my-4" />

          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
            <div className="min-w-0 flex-1">
              <Link to="/sales?date=today" className="group block max-w-full overflow-hidden">
                <span className="font-mono block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)] sm:text-[11px]">
                  Today’s Total Sales
                </span>
                <span className="hero-money mt-1 block font-bold tracking-tight text-[var(--ink)] group-hover:underline">
                  {formatNaira(summary.todaySalesKobo)}
                </span>
              </Link>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-[var(--ink-muted)]">
                <span className="whitespace-nowrap">
                  SLIPS: <strong className="text-[var(--ink)]">{summary.todaySaleCount}</strong>
                </span>
                <span aria-hidden="true" className="hidden min-[360px]:inline">|</span>
                <span className="whitespace-nowrap">
                  ITEMS: <strong className="text-[var(--ink)]">{summary.todayItemsSold}</strong>
                </span>
                <span aria-hidden="true" className="hidden min-[440px]:inline">|</span>
                <span className="whitespace-nowrap">
                  PROFIT:{' '}
                  <strong className="text-[var(--ink)]">
                    {formatNaira(summary.todayProfitKobo)}
                    {summary.todaySalesKobo > 0 ? ` (${todayMarginPct}%)` : ''}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/sell"
                className="ink-btn inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[2px] px-4 text-[11px] uppercase tracking-[0.08em] whitespace-nowrap sm:flex-none sm:px-5"
              >
                <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                Record sale
              </Link>
              <Link
                to="/sales?date=today"
                className="paper-btn inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-[2px] px-3.5 text-[11px] uppercase tracking-[0.06em] whitespace-nowrap sm:flex-none"
              >
                View slips
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </Link>
            </div>
          </div>

          <div className="paper-crease my-3.5" aria-hidden="true" />

          <div className="dashed-rule pt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 ink-print text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
            <span className="truncate max-w-full">{shopName || 'KoboLedger'}</span>
            <span className="whitespace-nowrap">Stock Value: {formatNaira(summary.totalStockValueKobo)}</span>
          </div>
        </section>
      </div>

      {/* First-steps prompt if catalog is empty */}
      {totalProducts === 0 && (
        <section className="paper-sheet-raised flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3">
            <PackagePlus className="mt-0.5 h-5 w-5 shrink-0 text-[var(--ink)]" />
            <div className="min-w-0">
              <h2 className="font-mono text-sm font-bold uppercase tracking-[0.06em] text-[var(--ink)]">
                Add your first product
              </h2>
              <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                Add items one by one, or import a list from Excel.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase whitespace-nowrap"
            >
              {loadingDemo ? 'Loading…' : 'Load sample'}
            </button>
            <Link
              to="/products/new"
              className="ink-btn inline-flex min-h-[44px] items-center gap-1.5 rounded-[2px] px-4 text-xs uppercase whitespace-nowrap"
            >
              Add product
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      )}

      {/* 2. NEEDS ACTION — Printed Checklist Sheet */}
      <section aria-label="Items needing action" className="paper-sheet p-3.5 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b-[1.5px] border-[var(--ink)]">
          <div className="min-w-0">
            <h2 className="section-title text-[var(--ink)]">
              Needs Action
            </h2>
            <p className="mt-0.5 font-mono text-[10.5px] text-[var(--ink-muted)] sm:text-[11px]">
              {summary.lowStockProducts.length === 0
                ? `${summary.activeProductsCount} active items · All stocked`
                : `${summary.lowStockProducts.length} item(s) low or out of stock`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/reports?tab=restock"
              className="paper-btn inline-flex min-h-[36px] items-center rounded-[2px] px-2.5 text-[10px] uppercase tracking-[0.05em] whitespace-nowrap sm:min-h-[38px] sm:px-3 sm:text-[11px]"
            >
              Restock list
            </Link>
            <Link
              to="/reports?tab=closing"
              className="inline-flex min-h-[36px] items-center px-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--ink)] underline underline-offset-4 whitespace-nowrap sm:text-[11px]"
            >
              Close day
            </Link>
          </div>
        </div>

        {actionItems.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 py-4 sm:py-5">
            <p className="text-xs text-[var(--ink-muted)] sm:text-sm">
              {summary.activeProductsCount === 0
                ? 'No products added yet.'
                : 'All active products are above their low-stock alert level.'}
            </p>
            {summary.activeProductsCount > 0 && (
              <Stamp variant="outline" tilt="left">
                STOCK OK
              </Stamp>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-dotted divide-[var(--ink)]">
            {actionItems.map((p) => {
              const out = p.stock === 0;
              return (
                <li key={p.id}>
                  <Link
                    to={`/products/${p.id}`}
                    className="pressable -mx-1.5 flex min-h-[52px] items-center justify-between gap-2.5 px-1.5 py-2.5 hover:bg-[var(--paper-alt)] sm:min-h-[56px] sm:gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-[var(--ink)] sm:text-sm">
                        {p.name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--ink-muted)] sm:text-[11px]">
                        {p.category} · ALERT ≤ {p.lowStockLevel}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {out ? (
                        <Stamp variant="solid" tilt="right">
                          OUT
                        </Stamp>
                      ) : (
                        <Stamp variant="dashed">{p.stock} LEFT</Stamp>
                      )}
                      <span className="hidden font-mono text-[10.5px] font-bold uppercase underline underline-offset-4 sm:inline whitespace-nowrap">
                        Restock
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. LAST 7 DAYS CHART & BEST SELLERS */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-3">
        <section className="paper-sheet min-w-0 p-3.5 sm:p-5 xl:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 pb-2 border-b-[1.5px] border-dotted border-[var(--ink)]">
            <h2 className="section-title text-[var(--ink)]">
              7-Day Printed Ledger
            </h2>
            <Link
              to="/sales"
              className="font-mono text-[10.5px] font-semibold uppercase underline underline-offset-4 text-[var(--ink)] whitespace-nowrap"
            >
              All slips
            </Link>
          </div>
          <SalesChart
            data={summary.last7Days}
            onSelectDay={(dateKey) => navigate(`/sales?date=${dateKey}`)}
          />
        </section>

        <section className="paper-sheet flex min-w-0 flex-col justify-between p-3.5 sm:p-5">
          <div>
            <div className="mb-2.5 flex items-center justify-between gap-2 pb-2 border-b-[1.5px] border-[var(--ink)]">
              <h2 className="section-title text-[var(--ink)]">
                Top Sellers
              </h2>
              <Link
                to="/reports?tab=sellers"
                className="font-mono text-[10.5px] font-semibold uppercase underline underline-offset-4 text-[var(--ink)] whitespace-nowrap"
              >
                Report
              </Link>
            </div>

            {summary.bestSellers.length === 0 ? (
              <p className="py-5 text-xs text-[var(--ink-muted)] sm:text-sm">
                Top items from the last 7 days will print here.
              </p>
            ) : (
              <ul className="divide-y divide-dotted divide-[var(--ink)]">
                {summary.bestSellers.map((item, idx) => (
                  <li key={item.productId}>
                    <Link
                      to={`/products/${item.productId}`}
                      className="pressable -mx-1.5 flex min-h-[48px] items-center justify-between gap-2.5 px-1.5 py-2 hover:bg-[var(--paper-alt)]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-semibold text-[var(--ink)] sm:text-sm">
                          <span className="font-mono mr-1 text-[11px] text-[var(--ink-muted)]">
                            {idx + 1}.
                          </span>
                          {item.name}
                        </p>
                        <p className="font-mono text-[10px] text-[var(--ink-muted)] sm:text-[10.5px]">
                          {item.qtySold} sold
                        </p>
                      </div>
                      <span className="shrink-0 money text-[11.5px] font-bold text-[var(--ink)] whitespace-nowrap sm:text-xs">
                        {formatNairaExact(item.revenueKobo)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-4 space-y-3">
            <SignatureMark
              label="Daily register"
              name={shopName || 'KoboLedger'}
              compact
            />
            <ReceiptBarcode code={`KL-${summary.todayKey.replaceAll('-', '')}`} />
          </div>
        </section>
      </div>
    </div>
  );
}
