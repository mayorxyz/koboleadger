import { db, type KoboLedgerDB, type Product, type SaleItem } from '../db/schema';
import { getLastNDaysKeys, getLocalDateKey, formatShortDayLabel } from './dates';
import { computeSaleProfit } from './sales';

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  salesKobo: number;
  profitKobo: number;
  saleCount: number;
}

export interface BestSeller {
  productId: number;
  name: string;
  qtySold: number;
  revenueKobo: number;
  profitKobo: number;
}

export interface WorstSeller {
  productId: number;
  name: string;
  category: string;
  qtySold: number;
  stock: number;
  revenueKobo: number;
  lastSoldAt: number | null;
}

export interface DeadStockItem {
  productId: number;
  name: string;
  category: string;
  stock: number;
  costKobo: number;
  valueTiedUpKobo: number;
  daysSinceAdded: number;
  daysSinceLastSale: number | null;
}

export interface RestockItem {
  productId: number;
  name: string;
  category: string;
  stock: number;
  lowStockLevel: number;
  suggestedQty: number;
  unitCostKobo: number;
  estimatedCostKobo: number;
  avgDailySales: number;
}

export interface Phase1Reports {
  windowDays: number;
  activeProductsCount: number;
  completedSalesInWindow: number;
  bestByUnits: BestSeller[];
  bestByProfit: BestSeller[];
  worstSellers: WorstSeller[];
  deadStock: DeadStockItem[];
  deadStockTotalValueKobo: number;
  eligibleForDeadStockCount: number;
  ignoredNewProductsCount: number;
  restockItems: RestockItem[];
  restockTotalCostKobo: number;
}

export interface DashboardSummary {
  todayKey: string;
  todaySalesKobo: number;
  todayProfitKobo: number;
  todaySaleCount: number;
  todayItemsSold: number;
  activeProductsCount: number;
  lowStockProducts: Product[];
  outOfStockCount: number;
  last7Days: DailySeriesPoint[];
  bestSellers: BestSeller[];
  totalStockValueKobo: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Allocates a sale's discount proportionally across its line items using whole kobo,
 * ensuring the sum of allocated discounts equals sale.discountKobo exactly.
 */
function allocateDiscountKobo(
  items: SaleItem[],
  subtotalKobo: number,
  discountKobo: number
): number[] {
  if (discountKobo <= 0 || subtotalKobo <= 0 || items.length === 0) {
    return items.map(() => 0);
  }
  let remaining = discountKobo;
  const allocated = items.map((item) => {
    const lineRevenue = item.priceKobo * item.qty;
    const share = Math.floor((discountKobo * lineRevenue) / subtotalKobo);
    remaining -= share;
    return share;
  });

  // Distribute rounding remainder kobo onto the largest line item first
  if (remaining > 0) {
    let bestIdx = 0;
    let bestVal = -1;
    items.forEach((item, idx) => {
      const val = item.priceKobo * item.qty;
      if (val > bestVal) {
        bestVal = val;
        bestIdx = idx;
      }
    });
    allocated[bestIdx] += remaining;
  }

  return allocated;
}

export async function getDashboardSummary(
  now: Date = new Date(),
  database: KoboLedgerDB = db
): Promise<DashboardSummary> {
  const [products, sales, saleItems] = await Promise.all([
    database.products.toArray(),
    database.sales.toArray(),
    database.saleItems.toArray(),
  ]);

  const activeProducts = products.filter((p) => !p.archived);
  const lowStockProducts = activeProducts
    .filter((p) => p.stock <= p.lowStockLevel)
    .sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name));
  const outOfStockCount = activeProducts.filter((p) => p.stock === 0).length;
  const totalStockValueKobo = activeProducts.reduce(
    (sum, p) => sum + p.costKobo * p.stock,
    0
  );

  const itemsBySale = new Map<number, SaleItem[]>();
  for (const item of saleItems) {
    const arr = itemsBySale.get(item.saleId) ?? [];
    arr.push(item);
    itemsBySale.set(item.saleId, arr);
  }

  const todayKey = getLocalDateKey(now);
  const last7Keys = getLastNDaysKeys(7, now);
  const dayBuckets = new Map<string, DailySeriesPoint>();
  for (const key of last7Keys) {
    dayBuckets.set(key, {
      dateKey: key,
      label: formatShortDayLabel(key),
      salesKobo: 0,
      profitKobo: 0,
      saleCount: 0,
    });
  }

  let todaySalesKobo = 0;
  let todayProfitKobo = 0;
  let todaySaleCount = 0;
  let todayItemsSold = 0;

  const sellerMap = new Map<number, BestSeller>();
  const last7KeySet = new Set(last7Keys);

  for (const sale of sales) {
    if (sale.voided) continue;
    const key = getLocalDateKey(sale.createdAt);
    const items = sale.id ? itemsBySale.get(sale.id) ?? [] : [];
    const { profitKobo } = computeSaleProfit(sale.totalKobo, items);

    if (key === todayKey) {
      todaySalesKobo += sale.totalKobo;
      todayProfitKobo += profitKobo;
      todaySaleCount += 1;
      todayItemsSold += items.reduce((sum, i) => sum + i.qty, 0);
    }

    const bucket = dayBuckets.get(key);
    if (bucket) {
      bucket.salesKobo += sale.totalKobo;
      bucket.profitKobo += profitKobo;
      bucket.saleCount += 1;
    }

    if (last7KeySet.has(key)) {
      const discounts = allocateDiscountKobo(items, sale.subtotalKobo, sale.discountKobo);
      items.forEach((item, idx) => {
        const lineRevenue = item.priceKobo * item.qty - discounts[idx];
        const lineProfit = lineRevenue - item.costKobo * item.qty;
        const current = sellerMap.get(item.productId) ?? {
          productId: item.productId,
          name: item.name,
          qtySold: 0,
          revenueKobo: 0,
          profitKobo: 0,
        };
        current.qtySold += item.qty;
        current.revenueKobo += lineRevenue;
        current.profitKobo += lineProfit;
        sellerMap.set(item.productId, current);
      });
    }
  }

  const bestSellers = Array.from(sellerMap.values())
    .sort((a, b) => b.qtySold - a.qtySold || b.revenueKobo - a.revenueKobo)
    .slice(0, 5);

  return {
    todayKey,
    todaySalesKobo,
    todayProfitKobo,
    todaySaleCount,
    todayItemsSold,
    activeProductsCount: activeProducts.length,
    lowStockProducts,
    outOfStockCount,
    last7Days: last7Keys.map((k) => dayBuckets.get(k)!),
    bestSellers,
    totalStockValueKobo,
  };
}

export async function getPhase1Reports(
  options?: { windowDays?: number; now?: Date },
  database: KoboLedgerDB = db
): Promise<Phase1Reports> {
  const windowDays = options?.windowDays ?? 30;
  const now = options?.now ?? new Date();
  const nowMs = now.getTime();
  const windowKeys = new Set(getLastNDaysKeys(windowDays, now));
  const deadCutoffMs = nowMs - 30 * MS_PER_DAY;

  const [products, sales, saleItems, movements] = await Promise.all([
    database.products.toArray(),
    database.sales.toArray(),
    database.saleItems.toArray(),
    database.stockMovements.toArray(),
  ]);

  const activeProducts = products.filter((p) => !p.archived && p.id !== undefined);

  // Earliest movement timestamp fallback for any product missing createdAt
  const earliestMovementByProduct = new Map<number, number>();
  for (const m of movements) {
    const prev = earliestMovementByProduct.get(m.productId);
    if (prev === undefined || m.createdAt < prev) {
      earliestMovementByProduct.set(m.productId, m.createdAt);
    }
  }

  const itemsBySale = new Map<number, SaleItem[]>();
  for (const item of saleItems) {
    const arr = itemsBySale.get(item.saleId) ?? [];
    arr.push(item);
    itemsBySale.set(item.saleId, arr);
  }

  const sellerMap = new Map<number, BestSeller>();
  const lastSaleByProduct = new Map<number, number>();
  const unitsSold30ByProduct = new Map<number, number>();
  const last30Keys = new Set(getLastNDaysKeys(30, now));
  let completedSalesInWindow = 0;

  for (const sale of sales) {
    if (sale.voided) continue;
    const key = getLocalDateKey(sale.createdAt);
    const items = sale.id ? itemsBySale.get(sale.id) ?? [] : [];
    const inWindow = windowKeys.has(key);
    const inLast30 = last30Keys.has(key);

    if (inWindow) completedSalesInWindow += 1;

    const discounts = allocateDiscountKobo(items, sale.subtotalKobo, sale.discountKobo);

    items.forEach((item, idx) => {
      const prevSaleAt = lastSaleByProduct.get(item.productId);
      if (prevSaleAt === undefined || sale.createdAt > prevSaleAt) {
        lastSaleByProduct.set(item.productId, sale.createdAt);
      }

      if (inLast30) {
        unitsSold30ByProduct.set(
          item.productId,
          (unitsSold30ByProduct.get(item.productId) ?? 0) + item.qty
        );
      }

      if (inWindow) {
        const lineRevenue = item.priceKobo * item.qty - discounts[idx];
        const lineProfit = lineRevenue - item.costKobo * item.qty;
        const current = sellerMap.get(item.productId) ?? {
          productId: item.productId,
          name: item.name,
          qtySold: 0,
          revenueKobo: 0,
          profitKobo: 0,
        };
        current.qtySold += item.qty;
        current.revenueKobo += lineRevenue;
        current.profitKobo += lineProfit;
        sellerMap.set(item.productId, current);
      }
    });
  }

  const sellersList = Array.from(sellerMap.values());
  const bestByUnits = [...sellersList]
    .sort((a, b) => b.qtySold - a.qtySold || b.revenueKobo - a.revenueKobo)
    .slice(0, 10);

  const bestByProfit = [...sellersList]
    .sort((a, b) => b.profitKobo - a.profitKobo || b.qtySold - a.qtySold)
    .slice(0, 10);

  // Worst sellers include active products with 0 sales in the window
  const worstSellers: WorstSeller[] = activeProducts
    .map((p) => {
      const stats = sellerMap.get(p.id!);
      return {
        productId: p.id!,
        name: p.name,
        category: p.category,
        qtySold: stats?.qtySold ?? 0,
        stock: p.stock,
        revenueKobo: stats?.revenueKobo ?? 0,
        lastSoldAt: lastSaleByProduct.get(p.id!) ?? null,
      };
    })
    .sort((a, b) => a.qtySold - b.qtySold || b.stock - a.stock || a.name.localeCompare(b.name))
    .slice(0, 10);

  // Dead stock: active products with stock > 0, added >= 30 days ago, unsold for >= 30 days
  const deadStock: DeadStockItem[] = [];
  let eligibleForDeadStockCount = 0;
  let ignoredNewProductsCount = 0;

  for (const p of activeProducts) {
    if (p.stock <= 0) continue;
    const addedAt = p.createdAt ?? earliestMovementByProduct.get(p.id!) ?? nowMs;
    const isOldEnough = addedAt <= deadCutoffMs;

    if (!isOldEnough) {
      ignoredNewProductsCount += 1;
      continue;
    }

    eligibleForDeadStockCount += 1;
    const lastSoldAt = lastSaleByProduct.get(p.id!) ?? null;
    if (lastSoldAt === null || lastSoldAt <= deadCutoffMs) {
      deadStock.push({
        productId: p.id!,
        name: p.name,
        category: p.category,
        stock: p.stock,
        costKobo: p.costKobo,
        valueTiedUpKobo: p.stock * p.costKobo,
        daysSinceAdded: Math.floor((nowMs - addedAt) / MS_PER_DAY),
        daysSinceLastSale:
          lastSoldAt !== null ? Math.floor((nowMs - lastSoldAt) / MS_PER_DAY) : null,
      });
    }
  }

  deadStock.sort(
    (a, b) => b.valueTiedUpKobo - a.valueTiedUpKobo || a.name.localeCompare(b.name)
  );
  const deadStockTotalValueKobo = deadStock.reduce(
    (sum, item) => sum + item.valueTiedUpKobo,
    0
  );

  // Restock list: active products at or below lowStockLevel
  const restockItems: RestockItem[] = activeProducts
    .filter((p) => p.stock <= p.lowStockLevel)
    .map((p) => {
      const sold30 = unitsSold30ByProduct.get(p.id!) ?? 0;
      const avgDailySales = sold30 / 30;
      const targetByThreshold = Math.max(p.lowStockLevel * 2, p.lowStockLevel + 5);
      const targetByDemand = Math.ceil(avgDailySales * 14);
      const targetStock = Math.max(targetByThreshold, targetByDemand);
      const suggestedQty = Math.max(1, targetStock - p.stock);
      return {
        productId: p.id!,
        name: p.name,
        category: p.category,
        stock: p.stock,
        lowStockLevel: p.lowStockLevel,
        suggestedQty,
        unitCostKobo: p.costKobo,
        estimatedCostKobo: suggestedQty * p.costKobo,
        avgDailySales,
      };
    })
    .sort((a, b) => a.stock - b.stock || b.estimatedCostKobo - a.estimatedCostKobo);

  const restockTotalCostKobo = restockItems.reduce(
    (sum, item) => sum + item.estimatedCostKobo,
    0
  );

  return {
    windowDays,
    activeProductsCount: activeProducts.length,
    completedSalesInWindow,
    bestByUnits,
    bestByProfit,
    worstSellers,
    deadStock,
    deadStockTotalValueKobo,
    eligibleForDeadStockCount,
    ignoredNewProductsCount,
    restockItems,
    restockTotalCostKobo,
  };
}
