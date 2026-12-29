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
import { Stamp, SignatureMark, ReceiptBarcode, TearLine, TapeStrip } from '../components/PaperMarks';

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
      <div className="mx-auto max-w-md">
        <div className="paper-sheet h-96 opacity-50" />
      </div>
    );
  }

  const { sale, shopName } = data;
  if (!sale) {
    return (
      <div className="mx-auto max-w-md space-y-5">
        <Link
          to="/sales"
          className="inline-flex min-h-[40px] items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[var(--ink)] underline underline-offset-4"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Sales
        </Link>
        <div className="paper-sheet p-8 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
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

  const receiptCode = `KL-${String(sale.id).padStart(5, '0')}`;

  return (
    <div className="mx-auto min-w-0 max-w-md space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/sales"
          className="inline-flex min-h-[40px] items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[var(--ink)] underline underline-offset-4 whitespace-nowrap"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="ink-btn inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[2px] px-4 text-xs uppercase whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>

          {!sale.voided && (
            <button
              type="button"
              onClick={() => setVoidOpen(true)}
              className="paper-btn inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
            >
              <Ban className="h-3.5 w-3.5" />
              Void
            </button>
          )}
        </div>
      </div>

      {/* CENTERPIECE THERMAL PRINTED RECEIPT */}
      <div className="relative mx-auto max-w-full px-0.5 transition-transform duration-200 -rotate-[0.25deg] sm:hover:rotate-0 print:rotate-0">
        <TapeStrip className="z-10 -mb-[14px]" />
        <article className="receipt-slip print-receipt px-3.5 py-5 sm:px-6 sm:py-6">
          <header className="text-center">
            <p className="ink-print receipt-meta font-semibold uppercase tracking-[0.2em] text-[var(--ink-muted)]">
              *** CUSTOMER RECEIPT ***
            </p>
            <h1 className="ink-print mt-1 break-words text-base font-bold uppercase tracking-tight text-[var(--ink)] sm:text-lg">
              {shopName}
            </h1>
            <p className="mt-1 ink-print text-[10.5px] text-[var(--ink-muted)]">
              RCPT #{sale.id} · {formatDateTime(sale.createdAt)}
            </p>
            <p className="mt-0.5 ink-print text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--ink)]">
              PAYMENT: {formatPaymentMethod(sale.paymentMethod)}
            </p>

          <div className="mt-4 flex justify-center">
            {sale.voided ? (
              <Stamp variant="outline" tilt="left" size="md">
                VOIDED
              </Stamp>
            ) : (
              <Stamp variant="outline" tilt="right" size="md">
                PAID · {formatPaymentMethod(sale.paymentMethod)}
              </Stamp>
            )}
          </div>
        </header>

        <TearLine label="ITEMS" className="my-5" />

        <ul className="divide-y divide-dotted divide-[var(--ink)]">
          {sale.items.map((item) => (
            <li
              key={item.id}
              className="flex items-start justify-between gap-4 py-3 text-sm"
            >
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-[var(--ink)]">
                  {item.name}
                </p>
                <p className="mt-0.5 money text-[11px] text-[var(--ink-muted)]">
                  {item.qty} × {formatNairaExact(item.priceKobo)}
                </p>
              </div>
              <span className="shrink-0 money text-sm font-bold text-[var(--ink)]">
                {formatNairaExact(item.priceKobo * item.qty)}
              </span>
            </li>
          ))}
        </ul>

        <div className="double-rule mt-3 space-y-2 pt-4 font-mono text-xs">
          <div className="flex items-baseline justify-between gap-4 text-[var(--ink-muted)]">
            <span className="uppercase">Subtotal</span>
            <span className="shrink-0 money">
              {formatNairaExact(sale.subtotalKobo)}
            </span>
          </div>
          {sale.discountKobo > 0 && (
            <div className="flex items-baseline justify-between gap-4 text-[var(--ink)]">
              <span className="uppercase">Discount</span>
              <span className="shrink-0 money">
                -{formatNairaExact(sale.discountKobo)}
              </span>
            </div>
          )}
          <div className="dotted-rule pt-2.5 flex items-baseline justify-between gap-2 text-[var(--ink)]">
            <span className="text-xs font-bold uppercase tracking-[0.08em] sm:text-sm">Total</span>
            <span
              className={`shrink-0 stat-money font-bold ${
                sale.voided ? 'line-through text-[var(--ink-muted)]' : ''
              }`}
            >
              {formatNairaExact(sale.totalKobo)}
            </span>
          </div>
        </div>

        {/* Owner-only profit strip hidden when printing for customer */}
        <div className="no-print mt-5 flex flex-wrap items-center justify-between gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 font-mono text-[11px]">
          <span className="text-[var(--ink-muted)]">
            COST {formatNairaExact(sale.costTotalKobo)}
          </span>
          <span className="font-bold text-[var(--ink)]">
            {sale.voided ? 'EXCLUDED' : `PROFIT ${formatNairaExact(sale.profitKobo)}`}
          </span>
        </div>

        <SignatureMark
          label="Cashier / Authorized"
          name={shopName}
          className="mt-6"
        />

          <div className="paper-crease my-5" aria-hidden="true" />

          <TearLine className="mb-5" />

          <ReceiptBarcode code={receiptCode} />

          <p className="mt-4 text-center ink-print text-[11px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
            Thank you for your patronage.
          </p>
        </article>
      </div>

      <div className="no-print flex justify-center">
        <Link
          to="/sell"
          className="ink-btn inline-flex min-h-[46px] items-center rounded-[2px] px-6 text-xs uppercase tracking-[0.08em]"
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
          className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
        >
          Reason (optional)
        </label>
        <input
          id="void-reason"
          type="text"
          value={voidReason}
          onChange={(e) => setVoidReason(e.target.value)}
          placeholder="e.g. Wrong item rung up, cancelled"
          className="paper-input mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
        />
      </ConfirmDialog>
    </div>
  );
}
