import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, ReceiptText, FileSpreadsheet } from 'lucide-react';
import { type PaymentMethod } from '../db/schema';
import { formatPaymentMethod, listSalesWithItems } from '../services/sales';
import {
  formatDateHeading,
  formatTime,
  getLocalDateKey,
  getLocalDayBounds,
} from '../services/dates';
import { formatNairaExact } from '../services/money';
import { prepareSalesExcelFile } from '../services/excelExport';
import { EmptyState } from '../components/EmptyState';
import { ExcelExportSheet } from '../components/ExcelExportSheet';
import { Stamp } from '../components/PaperMarks';

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  d.setDate(d.getDate() + deltaDays);
  return getLocalDateKey(d.getTime());
}

export function Sales() {
  const [searchParams, setSearchParams] = useSearchParams();
  const todayKey = getLocalDateKey();
  const urlDate = searchParams.get('date');
  const [dateMode, setDateMode] = useState<'today' | 'all' | 'custom'>(() => {
    if (urlDate === 'today') return 'today';
    if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) return 'custom';
    return 'all';
  });
  const [customDate, setCustomDate] = useState(() =>
    urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate) ? urlDate : todayKey
  );
  const [paymentFilter, setPaymentFilter] = useState<PaymentMethod | 'all'>('all');
  const [excelOpen, setExcelOpen] = useState(false);

  useEffect(() => {
    if (!urlDate) return;
    if (urlDate === 'today') {
      setDateMode('today');
    } else if (/^\d{4}-\d{2}-\d{2}$/.test(urlDate)) {
      setDateMode('custom');
      setCustomDate(urlDate);
    }
  }, [urlDate]);

  const activeDayKey = dateMode === 'today' ? todayKey : dateMode === 'custom' ? customDate : null;

  function stepDay(delta: number) {
    const next = shiftDateKey(activeDayKey ?? todayKey, delta);
    setDateMode(next === todayKey ? 'today' : 'custom');
    setCustomDate(next);
    setSearchParams(next === todayKey ? { date: 'today' } : { date: next }, { replace: true });
  }

  function clearFilters() {
    setDateMode('all');
    setPaymentFilter('all');
    setSearchParams({}, { replace: true });
  }

  const sales = useLiveQuery(async () => {
    const activeDate =
      dateMode === 'today' ? todayKey : dateMode === 'custom' ? customDate : null;
    const bounds = activeDate ? getLocalDayBounds(activeDate) : undefined;
    return listSalesWithItems({
      start: bounds?.start,
      end: bounds?.end,
      paymentMethod: paymentFilter,
    });
  }, [dateMode, customDate, paymentFilter, todayKey]);

  if (!sales) {
    return <div className="paper-sheet h-64 opacity-50" />;
  }

  const activeSales = sales.filter((s) => !s.voided);
  const totalRevenueKobo = activeSales.reduce((sum, s) => sum + s.totalKobo, 0);
  const totalProfitKobo = activeSales.reduce((sum, s) => sum + s.profitKobo, 0);

  const filterSummary = [
    dateMode === 'all'
      ? 'All dates'
      : dateMode === 'today'
      ? `Today (${todayKey})`
      : customDate,
    paymentFilter === 'all' ? 'All payments' : formatPaymentMethod(paymentFilter),
  ].join(' · ');

  const groups = new Map<string, typeof sales>();
  for (const sale of sales) {
    const key = getLocalDateKey(sale.createdAt);
    const list = groups.get(key) ?? [];
    list.push(sale);
    groups.set(key, list);
  }
  const orderedKeys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));

  return (
    <div className="fade-lift min-w-0 space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-2.5 pb-2.5 border-b-[1.5px] border-dotted border-[var(--ink)]">
        <div className="min-w-0">
          <h1 className="page-title text-[var(--ink)]">
            Sales Receipts
          </h1>
          <p className="mt-0.5 font-mono text-[10.5px] uppercase tracking-[0.05em] text-[var(--ink-muted)]">
            Voided slips excluded from totals
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setExcelOpen(true)}
            className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-2.5 text-[11px] uppercase whitespace-nowrap sm:px-3.5 sm:text-xs"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export
          </button>
          <Link
            to="/sell"
            className="ink-btn inline-flex min-h-[40px] shrink-0 items-center rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap sm:px-4 sm:text-xs"
          >
            Record sale
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="no-scrollbar flex max-w-full items-center overflow-x-auto border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
            {(
              [
                { key: 'all', label: 'All dates' },
                { key: 'today', label: 'Today' },
                { key: 'custom', label: 'Pick date' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => {
                  setDateMode(opt.key);
                  if (opt.key === 'all') setSearchParams({}, { replace: true });
                  else if (opt.key === 'today') setSearchParams({ date: 'today' }, { replace: true });
                  else setSearchParams({ date: customDate }, { replace: true });
                }}
                className={`pressable min-h-[42px] shrink-0 border-r border-[var(--ink)] px-3 font-mono text-xs uppercase whitespace-nowrap last:border-r-0 ${
                  dateMode === opt.key
                    ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                    : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {activeDayKey && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stepDay(-1)}
                aria-label="Previous day"
                className="paper-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              {dateMode === 'custom' && (
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCustomDate(next);
                    if (/^\d{4}-\d{2}-\d{2}$/.test(next)) {
                      setSearchParams({ date: next }, { replace: true });
                    }
                  }}
                  aria-label="Filter by date"
                  className="paper-input min-h-[44px] max-w-full px-3 font-mono text-base sm:text-xs"
                />
              )}
              <button
                type="button"
                onClick={() => stepDay(1)}
                disabled={activeDayKey >= todayKey}
                aria-label="Next day"
                className="paper-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] disabled:opacity-35"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        <div className="no-scrollbar flex max-w-full items-center overflow-x-auto border-[1.5px] border-[var(--ink)] bg-[var(--paper)]">
          {(['all', 'cash', 'transfer', 'pos'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPaymentFilter(m)}
              className={`min-h-[42px] shrink-0 border-r border-[var(--ink)] px-3 font-mono text-xs uppercase whitespace-nowrap last:border-r-0 ${
                paymentFilter === m
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`}
            >
              {m === 'all' ? 'All' : formatPaymentMethod(m)}
            </button>
          ))}
        </div>
      </div>

      {/* Summary strip */}
      {sales.length > 0 && (
        <div className="paper-sheet-sm grid grid-cols-1 gap-3 p-3.5 min-[380px]:grid-cols-3 sm:gap-4 sm:p-4">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Slips
            </p>
            <p className="mt-0.5 stat-money font-bold text-[var(--ink)]">
              {activeSales.length}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Total sales
            </p>
            <p className="mt-0.5 stat-money font-bold text-[var(--ink)]">
              {formatNairaExact(totalRevenueKobo)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Profit
            </p>
            <p className="mt-0.5 stat-money font-bold text-[var(--ink)]">
              {formatNairaExact(totalProfitKobo)}
            </p>
          </div>
        </div>
      )}

      {sales.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={<ReceiptText className="h-5 w-5" />}
            title="No sales found"
            description={
              dateMode === 'all' && paymentFilter === 'all'
                ? 'Recorded sales will appear here so you can inspect totals, print receipts, or void mistakes.'
                : 'Try switching the date or payment method filter.'
            }
            actionLabel={
              dateMode === 'all' && paymentFilter === 'all' ? 'Record sale' : undefined
            }
            actionTo="/sell"
          />
          {(dateMode !== 'all' || paymentFilter !== 'all') && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={clearFilters}
                className="paper-btn min-h-[44px] rounded-[2px] px-4 text-xs uppercase"
              >
                Show all sales
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {orderedKeys.map((dateKey) => (
            <section key={dateKey} className="min-w-0 space-y-2">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--ink)]">
                *** {formatDateHeading(dateKey)} · {dateKey} ***
              </h2>
              <div className="paper-sheet overflow-hidden">
                <ul className="divide-y divide-dotted divide-[var(--ink)]">
                  {groups.get(dateKey)!.map((sale) => {
                    const itemCount = sale.items.reduce((sum, i) => sum + i.qty, 0);
                    return (
                      <li key={sale.id} className={sale.voided ? 'hatch-bg' : ''}>
                        <Link
                          to={`/sales/${sale.id}`}
                          className="flex min-h-[60px] items-center justify-between gap-2.5 px-3 py-3 transition-colors hover:bg-[var(--paper-alt)] sm:px-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-mono text-xs font-bold uppercase text-[var(--ink)] sm:text-sm">
                                Receipt #{sale.id}
                              </p>
                              {sale.voided && (
                                <Stamp variant="dashed" tilt="left">
                                  VOIDED
                                </Stamp>
                              )}
                            </div>
                            <p className="mt-0.5 truncate font-mono text-[10px] text-[var(--ink-muted)] sm:text-[11px]">
                              {formatTime(sale.createdAt)} ·{' '}
                              {formatPaymentMethod(sale.paymentMethod)} · {itemCount}{' '}
                              {itemCount === 1 ? 'item' : 'items'}
                              {sale.discountKobo > 0
                                ? ` · Disc ${formatNairaExact(sale.discountKobo)}`
                                : ''}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 text-right sm:gap-2.5">
                            <div>
                              <p
                                className={`money text-xs font-bold whitespace-nowrap sm:text-sm ${
                                  sale.voided
                                    ? 'line-through text-[var(--ink-muted)]'
                                    : 'text-[var(--ink)]'
                                }`}
                              >
                                {formatNairaExact(sale.totalKobo)}
                              </p>
                              {!sale.voided && (
                                <p className="mt-0.5 money text-[10px] text-[var(--ink-muted)] whitespace-nowrap sm:text-[11px]">
                                  +{formatNairaExact(sale.profitKobo)}
                                </p>
                              )}
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </section>
          ))}
        </div>
      )}

      <ExcelExportSheet
        open={excelOpen}
        title="Export sales to Excel"
        description={`Exports the ${sales.length} sale(s) matching your current filter (${filterSummary}). Voided sales are clearly marked and excluded from totals.`}
        builder={(onProgress) =>
          prepareSalesExcelFile(sales, filterSummary, undefined, onProgress)
        }
        onClose={() => setExcelOpen(false)}
      />
    </div>
  );
}
