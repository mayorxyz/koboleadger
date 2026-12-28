import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Printer, Ban } from 'lucide-react';
import { db, SETTING_KEYS } from '../db/schema';
import { formatPaymentMethod, getSaleWithItems, voidSale } from '../services/sales';
import { formatNairaExact } from '../services/money';
import { formatDateTime } from '../services/dates';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';

export function SaleDetail() {
  const { id } = useParams<{ id: string }>();
  const saleId = Number(id);
  const { showToast } = useToast();

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  const data = useLiveQuery(async () => {
    if (!Number.isFinite(saleId)) return { sale: null, shopName: 'KoboLedger' };
    const [sale, shopSetting] = await Promise.all([
      getSaleWithItems(saleId),
      db.settings.get(SETTING_KEYS.SHOP_NAME),
    ]);
    return {
      sale,
      shopName: shopSetting?.value?.trim() || 'KoboLedger',
    };
  }, [saleId]);

  if (!data) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]" />
      </div>
    );
  }

  const { sale, shopName } = data;
  if (!sale) {
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Link
          to="/sales"
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-[#475569] transition-colors hover:text-[#0F172A] dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Sales
        </Link>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#94A3B8]">
          Sale not found.
        </div>
      </div>
    );
  }

  async function handleVoid() {
    setVoiding(true);
    try {
      await voidSale(saleId, voidReason);
      setVoidOpen(false);
      setVoidReason('');
      showToast(`Sale #${saleId} voided and stock returned.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not void sale.', 'error');
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="mx-auto min-w-0 max-w-2xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/sales"
          className="inline-flex min-h-[42px] items-center gap-1.5 text-sm font-medium text-[#475569] transition-colors hover:text-[#0F172A] whitespace-nowrap dark:text-[#CBD5E1] dark:hover:text-[#F1F5F9]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Sales
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-xs font-medium text-[#0F172A] transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-[#334155] dark:bg-[#111827] dark:text-[#F1F5F9] dark:hover:bg-[#1E293B]"
          >
            <Printer className="h-3.5 w-3.5" />
            Print receipt
          </button>

          {!sale.voided && (
            <button
              type="button"
              onClick={() => setVoidOpen(true)}
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-medium text-[#B91C1C] transition-colors hover:bg-red-50 whitespace-nowrap dark:border-red-900/60 dark:bg-[#111827] dark:text-[#F87171] dark:hover:bg-red-950/40"
            >
              <Ban className="h-3.5 w-3.5" />
              Void sale
            </button>
          )}
        </div>
      </div>

      {/* Receipt Surface */}
      <article className="print-receipt rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-7 dark:border-[#1E293B] dark:bg-[#111827]">
        <header className="border-b border-dashed border-[#CBD5E1] pb-5 text-center dark:border-[#334155]">
          <h1 className="break-words text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F1F5F9]">
            {shopName}
          </h1>
          <p className="mt-1.5 break-words font-mono text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
            Receipt #{sale.id} · {formatDateTime(sale.createdAt)}
          </p>
          <p className="mt-1 text-xs font-medium text-[#475569] dark:text-[#CBD5E1]">
            {formatPaymentMethod(sale.paymentMethod)}
            {sale.voided ? ' · Voided (stock restored)' : ' · Completed'}
          </p>
        </header>

        <ul className="divide-y divide-[#F1F5F9] py-2 dark:divide-[#1E293B]">
          {sale.items.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-4 py-3.5 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="break-words font-medium text-[#0F172A] dark:text-[#F1F5F9]">
                  {item.name}
                </p>
                <p className="mt-1 font-mono text-xs text-[#64748B] tabular-nums dark:text-[#94A3B8]">
                  {item.qty} × {formatNairaExact(item.priceKobo)}
                </p>
              </div>
              <span className="shrink-0 font-mono font-semibold tabular-nums text-[#0F172A] dark:text-[#F1F5F9]">
                {formatNairaExact(item.priceKobo * item.qty)}
              </span>
            </li>
          ))}
        </ul>

        <div className="space-y-2.5 border-t border-dashed border-[#CBD5E1] pt-5 text-sm dark:border-[#334155]">
          <div className="flex items-baseline justify-between gap-4 text-[#475569] dark:text-[#CBD5E1]">
            <span>Subtotal</span>
            <span className="shrink-0 font-mono tabular-nums">
              {formatNairaExact(sale.subtotalKobo)}
            </span>
          </div>
          {sale.discountKobo > 0 && (
            <div className="flex items-baseline justify-between gap-4 text-[#B45309] dark:text-[#FBBF24]">
              <span>Discount</span>
              <span className="shrink-0 font-mono tabular-nums">
                -{formatNairaExact(sale.discountKobo)}
              </span>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-4 pt-1 text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
            <span>Total</span>
            <span
              className={`shrink-0 font-mono tabular-nums ${
                sale.voided ? 'line-through text-[#94A3B8] dark:text-[#64748B]' : ''
              }`}
            >
              {formatNairaExact(sale.totalKobo)}
            </span>
          </div>
        </div>

        {/* Owner-only profit summary hidden on printed customer receipt */}
        <div className="no-print mt-6 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-4 py-3 text-xs dark:bg-[#1E293B]/60">
          <span className="text-[#475569] tabular-nums dark:text-[#CBD5E1]">
            Cost of goods {formatNairaExact(sale.costTotalKobo)}
          </span>
          <span
            className={`font-mono font-semibold tabular-nums ${
              sale.voided
                ? 'text-[#64748B] dark:text-[#94A3B8]'
                : sale.profitKobo < 0
                ? 'text-[#B91C1C] dark:text-[#F87171]'
                : 'text-[#047857] dark:text-[#34D399]'
            }`}
          >
            {sale.voided ? 'Excluded from totals' : `Profit ${formatNairaExact(sale.profitKobo)}`}
          </span>
        </div>

        <p className="mt-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          Thank you for your patronage.
        </p>
      </article>

      <div className="no-print flex justify-center">
        <Link
          to="/sell"
          className="inline-flex min-h-[44px] items-center rounded-lg bg-[#065F46] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#047857] dark:bg-[#059669] dark:hover:bg-[#10B981]"
        >
          Start another sale
        </Link>
      </div>

      <ConfirmDialog
        open={voidOpen}
        title={`Void Sale #${sale.id}?`}
        description="This marks the sale as voided, removes it from totals and profit reports, and returns every sold item back to stock once."
        confirmLabel="Void sale"
        destructive
        busy={voiding}
        onConfirm={handleVoid}
        onCancel={() => setVoidOpen(false)}
      >
        <label
          htmlFor="void-reason"
          className="block text-xs font-medium text-[#475569] dark:text-[#CBD5E1]"
        >
          Reason (optional)
        </label>
        <input
          id="void-reason"
          type="text"
          value={voidReason}
          onChange={(e) => setVoidReason(e.target.value)}
          placeholder="e.g. Wrong item rung up, customer cancelled"
          className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none dark:border-[#334155] dark:bg-[#0F172A] dark:text-[#F1F5F9] dark:placeholder:text-[#64748B] dark:focus:border-[#34D399]"
        />
      </ConfirmDialog>
    </div>
  );
}
