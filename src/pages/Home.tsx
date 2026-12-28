import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  PackagePlus,
  ShoppingBag,
  AlertTriangle,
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

export function Home() {
  const { showToast } = useToast();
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
        <div className="h-8 w-48 rounded-lg bg-slate-200/70 dark:bg-slate-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]"
            />
          ))}
        </div>
        <div className="h-72 rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]" />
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
      showToast('Demo shop data loaded.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not load demo data.', 'error');
    } finally {
      setLoadingDemo(false);
    }
  }

  if (isFirstRun) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100 md:text-3xl">
            Set up your shop
          </h1>
          <p className="text-sm leading-relaxed text-[#475569] dark:text-slate-300">
            Everything stays saved on this device and works without internet. Follow
            three quick steps to record your first sale.
          </p>
        </div>

        <form
          onSubmit={handleSaveShopName}
          className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-[#0F172A]"
        >
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300">
              <Store className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="first-run-shop-name"
                className="block text-sm font-semibold text-[#0F172A] dark:text-slate-100"
              >
                Step 1. What is your shop name?
              </label>
              <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
                Shown on your navigation menu and printed receipts.
              </p>
              <div className="mt-3.5 flex flex-col gap-3 sm:flex-row">
                <input
                  id="first-run-shop-name"
                  type="text"
                  value={shopNameDraft}
                  onChange={(e) => setShopNameDraft(e.target.value)}
                  placeholder="e.g. Adebayo Provision Store"
                  className="min-h-[44px] flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  required
                />
                <button
                  type="submit"
                  disabled={savingName || !shopNameDraft.trim()}
                  className="min-h-[44px] rounded-lg bg-[#065F46] px-5 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Save name
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-4 border-t border-[#F1F5F9] pt-5 dark:border-slate-800 sm:grid-cols-2">
            <div className="text-sm leading-relaxed text-[#64748B] dark:text-slate-400">
              <span className="font-medium text-[#0F172A] dark:text-slate-200">
                Step 2.
              </span>{' '}
              Add your first product with cost and selling price.
            </div>
            <div className="text-sm leading-relaxed text-[#64748B] dark:text-slate-400">
              <span className="font-medium text-[#0F172A] dark:text-slate-200">
                Step 3.
              </span>{' '}
              Make your first sale and see profit update right away.
            </div>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white px-6 py-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
              Just exploring?
            </p>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
              Load sample products and 7 days of sales to preview charts and reports.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadDemo}
            disabled={loadingDemo}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
            {loadingDemo ? 'Loading…' : 'Load demo data'}
          </button>
        </div>
      </div>
    );
  }

  const todayMarginPct =
    summary.todaySalesKobo > 0
      ? Math.round((summary.todayProfitKobo / summary.todaySalesKobo) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            {formatDateHeading(summary.todayKey)} · {summary.todayKey}
          </p>
          <h1 className="mt-1 truncate text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl dark:text-slate-100">
            {shopName || 'Home'}
          </h1>
        </div>
        <Link
          to="/sell"
          className="hidden min-h-[44px] items-center gap-2 rounded-lg bg-[#065F46] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 md:inline-flex"
        >
          <ShoppingBag className="h-4 w-4" />
          New sale
        </Link>
      </div>

      {totalProducts === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#ECFDF5] text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                Add your first product
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Enter cost price, selling price, and opening stock so you can start selling.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleLoadDemo}
              disabled={loadingDemo}
              className="min-h-[42px] rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
            >
              {loadingDemo ? 'Loading…' : 'Load demo data'}
            </button>
            <Link
              to="/products/new"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
            >
              Add product
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {totalProducts > 0 && totalSales === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-white p-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-slate-100">
              Ready for your first sale
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
              You have {totalProducts} {totalProducts === 1 ? 'product' : 'products'} in stock.
              Open Sell to record a transaction.
            </p>
          </div>
          <Link
            to="/sell"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            Make first sale
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {/* KPI Strip — 1 col at 320px, 2 col at 340px+, 4 col on desktop so numbers never crowd */}
      <div className="grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Today’s sales
          </p>
          <p className="mt-2 break-words font-mono text-lg font-semibold tabular-nums text-[#0F172A] dark:text-slate-100 sm:text-2xl">
            {formatNaira(summary.todaySalesKobo)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums dark:text-slate-400">
            {summary.todaySaleCount} {summary.todaySaleCount === 1 ? 'sale' : 'sales'} ·{' '}
            {summary.todayItemsSold} items
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Today’s profit
          </p>
          <p
            className={`mt-2 break-words font-mono text-lg font-semibold tabular-nums sm:text-2xl ${
              summary.todayProfitKobo < 0
                ? 'text-[#B91C1C] dark:text-red-400'
                : 'text-[#047857] dark:text-emerald-400'
            }`}
          >
            {formatNaira(summary.todayProfitKobo)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums dark:text-slate-400">
            {summary.todaySalesKobo > 0
              ? `${todayMarginPct}% margin`
              : 'After cost & discounts'}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Low stock
          </p>
          <p
            className={`mt-2 font-mono text-lg font-semibold tabular-nums sm:text-2xl ${
              summary.lowStockProducts.length > 0
                ? 'text-[#B45309] dark:text-amber-400'
                : 'text-[#0F172A] dark:text-slate-100'
            }`}
          >
            {summary.lowStockProducts.length}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] tabular-nums dark:text-slate-400">
            {summary.outOfStockCount > 0
              ? `${summary.outOfStockCount} out of stock`
              : `${summary.activeProductsCount} active`}
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0F172A]">
          <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
            Stock value (cost)
          </p>
          <p className="mt-2 break-words font-mono text-lg font-semibold tabular-nums text-[#0F172A] dark:text-slate-100 sm:text-2xl">
            {formatNaira(summary.totalStockValueKobo)}
          </p>
          <p className="mt-1.5 text-xs text-[#64748B] dark:text-slate-400">
            Inventory on hand
          </p>
        </div>
      </div>

      {/* Main Chart + Best Sellers */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F172A] lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
                Last 7 days
              </h2>
              <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                Voided sales are excluded. Dates use this device’s local time.
              </p>
            </div>
            <Link
              to="/sales"
              className="text-xs font-medium text-[#065F46] hover:underline dark:text-emerald-400 whitespace-nowrap"
            >
              View sales history
            </Link>
          </div>
          <SalesChart data={summary.last7Days} />
        </section>

        <section className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F172A]">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
              Best sellers
            </h2>
            <Link
              to="/reports?tab=sellers"
              className="text-xs font-medium text-[#065F46] hover:underline dark:text-emerald-400 whitespace-nowrap"
            >
              See report
            </Link>
          </div>

          {summary.bestSellers.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#64748B] dark:text-slate-400">
              Sales from the last 7 days will rank your top items here.
            </p>
          ) : (
            <ul className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
              {summary.bestSellers.map((item, idx) => (
                <li
                  key={item.productId}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <Link
                      to={`/products/${item.productId}`}
                      className="block truncate text-sm font-medium text-[#0F172A] hover:text-[#065F46] dark:text-slate-100 dark:hover:text-emerald-400"
                    >
                      {idx + 1}. {item.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-[#64748B] tabular-nums dark:text-slate-400">
                      {item.qtySold} sold
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-sm font-medium tabular-nums text-[#0F172A] dark:text-slate-100">
                    {formatNairaExact(item.revenueKobo)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Low Stock Alerts */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`h-4 w-4 shrink-0 ${
                summary.lowStockProducts.length > 0
                  ? 'text-[#B45309] dark:text-amber-400'
                  : 'text-[#64748B] dark:text-slate-400'
              }`}
            />
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
              Low-stock alerts
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link
              to="/reports?tab=restock"
              className="text-xs font-medium text-[#065F46] hover:underline dark:text-emerald-400 whitespace-nowrap"
            >
              Restock list
            </Link>
            <Link
              to="/reports?tab=closing"
              className="text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:underline dark:text-slate-300 dark:hover:text-white whitespace-nowrap"
            >
              Daily closing
            </Link>
          </div>
        </div>

        {summary.lowStockProducts.length === 0 ? (
          <p className="py-4 text-sm text-[#64748B] dark:text-slate-400">
            {summary.activeProductsCount === 0
              ? 'No products added yet.'
              : 'All active products are above their low-stock level.'}
          </p>
        ) : (
          <ul className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
            {summary.lowStockProducts.slice(0, 8).map((p) => (
              <li key={p.id}>
                <Link
                  to={`/products/${p.id}`}
                  className="-mx-2 flex min-h-[56px] items-center justify-between gap-4 rounded-lg px-2 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#0F172A] dark:text-slate-100">
                      {p.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                      {p.category} · Alert at {p.lowStockLevel}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-right">
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${
                        p.stock === 0
                          ? 'text-[#B91C1C] dark:text-red-400'
                          : 'text-[#B45309] dark:text-amber-400'
                      }`}
                    >
                      {p.stock === 0 ? 'Out of stock' : `${p.stock} left`}
                    </span>
                    <ArrowRight className="h-4 w-4 text-[#94A3B8]" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
