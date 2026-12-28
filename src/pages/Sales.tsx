import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, ReceiptText, FileSpreadsheet } from 'lucide-react';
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

export function Sales() {
  const todayKey = getLocalDateKey();
  const [dateMode, setDateMode] = useState<'today' | 'all' | 'custom'>('all');
  const [customDate, setCustomDate] = useState(todayKey);
  const [paymentFilter, setPaymentFilter] = useState<PaymentMethod | 'all'>('all');
  const [excelOpen, setExcelOpen] = useState(false);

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
    return (
      <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]" />
    );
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

  // Group sales by local calendar date
  const groups = new Map<string, typeof sales>();
  for (const sale of sales) {
    const key = getLocalDateKey(sale.createdAt);
    const list = groups.get(key) ?? [];
    list.push(sale);
    groups.set(key, list);
  }
  const orderedKeys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));

  return (
    <div className="min-w-0 space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl dark:text-[#F1F5F9]">
            Sales
          </h1>
          <p className="mt-0.5 text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
            Dates follow this device’s local timezone.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExcelOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap sm:text-sm dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-[#34D399]" />
            Export
          </button>
          <Link
            to="/sell"
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-lg bg-[#065F46] px-4 py-2 text-xs font-medium text-white transition-colors duration-150 hover:bg-[#047857] whitespace-nowrap sm:text-sm dark:bg-[#059669] dark:hover:bg-[#10B981]"
          >
            New sale
          </Link>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]">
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
                onClick={() => setDateMode(opt.key)}
                className={`min-h-[40px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                  dateMode === opt.key
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                    : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {dateMode === 'custom' && (
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              aria-label="Filter by date"
              className="min-h-[44px] max-w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-base font-medium text-[#0F172A] focus:border-[#065F46] focus:outline-none sm:text-xs dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:focus:border-[#34D399]"
            />
          )}
        </div>

        <div className="no-scrollbar flex max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-[#1E293B]">
          {(['all', 'cash', 'transfer', 'pos'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPaymentFilter(m)}
              className={`min-h-[40px] shrink-0 rounded-md px-3 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                paymentFilter === m
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-[#0F172A] dark:text-[#F1F5F9]'
                  : 'text-[#475569] hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]'
              }`}
            >
              {m === 'all' ? 'All' : formatPaymentMethod(m)}
            </button>
          ))}
        </div>
      </div>

      {/* Summary strip */}
      {sales.length > 0 && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4 sm:grid-cols-3 sm:gap-4 sm:p-5 dark:border-[#1E293B] dark:bg-[#111827]">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Completed
            </p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
              {activeSales.length}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Total sales
            </p>
            <p className="mt-1 break-words font-mono text-lg font-semibold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
              {formatNairaExact(totalRevenueKobo)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Profit
            </p>
            <p
              className={`mt-1 break-words font-mono text-lg font-semibold tabular-nums ${
                totalProfitKobo < 0
                  ? 'text-[#B91C1C] dark:text-[#F87171]'
                  : 'text-[#047857] dark:text-[#34D399]'
              }`}
            >
              {formatNairaExact(totalProfitKobo)}
            </p>
          </div>
        </div>
      )}

      {sales.length === 0 ? (
        <EmptyState
          icon={<ReceiptText className="h-6 w-6" />}
          title="No sales found"
          description={
            dateMode === 'all' && paymentFilter === 'all'
              ? 'Recorded sales will appear here so you can inspect totals, print receipts, or void mistakes.'
              : 'Try switching the date or payment method filter.'
          }
          actionLabel={
            dateMode === 'all' && paymentFilter === 'all' ? 'Make a sale' : undefined
          }
          actionTo="/sell"
        />
      ) : (
        <div className="space-y-5">
          {orderedKeys.map((dateKey) => (
            <section key={dateKey} className="min-w-0 space-y-2">
              <h2 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">
                {formatDateHeading(dateKey)} · {dateKey}
              </h2>
              <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]">
                <ul className="divide-y divide-[#F1F5F9] dark:divide-[#1E293B]">
                  {groups.get(dateKey)!.map((sale) => {
                    const itemCount = sale.items.reduce((sum, i) => sum + i.qty, 0);
                    return (
                      <li key={sale.id}>
                        <Link
                          to={`/sales/${sale.id}`}
                          className="flex min-h-[68px] items-center justify-between gap-3 px-4 py-3.5 transition-colors duration-150 hover:bg-slate-50/80 sm:px-5 dark:hover:bg-[#1E293B]/50"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="break-words text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                              Sale #{sale.id}
                              {sale.voided && (
                                <span className="ml-2 font-medium text-[#B91C1C] dark:text-[#F87171]">
                                  · Voided
                                </span>
                              )}
                            </p>
                            <p className="mt-1 break-words text-xs leading-relaxed text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                              {formatTime(sale.createdAt)} ·{' '}
                              {formatPaymentMethod(sale.paymentMethod)} · {itemCount}{' '}
                              {itemCount === 1 ? 'item' : 'items'}
                              {sale.discountKobo > 0
                                ? ` · Discount ${formatNairaExact(sale.discountKobo)}`
                                : ''}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2 text-right sm:gap-3">
                            <div>
                              <p
                                className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${
                                  sale.voided
                                    ? 'line-through text-[#94A3B8] dark:text-[#64748B]'
                                    : 'text-[#0F172A] dark:text-[#F1F5F9]'
                                }`}
                              >
                                {formatNairaExact(sale.totalKobo)}
                              </p>
                              {!sale.voided && (
                                <p
                                  className={`mt-0.5 font-mono text-xs tabular-nums whitespace-nowrap ${
                                    sale.profitKobo < 0
                                      ? 'text-[#B91C1C] dark:text-[#F87171]'
                                      : 'text-[#047857] dark:text-[#34D399]'
                                  }`}
                                >
                                  +{formatNairaExact(sale.profitKobo)}
                                </p>
                              )}
                            </div>
                            <ChevronRight className="h-4 w-4 text-[#94A3B8] dark:text-[#64748B]" />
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
