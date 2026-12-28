import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, Package, ChevronRight, FileSpreadsheet, Upload } from 'lucide-react';
import { db } from '../db/schema';
import { formatNairaExact } from '../services/money';
import { prepareProductsExcelFile } from '../services/excelExport';
import { EmptyState } from '../components/EmptyState';
import { ExcelExportSheet } from '../components/ExcelExportSheet';
import { ExcelImportSheet } from '../components/ExcelImportSheet';

export function Products() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [excelOpen, setExcelOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const products = useLiveQuery(
    async () => {
      const all = await db.products.toArray();
      return all.sort((a, b) => a.name.localeCompare(b.name));
    },
    []
  );

  const categories = useMemo(() => {
    if (!products) return ['All'];
    const set = new Set<string>();
    for (const p of products) {
      if (p.category.trim()) set.add(p.category.trim());
    }
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [products]);

  const filtered = useMemo(() => {
    if (!products) return [];
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (showArchived && !p.archived) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, category, showArchived]);

  if (!products) {
    return (
      <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]" />
    );
  }

  const filterSummary = [
    showArchived ? 'Archived' : 'Active',
    category !== 'All' ? `Category: ${category}` : 'All categories',
    query.trim() ? `Search: "${query.trim()}"` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl dark:text-slate-100">
            Products
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B] tabular-nums dark:text-slate-400">
            {products.filter((p) => !p.archived).length} active ·{' '}
            {products.filter((p) => p.archived).length} archived
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap sm:text-sm dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
            Import
          </button>
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => setExcelOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap sm:text-sm dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
              Export
            </button>
          )}
          <Link
            to="/products/new"
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-[#065F46] px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap sm:text-sm dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            Add product
          </Link>
        </div>
      </div>

      {products.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={<Package className="h-6 w-6" />}
            title="No products yet"
            description="Add what you sell with cost price, selling price, current stock, and low-stock alert level — or import many items at once from Excel."
            actionLabel="Add first product"
            actionTo="/products/new"
          />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-[#0F172A] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Upload className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
              Import products from Excel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search products"
                className="min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white pr-4 pl-10 text-base text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1 self-start rounded-lg bg-slate-100 p-1 sm:self-auto dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`min-h-[40px] rounded-md px-3.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                  !showArchived
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-[#475569] dark:text-slate-300'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`min-h-[40px] rounded-md px-3.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                  showArchived
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-[#475569] dark:text-slate-300'
                }`}
              >
                Archived
              </button>
            </div>
          </div>

          {categories.length > 2 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`min-h-[44px] shrink-0 rounded-lg px-3.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    category === cat
                      ? 'bg-[#0F172A] text-white dark:bg-emerald-600 dark:text-white'
                      : 'border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A] dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-5 py-10 text-center text-sm text-[#64748B] dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-400">
              {showArchived
                ? 'No archived products found.'
                : 'No products match your search.'}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]">
              {/* Desktop Table Header */}
              <div className="hidden grid-cols-[minmax(0,2fr)_minmax(6.5rem,1fr)_minmax(6.5rem,1fr)_minmax(5.5rem,0.85fr)_1.25rem] items-center gap-4 border-b border-[#E2E8F0] bg-slate-50/70 px-5 py-3 text-xs font-medium text-[#64748B] lg:grid dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <div className="min-w-0">Product</div>
                <div className="text-right whitespace-nowrap">Cost</div>
                <div className="text-right whitespace-nowrap">Price</div>
                <div className="text-right whitespace-nowrap">Stock</div>
                <div />
              </div>

              <ul className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
                {filtered.map((p) => {
                  const unitProfit = p.priceKobo - p.costKobo;
                  const out = p.stock === 0;
                  const low = !out && p.stock <= p.lowStockLevel;
                  return (
                    <li key={p.id}>
                      <Link
                        to={`/products/${p.id}`}
                        className="grid min-h-[68px] grid-cols-1 items-center gap-2 px-4 py-3.5 transition-colors duration-150 hover:bg-slate-50 sm:px-5 lg:grid-cols-[minmax(0,2fr)_minmax(6.5rem,1fr)_minmax(6.5rem,1fr)_minmax(5.5rem,0.85fr)_1.25rem] lg:gap-4 dark:hover:bg-slate-800/60"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-semibold text-[#0F172A] dark:text-slate-100">
                              {p.name}
                            </p>
                            <p className="mt-0.5 text-xs text-[#64748B] tabular-nums dark:text-slate-400">
                              {p.category} · Margin {formatNairaExact(unitProfit)}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#0F172A] lg:hidden dark:text-slate-100">
                            {formatNairaExact(p.priceKobo)}
                          </span>
                        </div>

                        <div className="hidden text-right font-mono text-sm tabular-nums text-[#64748B] whitespace-nowrap lg:block dark:text-slate-400">
                          {formatNairaExact(p.costKobo)}
                        </div>

                        <div className="hidden text-right font-mono text-sm font-semibold tabular-nums text-[#0F172A] whitespace-nowrap lg:block dark:text-slate-100">
                          {formatNairaExact(p.priceKobo)}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs lg:justify-end lg:text-right lg:text-sm">
                          <span className="text-[#64748B] lg:hidden dark:text-slate-400">
                            Cost {formatNairaExact(p.costKobo)}
                          </span>
                          <span
                            className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                              out
                                ? 'text-[#B91C1C] dark:text-red-400'
                                : low
                                ? 'text-[#B45309] dark:text-amber-400'
                                : 'text-[#047857] dark:text-emerald-400'
                            }`}
                          >
                            {out ? 'Out of stock' : `${p.stock} left`}
                          </span>
                        </div>

                        <div className="hidden justify-end lg:flex">
                          <ChevronRight className="h-4 w-4 text-[#94A3B8]" />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      <ExcelExportSheet
        open={excelOpen}
        title="Export products to Excel"
        description={`Exports the ${filtered.length} product(s) matching your current filter (${filterSummary}) with Naira formatting, a Summary sheet, and a category stock value chart.`}
        builder={(onProgress) =>
          prepareProductsExcelFile(filtered, filterSummary, undefined, onProgress)
        }
        onClose={() => setExcelOpen(false)}
      />
      <ExcelImportSheet open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
