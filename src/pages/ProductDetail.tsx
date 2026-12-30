import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Pencil,
  Archive,
  ArchiveRestore,
  AlertCircle,
  FileSpreadsheet,
} from 'lucide-react';
import { db } from '../db/schema';
import {
  adjustStock,
  computeWeightedAverageCostKobo,
  getProductMovements,
  restockProduct,
  setProductArchived,
} from '../services/stock';
import {
  formatNairaExact,
  koboToInputValue,
  parseNairaToKobo,
} from '../services/money';
import { formatDateTime } from '../services/dates';
import { prepareStockHistoryExcelFile } from '../services/excelExport';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExcelExportSheet } from '../components/ExcelExportSheet';
import { useToast } from '../components/Toast';
import { Stamp, TearLine } from '../components/PaperMarks';

export function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const productId = Number(id);
  const { showToast } = useToast();

  const [mode, setMode] = useState<'restock' | 'adjust'>('restock');
  const [restockQty, setRestockQty] = useState('');
  const [restockCostInput, setRestockCostInput] = useState('');
  const [restockResellPriceInput, setRestockResellPriceInput] = useState('');
  const [restockNote, setRestockNote] = useState('');
  const [adjustCount, setAdjustCount] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [excelOpen, setExcelOpen] = useState(false);

  const data = useLiveQuery(async () => {
    if (!Number.isFinite(productId)) return { product: null, movements: [] };
    const [product, movements] = await Promise.all([
      db.products.get(productId),
      getProductMovements(productId),
    ]);
    return { product: product ?? null, movements };
  }, [productId]);

  if (!data) {
    return <div className="paper-sheet h-64 opacity-50" />;
  }

  const { product, movements } = data;
  if (!product) {
    return (
      <div className="space-y-4">
        <Link
          to="/products"
          className="inline-flex min-h-[40px] items-center gap-1.5 font-mono text-xs uppercase text-[var(--ink)] underline underline-offset-4"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Products
        </Link>
        <div className="paper-sheet p-8 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
          Product not found.
        </div>
      </div>
    );
  }

  const unitProfit = product.priceKobo - product.costKobo;
  const out = product.stock === 0;
  const low = !out && product.stock <= product.lowStockLevel;
  const ledgerSum = movements.reduce((sum, m) => sum + m.change, 0);

  const parsedRestockQty = Number(restockQty);
  const parsedRestockCost =
    restockCostInput.trim() === ''
      ? product.costKobo
      : parseNairaToKobo(restockCostInput);
  const parsedResellPrice =
    restockResellPriceInput.trim() === ''
      ? undefined
      : parseNairaToKobo(restockResellPriceInput);
  const previewWeightedCost =
    Number.isInteger(parsedRestockQty) &&
    parsedRestockQty > 0 &&
    parsedRestockCost !== null &&
    parsedRestockCost !== product.costKobo
      ? computeWeightedAverageCostKobo(
          product.stock,
          product.costKobo,
          parsedRestockQty,
          parsedRestockCost
        )
      : null;

  async function handleRestock(e: FormEvent) {
    e.preventDefault();
    if (!product) return;
    setFormError(null);
    const qty = Number(restockQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError('Enter a whole number greater than 0 to add.');
      return;
    }
    if (parsedRestockCost === null) {
      setFormError('Enter a valid unit cost (e.g. 260 or 260.50).');
      return;
    }
    if (parsedResellPrice === null) {
      setFormError('Enter a valid resell price (e.g. 400 or 400.50).');
      return;
    }
    setSubmitting(true);
    try {
      await restockProduct(
        productId,
        qty,
        restockNote,
        db,
        parsedRestockCost,
        parsedResellPrice
      );
      setRestockQty('');
      setRestockCostInput('');
      setRestockResellPriceInput('');
      setRestockNote('');
      const updates: string[] = [];
      if (parsedRestockCost !== product.costKobo) updates.push('updated average cost');
      if (parsedResellPrice !== undefined && parsedResellPrice !== product.priceKobo) {
        updates.push('updated resell price');
      }
      showToast(
        updates.length > 0
          ? `Added ${qty} to stock and ${updates.join(' and ')}.`
          : `Added ${qty} to stock.`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not restock product.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdjust(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const count = Number(adjustCount);
    if (adjustCount.trim() === '' || !Number.isInteger(count) || count < 0) {
      setFormError('Enter the corrected whole-number count (0 or more).');
      return;
    }
    if (!adjustReason.trim()) {
      setFormError('Enter a reason for this stock correction.');
      return;
    }
    setSubmitting(true);
    try {
      await adjustStock(productId, count, adjustReason);
      setAdjustCount('');
      setAdjustReason('');
      showToast('Stock count updated.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not adjust stock.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleArchive() {
    if (!product) return;
    setSubmitting(true);
    try {
      await setProductArchived(productId, !product.archived);
      setConfirmArchiveOpen(false);
      showToast(product.archived ? 'Product restored.' : 'Product archived.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update product.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/products"
          className="inline-flex min-h-[40px] items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[var(--ink)] underline underline-offset-4"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Products
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/products/${productId}/edit`}
            className="paper-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Link>
          <button
            type="button"
            onClick={() => setConfirmArchiveOpen(true)}
            className="paper-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-[2px] px-3.5 text-xs uppercase whitespace-nowrap"
          >
            {product.archived ? (
              <>
                <ArchiveRestore className="h-3.5 w-3.5" />
                Restore
              </>
            ) : (
              <>
                <Archive className="h-3.5 w-3.5" />
                Archive
              </>
            )}
          </button>
        </div>
      </div>

      {/* Product Stock Card */}
      <section className="paper-sheet-raised p-3.5 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[var(--ink-muted)]">
              {product.category}
              {product.archived ? ' · ARCHIVED' : ''}
            </p>
            <h1 className="page-title mt-1 break-words text-[var(--ink)]">
              {product.name}
            </h1>
          </div>
          <div className="flex flex-col items-start gap-1 sm:items-end shrink-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
              In stock
            </p>
            <div className="flex items-center gap-2">
              <span className="hero-money font-bold text-[var(--ink)]">
                {product.stock}
              </span>
              {out ? (
                <Stamp variant="solid" tilt="right" size="sm">
                  OUT
                </Stamp>
              ) : low ? (
                <Stamp variant="dashed" size="sm">
                  LOW
                </Stamp>
              ) : (
                <Stamp variant="outline" size="sm">
                  OK
                </Stamp>
              )}
            </div>
            <p className="font-mono text-[10px] text-[var(--ink-muted)]">
              ALERT ≤ {product.lowStockLevel}
            </p>
          </div>
        </div>

        <TearLine className="my-4" />

        <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-3 sm:gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Cost price
            </p>
            <p className="mt-0.5 stat-money font-bold text-[var(--ink)]">
              {formatNairaExact(product.costKobo)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Selling price
            </p>
            <p className="mt-0.5 stat-money font-bold text-[var(--ink)]">
              {formatNairaExact(product.priceKobo)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-[var(--ink-muted)]">
              Profit/unit
            </p>
            <p className="mt-0.5 stat-money font-bold text-[var(--ink)]">
              {formatNairaExact(unitProfit)}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:gap-5 xl:grid-cols-12">
        {/* Restock / Correct Count */}
        <section className="paper-sheet min-w-0 p-3.5 sm:p-5 xl:col-span-5">
          <div className="grid grid-cols-2 border-[1.5px] border-[var(--ink)]">
            <button
              type="button"
              onClick={() => {
                setMode('restock');
                setFormError(null);
              }}
              className={`min-h-[42px] border-r border-[var(--ink)] px-3 font-mono text-xs uppercase whitespace-nowrap ${
                mode === 'restock'
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`}
            >
              Restock
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('adjust');
                setFormError(null);
              }}
              className={`min-h-[42px] px-3 font-mono text-xs uppercase whitespace-nowrap ${
                mode === 'adjust'
                  ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                  : 'text-[var(--ink)] hover:bg-[var(--paper-alt)]'
              }`}
            >
              Correct count
            </button>
          </div>

          {mode === 'restock' ? (
            <form onSubmit={handleRestock} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="restock-qty"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  Quantity to add
                </label>
                <input
                  id="restock-qty"
                  type="number"
                  min={1}
                  step={1}
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  placeholder="e.g. 24"
                  required
                  className="paper-input money mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="restock-cost"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  Unit cost (₦, optional)
                </label>
                <input
                  id="restock-cost"
                  type="text"
                  inputMode="decimal"
                  value={restockCostInput}
                  onChange={(e) => setRestockCostInput(e.target.value)}
                  placeholder={`Current: ${koboToInputValue(product.costKobo) || '0'}`}
                  className="paper-input money mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
                />
                {previewWeightedCost !== null && (
                  <p className="mt-1.5 font-mono text-[11px] text-[var(--ink-muted)]">
                    New avg cost:{' '}
                    <strong className="text-[var(--ink)]">
                      {formatNairaExact(previewWeightedCost)}
                    </strong>
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="restock-resell-price"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  Resell price (₦, optional)
                </label>
                <input
                  id="restock-resell-price"
                  type="text"
                  inputMode="decimal"
                  value={restockResellPriceInput}
                  onChange={(e) => setRestockResellPriceInput(e.target.value)}
                  placeholder={`Current: ${koboToInputValue(product.priceKobo) || '0'}`}
                  className="paper-input money mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="restock-note"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  Supplier or note
                </label>
                <input
                  id="restock-note"
                  type="text"
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  placeholder="e.g. Market purchase"
                  className="paper-input mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
                />
              </div>
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2 text-xs font-semibold text-[var(--ink)]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="ink-btn min-h-[46px] w-full rounded-[2px] px-4 text-xs uppercase disabled:opacity-50"
              >
                {submitting ? 'Saving…' : 'Add to stock'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdjust} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="adjust-count"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  Actual counted stock
                </label>
                <input
                  id="adjust-count"
                  type="number"
                  min={0}
                  step={1}
                  value={adjustCount}
                  onChange={(e) => setAdjustCount(e.target.value)}
                  placeholder={`Current: ${product.stock}`}
                  required
                  className="paper-input money mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="adjust-reason"
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
                >
                  Reason (required)
                </label>
                <input
                  id="adjust-reason"
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Damaged pack, recount"
                  required
                  className="paper-input mt-1.5 min-h-[44px] w-full px-3.5 text-base sm:text-sm"
                />
              </div>
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2 text-xs font-semibold text-[var(--ink)]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="ink-btn min-h-[46px] w-full rounded-[2px] px-4 text-xs uppercase disabled:opacity-50"
              >
                {submitting ? 'Saving…' : 'Save correction'}
              </button>
            </form>
          )}
        </section>

        {/* Stock Movement Ledger */}
        <section className="paper-sheet min-w-0 p-3.5 sm:p-5 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b-[1.5px] border-[var(--ink)]">
            <div className="min-w-0">
              <h2 className="font-mono text-sm font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
                Movement History
              </h2>
              <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                LEDGER TOTAL: {ledgerSum}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExcelOpen(true)}
              className="paper-btn inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-[2px] px-3 text-xs uppercase whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export
            </button>
          </div>

          {movements.length === 0 ? (
            <p className="py-8 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
              No stock movements recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-dotted divide-[var(--ink)]">
              {movements.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-[var(--ink)]">
                      {m.reason}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-[var(--ink-muted)]">
                      {formatDateTime(m.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 money text-sm font-bold ${
                      m.change >= 0 ? 'text-[var(--ink)]' : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {m.change > 0 ? `+${m.change}` : m.change}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={confirmArchiveOpen}
        title={product.archived ? 'Restore product?' : 'Archive product?'}
        description={
          product.archived
            ? `"${product.name}" will appear in Sell and active product lists again.`
            : `"${product.name}" will be hidden from Sell so it cannot be sold. Past sales and stock history stay intact.`
        }
        confirmLabel={product.archived ? 'Restore' : 'Archive'}
        busy={submitting}
        onConfirm={handleToggleArchive}
        onCancel={() => setConfirmArchiveOpen(false)}
      />

      <ExcelExportSheet
        open={excelOpen}
        title="Export stock history"
        description={`Creates an offline Excel ledger for ${product.name} with all ${movements.length} recorded stock movements.`}
        builder={(onProgress) =>
          prepareStockHistoryExcelFile(product, movements, undefined, onProgress)
        }
        onClose={() => setExcelOpen(false)}
      />
    </div>
  );
}
