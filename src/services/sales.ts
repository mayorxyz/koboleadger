import {
  db,
  type KoboLedgerDB,
  type PaymentMethod,
  type Sale,
  type SaleItem,
} from '../db/schema';

export interface CartLineInput {
  productId: number;
  qty: number;
}

export interface CreateSaleInput {
  items: CartLineInput[];
  discountKobo?: number;
  paymentMethod: PaymentMethod;
  createdAt?: number;
}

export interface SaleWithItems extends Sale {
  items: SaleItem[];
  costTotalKobo: number;
  profitKobo: number;
}

const VALID_PAYMENTS: PaymentMethod[] = ['cash', 'transfer', 'pos'];

export function computeSaleProfit(totalKobo: number, items: Pick<SaleItem, 'costKobo' | 'qty'>[]): {
  costTotalKobo: number;
  profitKobo: number;
} {
  const costTotalKobo = items.reduce((sum, item) => sum + item.costKobo * item.qty, 0);
  return { costTotalKobo, profitKobo: totalKobo - costTotalKobo };
}

/**
 * Atomically records a sale, snapshots item details, decrements stock, and writes movements.
 * If ANY check fails (e.g. insufficient stock or invalid discount), Dexie rolls back everything.
 */
export async function createSale(
  input: CreateSaleInput,
  database: KoboLedgerDB = db
): Promise<number> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new Error('Add at least one product before completing the sale.');
  }

  if (!VALID_PAYMENTS.includes(input.paymentMethod)) {
    throw new Error('Choose a valid payment method (Cash, Transfer, or POS).');
  }

  const discountKobo = input.discountKobo ?? 0;
  if (!Number.isInteger(discountKobo) || discountKobo < 0) {
    throw new Error('Discount cannot be negative.');
  }

  // Merge duplicate product lines so stock checks cannot be bypassed
  const merged = new Map<number, number>();
  for (const line of input.items) {
    if (!Number.isInteger(line.qty) || line.qty <= 0) {
      throw new Error('Every item quantity must be a whole number greater than 0.');
    }
    merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.qty);
  }

  const timestamp = input.createdAt ?? Date.now();

  return database.transaction(
    'rw',
    database.products,
    database.sales,
    database.saleItems,
    database.stockMovements,
    async () => {
      let subtotalKobo = 0;
      const prepared: Array<{
        productId: number;
        name: string;
        qty: number;
        costKobo: number;
        priceKobo: number;
        nextStock: number;
      }> = [];

      for (const [productId, qty] of merged.entries()) {
        const product = await database.products.get(productId);
        if (!product) {
          throw new Error('One of the products in your cart could not be found.');
        }
        if (product.archived) {
          throw new Error(`"${product.name}" is archived and cannot be sold.`);
        }
        if (qty > product.stock) {
          throw new Error(
            `Not enough stock for "${product.name}". Available: ${product.stock}, requested: ${qty}.`
          );
        }
        subtotalKobo += product.priceKobo * qty;
        prepared.push({
          productId,
          name: product.name,
          qty,
          costKobo: product.costKobo,
          priceKobo: product.priceKobo,
          nextStock: product.stock - qty,
        });
      }

      if (discountKobo > subtotalKobo) {
        throw new Error('Discount cannot be more than the sale subtotal.');
      }

      const totalKobo = subtotalKobo - discountKobo;

      const saleId = await database.sales.add({
        createdAt: timestamp,
        subtotalKobo,
        discountKobo,
        totalKobo,
        paymentMethod: input.paymentMethod,
        voided: false,
      });

      for (const line of prepared) {
        await database.saleItems.add({
          saleId,
          productId: line.productId,
          name: line.name,
          qty: line.qty,
          costKobo: line.costKobo,
          priceKobo: line.priceKobo,
        });

        await database.products.update(line.productId, {
          stock: line.nextStock,
        });

        await database.stockMovements.add({
          productId: line.productId,
          change: -line.qty,
          reason: `Sale #${saleId}`,
          createdAt: timestamp,
        });
      }

      return saleId;
    }
  );
}

/**
 * Voids a sale exactly once and returns all sold quantities back to stock.
 */
export async function voidSale(
  saleId: number,
  reason?: string,
  database: KoboLedgerDB = db
): Promise<void> {
  const movementReason = reason?.trim()
    ? `Voided Sale #${saleId}: ${reason.trim()}`
    : `Voided Sale #${saleId}`;

  await database.transaction(
    'rw',
    database.products,
    database.sales,
    database.saleItems,
    database.stockMovements,
    async () => {
      const sale = await database.sales.get(saleId);
      if (!sale) {
        throw new Error('Sale not found.');
      }
      if (sale.voided) {
        throw new Error('This sale has already been voided.');
      }

      const items = await database.saleItems.where('saleId').equals(saleId).toArray();
      const now = Date.now();

      await database.sales.update(saleId, { voided: true });

      for (const item of items) {
        const product = await database.products.get(item.productId);
        if (product) {
          await database.products.update(item.productId, {
            stock: product.stock + item.qty,
          });
        }
        await database.stockMovements.add({
          productId: item.productId,
          change: item.qty,
          reason: movementReason,
          createdAt: now,
        });
      }
    }
  );
}

export async function getSaleWithItems(
  saleId: number,
  database: KoboLedgerDB = db
): Promise<SaleWithItems | null> {
  const sale = await database.sales.get(saleId);
  if (!sale) return null;
  const items = await database.saleItems.where('saleId').equals(saleId).toArray();
  const { costTotalKobo, profitKobo } = computeSaleProfit(sale.totalKobo, items);
  return { ...sale, items, costTotalKobo, profitKobo };
}

export async function listSalesWithItems(
  options?: { start?: number; end?: number; paymentMethod?: PaymentMethod | 'all' },
  database: KoboLedgerDB = db
): Promise<SaleWithItems[]> {
  let sales: Sale[];
  if (options?.start !== undefined && options?.end !== undefined) {
    sales = await database.sales
      .where('createdAt')
      .between(options.start, options.end, true, true)
      .toArray();
  } else {
    sales = await database.sales.toArray();
  }

  if (options?.paymentMethod && options.paymentMethod !== 'all') {
    sales = sales.filter((s) => s.paymentMethod === options.paymentMethod);
  }

  sales.sort((a, b) => b.createdAt - a.createdAt || (b.id ?? 0) - (a.id ?? 0));

  const allItems = await database.saleItems.toArray();
  const bySale = new Map<number, SaleItem[]>();
  for (const item of allItems) {
    const arr = bySale.get(item.saleId) ?? [];
    arr.push(item);
    bySale.set(item.saleId, arr);
  }

  return sales.map((sale) => {
    const items = sale.id ? bySale.get(sale.id) ?? [] : [];
    const { costTotalKobo, profitKobo } = computeSaleProfit(sale.totalKobo, items);
    return { ...sale, items, costTotalKobo, profitKobo };
  });
}

export function formatPaymentMethod(method: PaymentMethod): string {
  switch (method) {
    case 'cash':
      return 'Cash';
    case 'transfer':
      return 'Transfer';
    case 'pos':
      return 'POS';
  }
}
