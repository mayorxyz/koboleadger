import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { Plus, Search, Package, ChevronRight, FileSpreadsheet, Upload, X } from 'lucide-react';
import { db } from '../db/schema';
import { formatNairaExact } from '../services/money';
import { prepareProductsExcelFile } from '../services/excelExport';
import { EmptyState } from '../components/EmptyState';
import { ExcelExportSheet } from '../components/ExcelExportSheet';
import { ExcelImportSheet } from '../components/ExcelImportSheet';
import { Stamp } from '../components/PaperMarks';

type StockFilter = 'all' | 'low' | 'out';
type SortOption = 'name' | 'stock-asc' | 'price-desc' | 'profit-desc';

export function Products() {
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [showArchived, setShowArchived] = useState(false);
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('name');
  const [excelOpen, setExcelOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      if (e.key === '/' && !inField) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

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
    const list = products.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (showArchived && !p.archived) return false;
      if (category !== 'All' && p.category !== category) return false;
      if (stockFilter === 'out' && p.stock !== 0) return false;
      if (stockFilter === 'low' && (p.stock === 0 || p.stock > p.lowStockLevel)) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
      );
    });
    return list.sort((a, b) => {
      if (sortBy === 'stock-asc') return a.stock - b.stock || a.name.localeCompare(b.name);
      if (sortBy === 'price-desc') return b.priceKobo - a.priceKobo || a.name.localeCompare(b.name);
      if (sortBy === 'profit-desc') {
        return b.priceKobo - b.costKobo - (a.priceKobo - a.costKobo) || a.name.localeCompare(b.name);
      }
      return a.name.localeCompare(b.name);
    });
  }, [products, query, category, showArchived, stockFilter, sortBy]);

  if (!products) {
    return <div className="paper-sheet h-64 opacity-50" />;
  }

  const filterSummary = [
    showArchived ? 'Archived' : 'Active',
    category !== 'All' ? `Category: ${category}` : 'All categories',
    stockFilter === 'low' ? 'Low stock' : stockFilter === 'out' ? 'Out of stock' : null,
    query.trim() ? `Search: "${query.trim()}"` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="fade-lift min-w-0 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2.5 pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
        <div className="min-w-0">
          <h1 className="page-title text-[var(--ink)]">
            Products Ledger
          </h1>
          <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--ink-muted)]">
            {products.filter((p) => !p.archived).length} active ·{' '}
            {products.filter((p) => p.archived).length} archived
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-2.5 text-[11px] uppercase whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </button>
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => setExcelOpen(true)}
              className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-2.5 text-[11px] uppercase whitespace-nowrap sm:px-3.5 sm:text-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export
            </button>
          )}
          <Link
            to="/products/new"
            className="ink-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap sm:px-4 sm:text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </Link>
        </div>
      </div>

      {products.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={<Package className="h-5 w-5" />}
            title="No products yet"
            description="Add what you sell with cost price, selling price, current stock, and low-stock alert level — or import many items at once from Excel."
            actionLabel="Add first product"
            actionTo="/products/new"
          />
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="paper-btn inline-flex min-h-[44px] items-center gap-2 rounded-[2px] px-4 text-xs uppercase"
            >
              <Upload className="h-3.5 w-3.5" />
              Import products from Excel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:gap-3">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink)]" />
              <input
                ref={searchRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setQuery('');
                }}
                placeholder="Search products..."
                className="paper-input min-h-[44px] w-full pr-10 pl-10 text-base sm:text-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    searchRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center text-[var(--ink)] hover:bg-[var(--paper-alt)]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center self-start border-[1.5px] border-[var(--ink)] bg-[var(--paper)] sm:self-auto">
              <button
                type="button"
                onClick={() => setShowArchived(false)}
                className={`pressable min-h-[42px] border-r border-[var(--ink)] px-3.5 font-mono text-xs uppercase whitespace-nowrap ${
                  !showArchived
                    ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                    : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                onClick={() => setShowArchived(true)}
                className={`pressable min-h-[42px] px-3.5 font-mono text-xs uppercase whitespace-nowrap ${
                  showArchived
                    ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                    : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                }`}
              >
                Archived
              </button>
            </div>
          </div>

          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5">
            <div className="no-scrollbar flex max-w-full items-center overflow-x-auto border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
              {(
                [
                  { key: 'all', label: 'All stock' },
                  { key: 'low', label: 'Low stock' },
                  { key: 'out', label: 'Out' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStockFilter(opt.key)}
                  className={`pressable min-h-[38px] flex-1 shrink-0 border-r border-[var(--ink)] px-2.5 font-mono text-[10.5px] uppercase whitespace-nowrap last:border-r-0 sm:flex-none sm:px-3 sm:text-[11px] ${
                    stockFilter === opt.key
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label className="flex items-center justify-between gap-2 font-mono text-[10.5px] uppercase text-[var(--ink-muted)] sm:justify-end sm:text-[11px]">
              <span className="whitespace-nowrap">Sort</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="paper-input paper-select min-h-[38px] flex-1 px-2.5 font-mono text-base sm:flex-none sm:text-xs"
              >
                <option value="name">Name (A–Z)</option>
                <option value="stock-asc">Lowest stock</option>
                <option value="price-desc">Highest price</option>
                <option value="profit-desc">Highest profit</option>
              </select>
            </label>
          </div>

          {categories.length > 2 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`pressable min-h-[44px] shrink-0 rounded-[2px] border-[1.5px] border-[var(--ink)] px-3.5 font-mono text-xs uppercase whitespace-nowrap ${
                    category === cat
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="paper-sheet px-5 py-10 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
              {showArchived
                ? 'No archived products found.'
                : 'No products match your search.'}
            </div>
          ) : (
            <div className="paper-sheet overflow-hidden">
              {/* Desktop Table Header */}
              <div className="hidden grid-cols-[minmax(0,2fr)_5.25rem_5.25rem_4.75rem_1rem] items-center gap-3 border-b-[1.5px] border-[var(--ink)] bg-[var(--paper-alt)] px-4 py-2.5 font-mono text-[10.5px] font-bold uppercase tracking-[0.06em] text-[var(--ink)] lg:grid">
                <div className="min-w-0">Item</div>
                <div className="text-right whitespace-nowrap">Cost</div>
                <div className="text-right whitespace-nowrap">Price</div>
                <div className="text-right whitespace-nowrap">Stock</div>
                <div />
              </div>

              <ul className="divide-y divide-dotted divide-[var(--ink)]">
                {filtered.map((p) => {
                  const unitProfit = p.priceKobo - p.costKobo;
                  const out = p.stock === 0;
                  const low = !out && p.stock <= p.lowStockLevel;
                  return (
                    <li key={p.id}>
                      <Link
                        to={`/products/${p.id}`}
                        className="grid min-h-[60px] grid-cols-1 items-center gap-1.5 px-3 py-3 transition-colors hover:bg-[var(--paper-alt)] sm:px-4 lg:grid-cols-[minmax(0,2fr)_5.25rem_5.25rem_4.75rem_1rem] lg:gap-3"
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13.5px] font-semibold text-[var(--ink)] sm:text-sm">
                              {p.name}
                            </p>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--ink-muted)] sm:text-[10.5px]">
                              {p.category} · Margin {formatNairaExact(unitProfit)}
                            </p>
                          </div>
                          <span className="shrink-0 money text-xs font-bold text-[var(--ink)] whitespace-nowrap lg:hidden sm:text-sm">
                            {formatNairaExact(p.priceKobo)}
                          </span>
                        </div>

                        <div className="hidden text-right money text-[11.5px] text-[var(--ink-muted)] whitespace-nowrap lg:block">
                          {formatNairaExact(p.costKobo)}
                        </div>

                        <div className="hidden text-right money text-xs font-bold text-[var(--ink)] whitespace-nowrap lg:block">
                          {formatNairaExact(p.priceKobo)}
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs lg:justify-end lg:text-right">
                          <span className="font-mono text-[10.5px] text-[var(--ink-muted)] lg:hidden whitespace-nowrap">
                            Cost {formatNairaExact(p.costKobo)}
                          </span>
                          {out ? (
                            <Stamp variant="solid">OUT</Stamp>
                          ) : low ? (
                            <Stamp variant="dashed">{p.stock} LEFT</Stamp>
                          ) : (
                            <span className="money text-[11px] font-semibold text-[var(--ink)] whitespace-nowrap">
                              {p.stock} left
                            </span>
                          )}
                        </div>

                        <div className="hidden justify-end lg:flex">
                          <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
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
