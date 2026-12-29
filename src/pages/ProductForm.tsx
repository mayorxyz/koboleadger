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
import { Stamp, TearLine } from '../components/PaperMarks';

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
    return <div className="paper-sheet h-64 opacity-50" />;
  }

  if (notFound) {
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

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        to={isEditing && productId ? `/products/${productId}` : '/products'}
        className="inline-flex min-h-[40px] items-center gap-1.5 font-mono text-xs font-semibold uppercase text-[var(--ink)] underline underline-offset-4"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {isEditing ? 'Back to product' : 'Back to Products'}
      </Link>

      <form onSubmit={handleSubmit} className="paper-sheet-raised space-y-4 p-3.5 sm:space-y-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <p className="receipt-meta font-semibold uppercase tracking-[0.16em] text-[var(--ink-muted)]">
              *** STOCK ENTRY FORM ***
            </p>
            <h1 className="page-title mt-1 text-[var(--ink)]">
              {isEditing ? 'Edit Product' : 'Add Product'}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
              {isEditing
                ? 'Price changes apply to new sales only. Past receipts keep their original prices.'
                : 'Money is stored in exact whole kobo so totals never drift.'}
            </p>
          </div>
          <Stamp variant="outline" tilt="right">
            {isEditing ? 'EDIT' : 'NEW'}
          </Stamp>
        </div>

        <TearLine />

        <div className="space-y-4">
          <div>
            <label
              htmlFor="product-name"
              className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
              className="paper-input mt-1.5 min-h-[46px] w-full px-3.5 text-base sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="product-category"
              className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
              className="paper-input mt-1.5 min-h-[46px] w-full px-3.5 text-base sm:text-sm"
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
                className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
                className="paper-input money mt-1.5 min-h-[46px] w-full px-3.5 text-base font-semibold sm:text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="product-price"
                className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
                className="paper-input money mt-1.5 min-h-[46px] w-full px-3.5 text-base font-semibold sm:text-sm"
              />
            </div>
          </div>

          {previewProfit !== null && (costInput !== '' || priceInput !== '') && (
            <div className="flex items-center justify-between gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-4 py-3 font-mono text-xs">
              <span className="uppercase text-[var(--ink-muted)]">Profit per unit</span>
              <span className="money font-bold text-[var(--ink)]">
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
                  className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
                  className="paper-input money mt-1.5 min-h-[46px] w-full px-3.5 text-base font-semibold sm:text-sm"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="product-low-stock"
                className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
                className="paper-input money mt-1.5 min-h-[46px] w-full px-3.5 text-base font-semibold sm:text-sm"
              />
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="dotted-rule flex flex-wrap items-center justify-end gap-3 pt-4">
          <Link
            to={isEditing && productId ? `/products/${productId}` : '/products'}
            className="paper-btn inline-flex min-h-[44px] items-center rounded-[2px] px-4 text-xs uppercase whitespace-nowrap"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="ink-btn min-h-[44px] rounded-[2px] px-5 text-xs uppercase disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Add product'}
          </button>
        </div>
      </form>
    </div>
  );
}
