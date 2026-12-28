import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  PackagePlus,
  AlertCircle,
} from 'lucide-react';
import { db, type PaymentMethod, type Product } from '../db/schema';
import { createSale } from '../services/sales';
import { formatNairaExact, parseNairaToKobo } from '../services/money';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../components/Toast';

interface CartEntry {
  product: Product;
  qty: number;
}

const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: 'cash', label: 'Cash' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'pos', label: 'POS' },
];

export function Sell() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [cart, setCart] = useState<Map<number, number>>(new Map());
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [mobileShowCart, setMobileShowCart] = useState(false);

  const products = useLiveQuery(
    async () => {
      const all = await db.products.toArray();
      return all
        .filter((p) => !p.archived)
        .sort((a, b) => a.name.localeCompare(b.name));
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

  const filteredProducts = useMemo(() => {
    if (!products) return [];
    const q = query.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
      );
    });
  }, [products, query, selectedCategory]);

  const cartEntries = useMemo<CartEntry[]>(() => {
    if (!products) return [];
    const byId = new Map<number, Product>();
    for (const p of products) {
      if (p.id !== undefined) byId.set(p.id, p);
    }
    const list: CartEntry[] = [];
    for (const [id, qty] of cart.entries()) {
      const product = byId.get(id);
      if (product) list.push({ product, qty });
    }
    return list;
  }, [cart, products]);

  const totalItems = cartEntries.reduce((sum, entry) => sum + entry.qty, 0);
  const subtotalKobo = cartEntries.reduce(
    (sum, entry) => sum + entry.product.priceKobo * entry.qty,
    0
  );
  const costTotalKobo = cartEntries.reduce(
    (sum, entry) => sum + entry.product.costKobo * entry.qty,
    0
  );

  const parsedDiscount = parseNairaToKobo(discountInput);
  const discountInvalid =
    parsedDiscount === null || (subtotalKobo > 0 && parsedDiscount > subtotalKobo);
  const discountKobo = parsedDiscount ?? 0;
  const totalKobo = Math.max(0, subtotalKobo - discountKobo);
  const estimatedProfitKobo = totalKobo - costTotalKobo;

  function addToCart(product: Product) {
    if (product.id === undefined) return;
    setErrorMsg(null);
    const current = cart.get(product.id) ?? 0;
    if (product.stock <= 0) {
      setErrorMsg(`"${product.name}" is out of stock.`);
      return;
    }
    if (current + 1 > product.stock) {
      setErrorMsg(`Only ${product.stock} of "${product.name}" left in stock.`);
      return;
    }
    setCart((prev) => {
      const next = new Map(prev);
      next.set(product.id!, current + 1);
      return next;
    });
  }

  function setItemQty(product: Product, nextQty: number) {
    if (product.id === undefined) return;
    setErrorMsg(null);
    if (nextQty <= 0) {
      setCart((prev) => {
        const next = new Map(prev);
        next.delete(product.id!);
        return next;
      });
      return;
    }
    if (nextQty > product.stock) {
      setErrorMsg(`Only ${product.stock} of "${product.name}" left in stock.`);
      return;
    }
    setCart((prev) => {
      const next = new Map(prev);
      next.set(product.id!, nextQty);
      return next;
    });
  }

  function clearCart() {
    setCart(new Map());
    setDiscountInput('');
    setErrorMsg(null);
    setMobileShowCart(false);
  }

  async function handleCompleteSale() {
    if (submitLockRef.current) return;
    setErrorMsg(null);
    if (cartEntries.length === 0) {
      setErrorMsg('Add at least one product to the cart.');
      return;
    }
    if (parsedDiscount === null) {
      setErrorMsg('Enter a valid discount amount (up to 2 decimal places).');
      return;
    }
    if (parsedDiscount > subtotalKobo) {
      setErrorMsg('Discount cannot be more than the subtotal.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const saleId = await createSale({
        items: cartEntries.map((entry) => ({
          productId: entry.product.id!,
          qty: entry.qty,
        })),
        discountKobo: parsedDiscount,
        paymentMethod,
      });
      showToast(`Sale #${saleId} recorded.`);
      navigate(`/sales/${saleId}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save this sale. Nothing was changed.'
      );
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  if (!products) {
    return (
      <div className="h-64 rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]" />
    );
  }

  if (products.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-slate-100">
          Sell
        </h1>
        <EmptyState
          icon={<PackagePlus className="h-6 w-6" />}
          title="No products available to sell"
          description="Add your first product with cost price, selling price, and stock quantity before recording a sale."
          actionLabel="Add first product"
          actionTo="/products/new"
        />
      </div>
    );
  }

  const cartPanel = (
    <div className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white dark:border-slate-800 dark:bg-[#0F172A]">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-4 dark:border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-[#0F172A] dark:text-slate-100">
            Current cart
          </h2>
          <p className="text-xs text-[#64748B] tabular-nums dark:text-slate-400">
            {totalItems} {totalItems === 1 ? 'item' : 'items'}
          </p>
        </div>
        {cartEntries.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-medium text-[#64748B] hover:text-[#B91C1C] dark:text-slate-400 dark:hover:text-red-400 transition-colors whitespace-nowrap"
          >
            Clear
          </button>
        )}
      </div>

      {cartEntries.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
          <ShoppingBag className="h-7 w-7 text-[#CBD5E1] dark:text-slate-600" />
          <p className="mt-2 text-sm font-medium text-[#475569] dark:text-slate-300">
            Cart is empty
          </p>
          <p className="mt-1 text-xs text-[#64748B] dark:text-slate-400">
            Tap any product to add it to this sale.
          </p>
        </div>
      ) : (
        <ul className="no-scrollbar max-h-72 divide-y divide-[#F1F5F9] overflow-y-auto px-4 sm:px-5 dark:divide-slate-800 lg:max-h-80">
          {cartEntries.map(({ product, qty }) => (
            <li key={product.id} className="py-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium text-[#0F172A] dark:text-slate-100">
                    {product.name}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-[#64748B] tabular-nums dark:text-slate-400">
                    {formatNairaExact(product.priceKobo)} each · {product.stock} left
                  </p>
                </div>
                <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#0F172A] dark:text-slate-100">
                  {formatNairaExact(product.priceKobo * qty)}
                </span>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center rounded-lg border border-[#E2E8F0] dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setItemQty(product, qty - 1)}
                    aria-label={`Decrease quantity of ${product.name}`}
                    className="flex h-11 w-11 items-center justify-center text-[#475569] transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={product.stock}
                    value={qty}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (Number.isFinite(val)) setItemQty(product, val);
                    }}
                    aria-label={`Quantity of ${product.name}`}
                    className="h-11 w-12 border-x border-[#E2E8F0] bg-white text-center font-mono text-base tabular-nums text-[#0F172A] focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setItemQty(product, qty + 1)}
                    aria-label={`Increase quantity of ${product.name}`}
                    className="flex h-11 w-11 items-center justify-center text-[#475569] transition-colors duration-150 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setItemQty(product, 0)}
                  aria-label={`Remove ${product.name}`}
                  className="flex h-11 w-11 items-center justify-center rounded-lg text-[#64748B] transition-colors duration-150 hover:bg-red-50 hover:text-[#B91C1C] dark:text-slate-400 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Checkout Controls */}
      <div className="space-y-4 border-t border-[#E2E8F0] p-5 dark:border-slate-800">
        <div>
          <label
            htmlFor="sale-discount"
            className="block text-xs font-medium text-[#475569] dark:text-slate-300"
          >
            Discount (₦)
          </label>
          <input
            id="sale-discount"
            type="text"
            inputMode="decimal"
            value={discountInput}
            onChange={(e) => {
              setDiscountInput(e.target.value);
              setErrorMsg(null);
            }}
            placeholder="0"
            className="mt-1.5 min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white px-3.5 font-mono text-base tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          {discountInvalid && (
            <p className="mt-1.5 text-xs font-medium text-[#B91C1C] dark:text-red-400">
              {parsedDiscount === null
                ? 'Enter a valid amount (e.g. 200 or 200.50).'
                : 'Discount cannot exceed the subtotal.'}
            </p>
          )}
        </div>

        <div>
          <span className="block text-xs font-medium text-[#475569] dark:text-slate-300">
            Payment method
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {PAYMENT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPaymentMethod(opt.value)}
                className={`min-h-[44px] rounded-md px-2 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                  paymentMethod === opt.value
                    ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-[#475569] hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-[#F1F5F9] pt-3.5 text-sm dark:border-slate-800">
          <div className="flex justify-between gap-2 text-[#475569] dark:text-slate-300">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatNairaExact(subtotalKobo)}</span>
          </div>
          {discountKobo > 0 && !discountInvalid && (
            <div className="flex justify-between gap-2 text-[#B45309] dark:text-amber-400">
              <span>Discount</span>
              <span className="font-mono tabular-nums">
                -{formatNairaExact(discountKobo)}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-2 pt-1 text-base font-bold text-[#0F172A] dark:text-slate-100">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatNairaExact(totalKobo)}</span>
          </div>
          {cartEntries.length > 0 && !discountInvalid && (
            <div className="flex justify-between gap-2 text-xs text-[#64748B] dark:text-slate-400">
              <span>Estimated profit</span>
              <span
                className={`font-mono font-medium tabular-nums ${
                  estimatedProfitKobo < 0
                    ? 'text-[#B91C1C] dark:text-red-400'
                    : 'text-[#047857] dark:text-emerald-400'
                }`}
              >
                {formatNairaExact(estimatedProfitKobo)}
              </span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleCompleteSale}
          disabled={submitting || cartEntries.length === 0 || discountInvalid}
          aria-busy={submitting}
          className="min-h-[48px] w-full rounded-lg bg-[#065F46] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#047857] dark:bg-emerald-600 dark:hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          {submitting ? 'Saving sale…' : `Complete sale · ${formatNairaExact(totalKobo)}`}
        </button>
      </div>
    </div>
  );

  return (
    <div className={`space-y-4 sm:space-y-6 ${!mobileShowCart && totalItems > 0 ? 'pb-20 lg:pb-0' : ''}`}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h1 className="text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl dark:text-slate-100">
          Sell
        </h1>
        {/* Mobile toggle between catalog and cart */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 lg:hidden dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setMobileShowCart(false)}
            className={`min-h-[40px] rounded-md px-3 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
              !mobileShowCart
                ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-[#475569] dark:text-slate-300'
            }`}
          >
            Products
          </button>
          <button
            type="button"
            onClick={() => setMobileShowCart(true)}
            className={`min-h-[40px] rounded-md px-3 text-xs font-medium tabular-nums transition-colors duration-150 whitespace-nowrap ${
              mobileShowCart
                ? 'bg-white text-[#0F172A] shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-[#475569] dark:text-slate-300'
            }`}
          >
            Cart ({totalItems})
          </button>
        </div>
      </div>

      {errorMsg && !mobileShowCart && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#B91C1C] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300 lg:hidden"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Product Picker */}
        <section
          className={`min-w-0 space-y-4 lg:col-span-7 xl:col-span-8 ${
            mobileShowCart ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products by name or category"
              className="min-h-[44px] w-full rounded-lg border border-[#CBD5E1] bg-white pl-10 pr-4 text-base text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#065F46] focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-100"
            />
          </div>

          {categories.length > 2 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[44px] shrink-0 rounded-lg px-3.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'bg-[#0F172A] text-white dark:bg-emerald-600 dark:text-white'
                      : 'border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#0F172A] dark:border-slate-700 dark:bg-[#0F172A] dark:text-slate-300 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-white px-5 py-10 text-center text-sm text-[#64748B] dark:border-slate-800 dark:bg-[#0F172A] dark:text-slate-400">
              No products match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 min-[340px]:grid-cols-2 sm:gap-3">
              {filteredProducts.map((p) => {
                const inCartQty = p.id !== undefined ? cart.get(p.id) ?? 0 : 0;
                const outOfStock = p.stock <= 0;
                const atLimit = inCartQty >= p.stock;
                const lowStock = !outOfStock && p.stock <= p.lowStockLevel;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    disabled={outOfStock}
                    className={`flex min-h-[96px] min-w-0 flex-col justify-between gap-2 rounded-xl border p-3 text-left transition-colors duration-150 sm:p-4 ${
                      inCartQty > 0
                        ? 'border-[#065F46] bg-[#ECFDF5]/60 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8] dark:border-slate-800 dark:bg-[#0F172A] dark:hover:border-slate-600'
                    } ${outOfStock ? 'cursor-not-allowed opacity-55' : ''}`}
                  >
                    <div className="flex w-full flex-col items-start gap-1 sm:flex-row sm:justify-between sm:gap-2">
                      <span className="min-w-0 break-words text-sm font-semibold leading-snug text-[#0F172A] dark:text-slate-100">
                        {p.name}
                      </span>
                      <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#0F172A] sm:text-sm dark:text-slate-100">
                        {formatNairaExact(p.priceKobo)}
                      </span>
                    </div>
                    <div className="flex w-full flex-wrap items-center justify-between gap-1 text-[11px] sm:text-xs">
                      <span
                        className={`truncate tabular-nums ${
                          outOfStock
                            ? 'font-medium text-[#B91C1C] dark:text-red-400'
                            : lowStock
                            ? 'font-medium text-[#B45309] dark:text-amber-400'
                            : 'text-[#64748B] dark:text-slate-400'
                        }`}
                      >
                        {outOfStock ? 'Out of stock' : `${p.stock} left`}
                      </span>
                      {inCartQty > 0 && (
                        <span className="font-mono font-semibold tabular-nums text-[#065F46] dark:text-emerald-400">
                          {atLimit ? `${inCartQty} max` : `${inCartQty}×`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Cart Column */}
        <aside
          className={`min-w-0 lg:col-span-5 lg:sticky lg:top-6 lg:self-start xl:col-span-4 ${
            mobileShowCart ? 'block' : 'hidden lg:block'
          }`}
        >
          {cartPanel}
        </aside>
      </div>

      {/* Compact mobile jump-to-cart bar respecting bottom nav + safe area */}
      {!mobileShowCart && totalItems > 0 && (
        <div className="fixed right-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] left-0 z-30 border-t border-[#E2E8F0] bg-white px-3 py-2 shadow-sm lg:hidden dark:border-slate-800 dark:bg-[#0F172A]">
          <button
            type="button"
            onClick={() => setMobileShowCart(true)}
            className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg bg-[#065F46] px-4 text-sm font-semibold text-white transition-colors duration-150 dark:bg-emerald-600"
          >
            <span className="tabular-nums whitespace-nowrap">
              View cart ({totalItems})
            </span>
            <span className="font-mono tabular-nums whitespace-nowrap">
              {formatNairaExact(totalKobo)}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
