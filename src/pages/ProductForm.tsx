import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, AlertCircle } from 'lucide-react';
import { db } from '../db/schema';
import {
  createProduct,
  listCategories,
  updateProduct,
} from '../services/stock';
import {
  formatNairaExact,
  koboToInputValue,
  parseNairaToKobo,
} from '../services/money';
import { useToast } from '../components/Toast';

export function ProductForm() {
  const { id } = useParams<{ id: string }>();
  const isEditing = id !== undefined;
  const productId = isEditing ? Number(id) : undefined;
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [costInput, setCostInput] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [stockInput, setStockInput] = useState('0');
  const [lowStockInput, setLowStockInput] = useState('5');
  const [categories, setCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(isEditing);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    listCategories().then((cats) => {
      if (active) setCategories(cats);
    });

    if (isEditing && productId !== undefined && Number.isFinite(productId)) {
      db.products.get(productId).then((existing) => {
        if (!active) return;
        if (!existing) {
          setNotFound(true);
        } else {
          setName(existing.name);
          setCategory(existing.category);
          setCostInput(koboToInputValue(existing.costKobo));
          setPriceInput(koboToInputValue(existing.priceKobo));
          setLowStockInput(String(existing.lowStockLevel));
        }
        setLoading(false);
      });
    } else if (isEditing) {
      setNotFound(true);
      setLoading(false);
    }

    return () => {
      active = false;
    };
  }, [isEditing, productId]);

  const parsedCost = parseNairaToKobo(costInput);
  const parsedPrice = parseNairaToKobo(priceInput);
  const previewProfit =
    parsedCost !== null && parsedPrice !== null ? parsedPrice - parsedCost : null;
  const previewMargin =
    previewProfit !== null && parsedPrice !== null && parsedPrice > 0
      ? Math.round((previewProfit / parsedPrice) * 100)
      : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!name.trim()) {
      setErrorMsg('Enter a product name.');
      return;
    }
    if (parsedCost === null || costInput.trim() === '') {
      setErrorMsg('Enter a valid cost price (e.g. 250 or 250.50).');
      return;
    }
    if (parsedPrice === null || priceInput.trim() === '') {
      setErrorMsg('Enter a valid selling price (e.g. 350 or 350.00).');
      return;
    }

    const lowStockLevel = Number(lowStockInput);
    if (!Number.isInteger(lowStockLevel) || lowStockLevel < 0) {
      setErrorMsg('Low-stock alert level must be a whole number (0 or more).');
      return;
    }

    setSaving(true);
    try {
      if (isEditing && productId !== undefined) {
        await updateProduct(productId, {
          name,
          category,
          costKobo: parsedCost,
          priceKobo: parsedPrice,
          lowStockLevel,
        });
        showToast('Product updated.');
        navigate(`/products/${productId}`);
      } else {
        const openingStock = Number(stockInput);
        if (!Number.isInteger(openingStock) || openingStock < 0) {
          setErrorMsg('Opening stock must be a whole number (0 or more).');
          setSaving(false);
          return;
        }
        const createdId = await createProduct({
          name,
          category,
          costKobo: parsedCost,
          priceKobo: parsedPrice,
          stock: openingStock,
          lowStockLevel,
        });
        showToast('Product added.');
        navigate(`/products/${createdId}`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]" />
    );
  }

  if (notFound) {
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

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to={isEditing && productId ? `/products/${productId}` : '/products'}
          className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-[#475569] hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          {isEditing ? 'Back to product' : 'Back to Products'}
        </Link>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-slate-800 dark:bg-[#0F172A]"
      >
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
            {isEditing ? 'Edit product' : 'Add product'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[#64748B] dark:text-slate-400">
            {isEditing
              ? 'Price changes apply to new sales only. Past sales keep their original prices.'
              : 'Money is stored in exact whole kobo so totals never drift.'}
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="product-name"
              className="block text-sm font-medium text-[#0F172A] dark:text-slate-200"
            >
              Product name
            </label>
            <input
              id="product-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Indomie Onion 70g"
              required
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label
              htmlFor="product-category"
              className="block text-sm font-medium text-[#0F172A] dark:text-slate-200"
            >
              Category
            </label>
            <input
              id="product-category"
              type="text"
              list="category-suggestions"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Noodles, Beverages, Household"
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <datalist id="category-suggestions">
              {categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="product-cost"
                className="block text-sm font-medium text-[#0F172A] dark:text-slate-200"
              >
                Cost price (₦)
              </label>
              <input
                id="product-cost"
                type="text"
                inputMode="decimal"
                value={costInput}
                onChange={(e) => setCostInput(e.target.value)}
                placeholder="0.00"
                required
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="product-price"
                className="block text-sm font-medium text-[#0F172A] dark:text-slate-200"
              >
                Selling price (₦)
              </label>
              <input
                id="product-price"
                type="text"
                inputMode="decimal"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder="0.00"
                required
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {previewProfit !== null && (costInput !== '' || priceInput !== '') && (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-4 py-3 text-xs dark:bg-slate-800/70">
              <span className="text-[#475569] dark:text-slate-300">Profit per unit</span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  previewProfit < 0
                    ? 'text-[#B91C1C] dark:text-red-400'
                    : 'text-[#047857] dark:text-emerald-400'
                }`}
              >
                {formatNairaExact(previewProfit)}
                {previewMargin !== null ? ` (${previewMargin}%)` : ''}
              </span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {!isEditing && (
              <div>
                <label
                  htmlFor="product-stock"
                  className="block text-sm font-medium text-[#0F172A] dark:text-slate-200"
                >
                  Opening stock
                </label>
                <input
                  id="product-stock"
                  type="number"
                  min={0}
                  step={1}
                  value={stockInput}
                  onChange={(e) => setStockInput(e.target.value)}
                  required
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="product-low-stock"
                className="block text-sm font-medium text-[#0F172A] dark:text-slate-200"
              >
                Low-stock alert level
              </label>
              <input
                id="product-low-stock"
                type="number"
                min={0}
                step={1}
                value={lowStockInput}
                onChange={(e) => setLowStockInput(e.target.value)}
                required
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#F1F5F9] pt-4 dark:border-slate-800">
          <Link
            to={isEditing && productId ? `/products/${productId}` : '/products'}
            className="inline-flex min-h-[44px] items-center rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-medium text-[#334155] hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] rounded-lg bg-[#065F46] px-5 py-2 text-sm font-medium text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:opacity-60 whitespace-nowrap"
          >
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Add product'}
          </button>
        </div>
      </form>
    </div>
  );
}
