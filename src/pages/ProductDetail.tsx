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

export function ProductDetail() {
  const { id } = useParams<{ id: string }>();
  const productId = Number(id);
  const { showToast } = useToast();

  const [mode, setMode] = useState<'restock' | 'adjust'>('restock');
  const [restockQty, setRestockQty] = useState('');
  const [restockCostInput, setRestockCostInput] = useState('');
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
    return (
      <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]" />
    );
  }

  const { product, movements } = data;
  if (!product) {
    return (
      <div className="space-y-4">
        <Link
          to="/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Products
        </Link>
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#64748B] dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-400">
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
    setSubmitting(true);
    try {
      await restockProduct(productId, qty, restockNote, db, parsedRestockCost);
      setRestockQty('');
      setRestockCostInput('');
      setRestockNote('');
      showToast(
        parsedRestockCost !== product.costKobo
          ? `Added ${qty} to stock and updated average cost.`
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
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Products
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={`/products/${productId}/edit`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Link>
          <button
            type="button"
            onClick={() => setConfirmArchiveOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#475569] hover:bg-slate-50 hover:text-[#0F172A] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white whitespace-nowrap"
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

      {/* Product Overview */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              {product.category}
              {product.archived ? ' · Archived' : ''}
            </p>
            <h1 className="mt-1 break-words text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
              {product.name}
            </h1>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs font-medium text-[#64748B] dark:text-slate-400">
              In stock
            </p>
            <p
              className={`mt-0.5 font-mono text-2xl font-bold tabular-nums ${
                out
                  ? 'text-[#B91C1C] dark:text-red-400'
                  : low
                  ? 'text-[#B45309] dark:text-amber-400'
                  : 'text-[#047857] dark:text-emerald-400'
              }`}
            >
              {out ? 'Out of stock' : `${product.stock}`}
            </p>
            <p className="text-xs text-[#64748B] tabular-nums dark:text-slate-400">
              Low-stock alert at {product.lowStockLevel}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 border-t border-[#F1F5F9] pt-5 dark:border-slate-800 sm:grid-cols-3">
          <div>
            <p className="text-xs text-[#64748B] dark:text-slate-400">Cost price</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#0F172A] dark:text-slate-100">
              {formatNairaExact(product.costKobo)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#64748B] dark:text-slate-400">Selling price</p>
            <p className="mt-1 font-mono text-base font-semibold tabular-nums text-[#0F172A] dark:text-slate-100">
              {formatNairaExact(product.priceKobo)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#64748B] dark:text-slate-400">Profit per unit</p>
            <p
              className={`mt-1 font-mono text-base font-semibold tabular-nums ${
                unitProfit < 0
                  ? 'text-[#B91C1C] dark:text-red-400'
                  : 'text-[#047857] dark:text-emerald-400'
              }`}
            >
              {formatNairaExact(unitProfit)}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Restock / Correct Count */}
        <section className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F172A] lg:col-span-5">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('restock');
                setFormError(null);
              }}
              className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                mode === 'restock'
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-[#475569] dark:text-slate-300'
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
              className={`min-h-[38px] rounded-md px-3 text-xs font-medium whitespace-nowrap ${
                mode === 'adjust'
                  ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-[#475569] dark:text-slate-300'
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
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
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
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="restock-cost"
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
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
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {previewWeightedCost !== null && (
                  <p className="mt-1.5 text-xs text-[#475569] tabular-nums dark:text-slate-300">
                    New weighted-average cost:{' '}
                    <span className="font-mono font-semibold text-[#0F172A] dark:text-white">
                      {formatNairaExact(previewWeightedCost)}
                    </span>
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="restock-note"
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
                >
                  Supplier or note (optional)
                </label>
                <input
                  id="restock-note"
                  type="text"
                  value={restockNote}
                  onChange={(e) => setRestockNote(e.target.value)}
                  placeholder="e.g. Market purchase"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] w-full rounded-lg bg-[#065F46] px-4 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60"
              >
                {submitting ? 'Saving…' : 'Add to stock'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdjust} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="adjust-count"
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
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
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label
                  htmlFor="adjust-reason"
                  className="block text-xs font-medium text-[#475569] dark:text-slate-300"
                >
                  Reason (required)
                </label>
                <input
                  id="adjust-reason"
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="e.g. Damaged pack, expired, recount"
                  required
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              {formError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] w-full rounded-lg bg-[#0F172A] px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 disabled:opacity-60"
              >
                {submitting ? 'Saving…' : 'Save correction'}
              </button>
            </form>
          )}
        </section>

        {/* Stock Movement History */}
        <section className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0F172A] lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
                Movement history
              </h2>
              <span className="font-mono text-xs text-[#64748B] tabular-nums dark:text-slate-400">
                Ledger total: {ledgerSum}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setExcelOpen(true)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 py-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#065F46] dark:text-emerald-400" />
              Export
            </button>
          </div>

          {movements.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#64748B] dark:text-slate-400">
              No stock movements recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-[#F1F5F9] dark:divide-slate-800">
              {movements.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-[#0F172A] dark:text-slate-100">
                      {m.reason}
                    </p>
                    <p className="mt-0.5 text-xs text-[#64748B] dark:text-slate-400">
                      {formatDateTime(m.createdAt)}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 font-mono text-sm font-semibold tabular-nums ${
                      m.change >= 0
                        ? 'text-[#047857] dark:text-emerald-400'
                        : 'text-[#B91C1C] dark:text-red-400'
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
