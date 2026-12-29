import { useEffect, useMemo, useRef, useState } from 'react';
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
  X,
  ArrowLeft,
} from 'lucide-react';
import { db, SETTING_KEYS, type PaymentMethod, type Product } from '../db/schema';
import { createSale } from '../services/sales';
import { formatNairaExact, parseNairaToKobo } from '../services/money';
import { formatDateTime } from '../services/dates';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../components/Toast';
import { Stamp, SignatureMark, ReceiptBarcode, TearLine } from '../components/PaperMarks';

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
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [mobileShowCart, setMobileShowCart] = useState(false);

  const shopSetting = useLiveQuery(() => db.settings.get(SETTING_KEYS.SHOP_NAME), []);
  const shopName = shopSetting?.value?.trim() || 'KoboLedger';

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

  const products = useLiveQuery(async () => {
    const all = await db.products.toArray();
    return all
      .filter((p) => !p.archived)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []);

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

  const cartEntries: CartEntry[] = useMemo(() => {
    if (!products) return [];
    const byId = new Map<number, Product>();
    for (const p of products) {
      if (p.id !== undefined) byId.set(p.id, p);
    }
    const list: CartEntry[] = [];
    for (const [productId, qty] of cart.entries()) {
      const product = byId.get(productId);
      if (product && qty > 0) list.push({ product, qty });
    }
    return list;
  }, [products, cart]);

  const totalItems = cartEntries.reduce((sum, entry) => sum + entry.qty, 0);
  const subtotalKobo = cartEntries.reduce(
    (sum, entry) => sum + entry.product.priceKobo * entry.qty,
    0
  );
  const totalCostKobo = cartEntries.reduce(
    (sum, entry) => sum + entry.product.costKobo * entry.qty,
    0
  );

  const parsedDiscount = parseNairaToKobo(discountInput);
  const discountInvalid =
    parsedDiscount === null || (subtotalKobo > 0 && parsedDiscount > subtotalKobo);
  const discountKobo =
    parsedDiscount !== null && parsedDiscount <= subtotalKobo ? parsedDiscount : 0;
  const totalKobo = Math.max(0, subtotalKobo - discountKobo);
  const estimatedProfitKobo = totalKobo - totalCostKobo;

  function addToCart(product: Product) {
    if (product.id === undefined) return;
    setErrorMsg(null);
    if (product.stock <= 0) {
      setErrorMsg(`"${product.name}" is out of stock.`);
      return;
    }
    setCart((prev) => {
      const next = new Map(prev);
      const current = next.get(product.id!) ?? 0;
      if (current >= product.stock) {
        setErrorMsg(`Only ${product.stock} of "${product.name}" left in stock.`);
        return prev;
      }
      next.set(product.id!, current + 1);
      return next;
    });
  }

  function setItemQty(product: Product, nextQty: number) {
    if (product.id === undefined) return;
    setErrorMsg(null);
    if (nextQty > product.stock) {
      setErrorMsg(`Only ${product.stock} of "${product.name}" left in stock.`);
      return;
    }
    setCart((prev) => {
      const next = new Map(prev);
      if (nextQty <= 0) next.delete(product.id!);
      else next.set(product.id!, nextQty);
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
      setErrorMsg('Add at least one product to the receipt slip.');
      return;
    }
    if (parsedDiscount === null) {
      setErrorMsg('Enter a valid discount (e.g. 200 or 200.50).');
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
        discountKobo,
        paymentMethod,
      });
      setCart(new Map());
      setDiscountInput('');
      setMobileShowCart(false);
      showToast('Sale recorded.');
      navigate(`/sales/${saleId}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not save this sale. Please try again.'
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  if (!products) {
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
        <div className="paper-sheet h-72 opacity-50" />
        <div className="paper-sheet h-72 opacity-50" />
      </div>
    );
  }

  if (products.length === 0) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <EmptyState
          icon={<PackagePlus className="h-6 w-6" />}
          title="Add a product before selling"
          description="Once your products are added with prices and stock, you can record sales here in seconds."
          actionLabel="Add first product"
          actionTo="/products/new"
        />
      </div>
    );
  }

  // SIGNATURE SERRATED THERMAL RECEIPT CART
  const receiptSlipCart = (
    <div className="receipt-slip">
      <div className="px-3.5 py-4 sm:px-5 sm:py-5">
        {/* Receipt Header */}
        <div className="flex items-start justify-between gap-2 pb-3">
          <div className="min-w-0">
            <p className="ink-print text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--ink-muted)]">
              *** SALES RECEIPT ***
            </p>
            <p className="ink-print mt-0.5 truncate text-sm font-bold uppercase text-[var(--ink)]">
              {shopName}
            </p>
            <p className="font-mono text-[11px] text-[var(--ink-muted)]">
              {formatDateTime(Date.now())}
            </p>
          </div>
          {cartEntries.length > 0 ? (
            <button
              type="button"
              onClick={clearCart}
              className="paper-btn inline-flex min-h-[36px] shrink-0 items-center rounded-[2px] px-2.5 text-[11px] uppercase"
            >
              Clear
            </button>
          ) : (
            <Stamp variant="dashed" tilt="right">
              DRAFT
            </Stamp>
          )}
        </div>

        <TearLine label="ITEMS" />

        {/* Line items */}
        <div className="max-h-[40vh] overflow-y-auto py-1 lg:max-h-[34vh]">
          {cartEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <ShoppingBag className="mb-2 h-5 w-5 text-[var(--ink-muted)]" />
              <p className="font-mono text-xs uppercase tracking-[0.06em] text-[var(--ink-muted)]">
                Tap an item to print on slip
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-dotted divide-[var(--ink)]">
              {cartEntries.map(({ product, qty }) => (
                <li key={product.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 flex-1 break-words text-sm font-semibold text-[var(--ink)]">
                      {product.name}
                    </p>
                    <span className="shrink-0 money text-sm font-bold text-[var(--ink)]">
                      {formatNairaExact(product.priceKobo * qty)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="money text-[10.5px] text-[var(--ink-muted)] whitespace-nowrap">
                      {qty} × {formatNairaExact(product.priceKobo)}
                    </span>
                    <div className="flex items-center gap-0.5 sm:gap-1">
                      <button
                        type="button"
                        onClick={() => setItemQty(product, qty - 1)}
                        aria-label={`Remove one ${product.name}`}
                        className="paper-btn flex h-9 w-9 min-h-[36px] min-w-[36px] items-center justify-center rounded-[2px] sm:h-10 sm:w-10"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[1.6rem] text-center money text-xs font-bold text-[var(--ink)] sm:text-sm">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItemQty(product, qty + 1)}
                        disabled={qty >= product.stock}
                        aria-label={`Add one ${product.name}`}
                        className="paper-btn flex h-9 w-9 min-h-[36px] min-w-[36px] items-center justify-center rounded-[2px] disabled:opacity-35 sm:h-10 sm:w-10"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setItemQty(product, 0)}
                        aria-label={`Remove ${product.name}`}
                        className="flex h-9 w-8 items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink)] sm:h-10 sm:w-9"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="dotted-rule my-3" />

        {/* Discount & payment */}
        <div className="space-y-4 py-1">
          <div>
            <label
              htmlFor="sale-discount"
              className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]"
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
              className="paper-input money mt-1.5 min-h-[44px] w-full px-3 text-base font-semibold"
            />
            {subtotalKobo > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[0, 5, 10, 15].map((pct) => {
                  const targetKobo = Math.round((subtotalKobo * pct) / 100);
                  const formatted =
                    pct === 0
                      ? ''
                      : targetKobo % 100 === 0
                      ? String(targetKobo / 100)
                      : (targetKobo / 100).toFixed(2);
                  const active =
                    discountKobo === targetKobo && (pct !== 0 || discountInput === '');
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setDiscountInput(formatted);
                        setErrorMsg(null);
                      }}
                      className={`pressable min-h-[36px] rounded-[2px] border-[1.5px] border-[var(--ink)] px-3 money text-xs font-semibold ${
                        active
                          ? 'bg-[var(--ink)] text-[var(--paper)]'
                          : 'bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                      }`}
                    >
                      {pct === 0 ? 'None' : `${pct}%`}
                    </button>
                  );
                })}
              </div>
            )}
            {discountInvalid && (
              <p className="mt-1.5 font-mono text-xs font-bold text-[var(--ink)] underline">
                {parsedDiscount === null
                  ? 'Enter a valid amount (e.g. 200 or 200.50).'
                  : 'Discount cannot exceed subtotal.'}
              </p>
            )}
          </div>

          <div>
            <span className="font-mono block text-[11px] font-bold uppercase tracking-[0.08em] text-[var(--ink)]">
              Paid by
            </span>
            <div className="mt-1.5 grid grid-cols-3 border-[1.5px] border-[var(--ink)]">
              {PAYMENT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPaymentMethod(opt.value)}
                  className={`pressable min-h-[40px] border-r border-[var(--ink)] px-1 font-mono text-[10px] uppercase tracking-tight whitespace-nowrap last:border-r-0 sm:min-h-[42px] sm:px-2 sm:text-[11px] sm:tracking-[0.04em] ${
                    paymentMethod === opt.value
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                  }`}
                >
                  {paymentMethod === opt.value ? `✓ ${opt.label}` : opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="paper-crease my-3.5" aria-hidden="true" />

        {/* Totals */}
        <div className="double-rule space-y-1.5 pt-3">
          <div className="flex justify-between gap-2 font-mono text-xs text-[var(--ink-muted)]">
            <span>SUBTOTAL ({totalItems})</span>
            <span className="money">{formatNairaExact(subtotalKobo)}</span>
          </div>
          {discountKobo > 0 && !discountInvalid && (
            <div className="flex justify-between gap-2 font-mono text-xs text-[var(--ink)]">
              <span>DISCOUNT</span>
              <span className="money">-{formatNairaExact(discountKobo)}</span>
            </div>
          )}
          <div className="dotted-rule-soft pt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-xs font-bold uppercase tracking-[0.08em] text-[var(--ink)] sm:text-sm">
              Total
            </span>
            <span className="stat-money font-bold tracking-tight text-[var(--ink)]">
              {formatNairaExact(totalKobo)}
            </span>
          </div>
          {cartEntries.length > 0 && !discountInvalid && (
            <div className="flex justify-between gap-2 font-mono text-[11px] text-[var(--ink-muted)]">
              <span>EST. PROFIT</span>
              <span className="font-semibold text-[var(--ink)] money">
                {formatNairaExact(estimatedProfitKobo)}
              </span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3 py-2.5 text-xs font-semibold text-[var(--ink)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* ONE CLEAR COMPLETE SALE BUTTON */}
        <button
          type="button"
          onClick={handleCompleteSale}
          disabled={submitting || cartEntries.length === 0 || discountInvalid}
          aria-busy={submitting}
          className="ink-btn mt-4 min-h-[46px] w-full rounded-[2px] px-3 text-xs uppercase tracking-[0.06em] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap sm:min-h-[48px]"
        >
          {submitting ? 'Printing…' : `Complete · ${formatNairaExact(totalKobo)}`}
        </button>

        <SignatureMark label="Cashier" name={shopName} compact className="mt-4" />
        <ReceiptBarcode code={`POS-${totalItems}-${Math.round(totalKobo / 100)}`} className="mt-3" />
      </div>
    </div>
  );

  return (
    <div
      className={`fade-lift space-y-4 sm:space-y-5 ${
        !mobileShowCart && totalItems > 0 ? 'pb-24 lg:pb-0' : ''
      }`}
    >
      {/* Header row */}
      <div className="flex items-center justify-between gap-3 pb-2 border-b-[1.5px] border-dotted border-[var(--ink)]">
        <div className="flex items-center gap-2.5">
          {mobileShowCart && (
            <button
              type="button"
              onClick={() => setMobileShowCart(false)}
              aria-label="Back to products"
              className="paper-btn flex h-11 w-11 items-center justify-center rounded-[2px] lg:hidden"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div>
            <h1 className="page-title text-[var(--ink)]">
              {mobileShowCart ? 'Receipt Slip' : 'Record Sale'}
            </h1>
          </div>
        </div>
        {!mobileShowCart && totalItems > 0 && (
          <button
            type="button"
            onClick={() => setMobileShowCart(true)}
            className="paper-btn inline-flex min-h-[38px] shrink-0 items-center rounded-[2px] px-3 text-[11px] uppercase whitespace-nowrap money lg:hidden"
          >
            Slip ({totalItems})
          </button>
        )}
      </div>

      {errorMsg && !mobileShowCart && (
        <div
          role="alert"
          className="flex items-start gap-2 border-[1.5px] border-dashed border-[var(--ink)] bg-[var(--paper-alt)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)] lg:hidden"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-5 xl:grid-cols-[minmax(0,1fr)_20.5rem]">
        {/* Product picker */}
        <section
          className={`min-w-0 space-y-3 sm:space-y-3.5 ${
            mobileShowCart ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--ink)]" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setQuery('');
              }}
              placeholder="Search items..."
              className="paper-input min-h-[48px] w-full pr-11 pl-10 text-base"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-[var(--ink)] hover:bg-[var(--paper-alt)]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {categories.length > 2 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`pressable min-h-[44px] shrink-0 rounded-[2px] border-[1.5px] border-[var(--ink)] px-3.5 font-mono text-xs uppercase tracking-[0.06em] whitespace-nowrap ${
                    selectedCategory === cat
                      ? 'bg-[var(--ink)] font-bold text-[var(--paper)]'
                      : 'bg-[var(--paper)] text-[var(--ink)] hover:bg-[var(--paper-alt)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <p className="paper-sheet py-12 text-center font-mono text-xs uppercase text-[var(--ink-muted)]">
              No items match &ldquo;{query}&rdquo;.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 min-[320px]:grid-cols-2 sm:gap-3">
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
                    className={`pressable flex min-h-[96px] min-w-0 flex-col justify-between gap-2 rounded-[2px] p-2.5 text-left sm:min-h-[108px] sm:p-3.5 ${
                      inCartQty > 0
                        ? 'paper-sheet-raised bg-[var(--paper-alt)]'
                        : 'paper-sheet hover:bg-[var(--paper-alt)]'
                    } ${outOfStock ? 'hatch-bg cursor-not-allowed opacity-55' : ''}`}
                  >
                    <div className="w-full min-w-0 space-y-1">
                      <span className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-[var(--ink)] sm:text-sm">
                        {p.name}
                      </span>
                      <span className="block money text-[14px] font-bold text-[var(--ink)] whitespace-nowrap sm:text-base">
                        {formatNairaExact(p.priceKobo)}
                      </span>
                    </div>
                    <div className="dotted-rule-soft pt-1.5 flex w-full min-w-0 flex-wrap items-center justify-between gap-1.5">
                      {outOfStock ? (
                        <Stamp variant="dashed">OUT</Stamp>
                      ) : lowStock ? (
                        <span className="font-mono text-[10px] font-bold uppercase text-[var(--ink)] underline decoration-dotted underline-offset-4 whitespace-nowrap">
                          {p.stock} left
                        </span>
                      ) : (
                        <span className="font-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                          {p.stock} left
                        </span>
                      )}
                      {inCartQty > 0 && (
                        <span
                          key={inCartQty}
                          className="pop-in stamp-box-solid px-1.5 py-0.5 text-[10px]"
                        >
                          {atLimit ? `${inCartQty} MAX` : `${inCartQty}×`}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Receipt Slip Cart Column */}
        <aside
          className={`min-w-0 lg:sticky lg:top-5 lg:self-start ${
            mobileShowCart ? 'block' : 'hidden lg:block'
          }`}
        >
          {receiptSlipCart}
        </aside>
      </div>

      {/* Sticky mobile total bar */}
      {!mobileShowCart && totalItems > 0 && (
        <div className="sheet-enter fixed right-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] left-0 z-30 border-t-[1.5px] border-[var(--ink)] bg-[var(--paper)] px-3 py-2 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileShowCart(true)}
            className="ink-btn flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[2px] px-3.5 text-[11px] uppercase tracking-[0.05em]"
          >
            <span key={totalItems} className="pop-in money whitespace-nowrap">
              {totalItems} {totalItems === 1 ? 'item' : 'items'} · Slip
            </span>
            <span className="money text-sm font-bold whitespace-nowrap">
              {formatNairaExact(totalKobo)}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
