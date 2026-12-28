import { db, SETTING_KEYS, type KoboLedgerDB, type PaymentMethod } from '../db/schema';
import { createSale } from './sales';
import { createProduct } from './stock';

const DEMO_PRODUCTS = [
  { name: 'Indomie Onion 70g', category: 'Noodles', costKobo: 26000, priceKobo: 35000, targetStock: 68, lowStockLevel: 15, daysOld: 45 },
  { name: 'Peak Milk Sachet 12g', category: 'Beverages', costKobo: 12000, priceKobo: 15000, targetStock: 90, lowStockLevel: 20, daysOld: 45 },
  { name: 'Milo Sachet 20g', category: 'Beverages', costKobo: 13000, priceKobo: 18000, targetStock: 12, lowStockLevel: 15, daysOld: 45 },
  { name: 'Coca-Cola PET 50cl', category: 'Drinks', costKobo: 29000, priceKobo: 40000, targetStock: 36, lowStockLevel: 12, daysOld: 45 },
  { name: 'Eva Water 75cl', category: 'Drinks', costKobo: 17000, priceKobo: 25000, targetStock: 8, lowStockLevel: 12, daysOld: 45 },
  { name: 'Golden Morn 500g', category: 'Grains', costKobo: 195000, priceKobo: 240000, targetStock: 18, lowStockLevel: 5, daysOld: 45 },
  { name: 'Mama Gold Rice 1kg', category: 'Grains', costKobo: 175000, priceKobo: 215000, targetStock: 24, lowStockLevel: 6, daysOld: 45 },
  { name: 'Power Oil 750ml', category: 'Cooking', costKobo: 185000, priceKobo: 225000, targetStock: 4, lowStockLevel: 6, daysOld: 45 },
  { name: 'Gino Tomato Paste 70g', category: 'Cooking', costKobo: 18000, priceKobo: 25000, targetStock: 48, lowStockLevel: 12, daysOld: 45 },
  { name: 'Sunlight Detergent 170g', category: 'Household', costKobo: 32000, priceKobo: 45000, targetStock: 22, lowStockLevel: 8, daysOld: 45 },
  { name: 'Biscuit Shortbread Pack', category: 'Snacks', costKobo: 14000, priceKobo: 20000, targetStock: 34, lowStockLevel: 10, daysOld: 45 },
  { name: 'Bread Sliced Standard', category: 'Bakery', costKobo: 110000, priceKobo: 140000, targetStock: 0, lowStockLevel: 5, daysOld: 45 },
  { name: 'Sardine Tin 125g (Old Batch)', category: 'Canned', costKobo: 85000, priceKobo: 110000, targetStock: 14, lowStockLevel: 4, daysOld: 50 },
];

const DEMO_SALES: Array<{
  daysAgo: number;
  hour: number;
  minute: number;
  paymentMethod: PaymentMethod;
  discountKobo: number;
  lines: Array<{ idx: number; qty: number }>;
}> = [
  { daysAgo: 6, hour: 10, minute: 15, paymentMethod: 'cash', discountKobo: 0, lines: [{ idx: 0, qty: 4 }, { idx: 3, qty: 2 }] },
  { daysAgo: 6, hour: 15, minute: 40, paymentMethod: 'transfer', discountKobo: 10000, lines: [{ idx: 6, qty: 2 }, { idx: 7, qty: 1 }] },
  { daysAgo: 5, hour: 9, minute: 30, paymentMethod: 'cash', discountKobo: 0, lines: [{ idx: 1, qty: 3 }, { idx: 2, qty: 3 }, { idx: 11, qty: 2 }] },
  { daysAgo: 5, hour: 18, minute: 5, paymentMethod: 'pos', discountKobo: 0, lines: [{ idx: 5, qty: 1 }, { idx: 8, qty: 4 }] },
  { daysAgo: 4, hour: 11, minute: 20, paymentMethod: 'transfer', discountKobo: 20000, lines: [{ idx: 6, qty: 3 }, { idx: 9, qty: 2 }] },
  { daysAgo: 4, hour: 17, minute: 45, paymentMethod: 'cash', discountKobo: 0, lines: [{ idx: 3, qty: 3 }, { idx: 4, qty: 4 }, { idx: 10, qty: 3 }] },
  { daysAgo: 3, hour: 12, minute: 10, paymentMethod: 'pos', discountKobo: 0, lines: [{ idx: 0, qty: 6 }, { idx: 8, qty: 3 }, { idx: 7, qty: 1 }] },
  { daysAgo: 2, hour: 8, minute: 55, paymentMethod: 'cash', discountKobo: 0, lines: [{ idx: 1, qty: 4 }, { idx: 2, qty: 2 }, { idx: 11, qty: 3 }] },
  { daysAgo: 2, hour: 16, minute: 22, paymentMethod: 'transfer', discountKobo: 15000, lines: [{ idx: 5, qty: 2 }, { idx: 9, qty: 1 }] },
  { daysAgo: 1, hour: 10, minute: 48, paymentMethod: 'cash', discountKobo: 0, lines: [{ idx: 3, qty: 4 }, { idx: 10, qty: 4 }] },
  { daysAgo: 1, hour: 19, minute: 12, paymentMethod: 'pos', discountKobo: 0, lines: [{ idx: 6, qty: 2 }, { idx: 8, qty: 3 }, { idx: 7, qty: 2 }] },
  { daysAgo: 0, hour: 9, minute: 18, paymentMethod: 'cash', discountKobo: 0, lines: [{ idx: 1, qty: 3 }, { idx: 2, qty: 5 }, { idx: 11, qty: 5 }] },
  { daysAgo: 0, hour: 11, minute: 42, paymentMethod: 'transfer', discountKobo: 10000, lines: [{ idx: 6, qty: 2 }, { idx: 4, qty: 4 }] },
  { daysAgo: 0, hour: 14, minute: 5, paymentMethod: 'pos', discountKobo: 0, lines: [{ idx: 7, qty: 2 }, { idx: 5, qty: 1 }, { idx: 10, qty: 3 }] },
];

export async function loadDemoData(database: KoboLedgerDB = db): Promise<void> {
  const existingCount = await database.products.count();
  if (existingCount > 0) {
    throw new Error('Erase existing data in Settings before loading demo data.');
  }

  await database.settings.put({
    key: SETTING_KEYS.SHOP_NAME,
    value: 'Adebayo Provision Store',
  });

  // Compute exact total sold per product so openingStock - sold === targetStock
  // and every product's stock strictly equals the sum of its stockMovements.
  const soldByIdx = new Array(DEMO_PRODUCTS.length).fill(0);
  for (const s of DEMO_SALES) {
    for (const l of s.lines) {
      soldByIdx[l.idx] += l.qty;
    }
  }

  const nowMs = Date.now();
  const ids: number[] = [];
  for (let i = 0; i < DEMO_PRODUCTS.length; i++) {
    const item = DEMO_PRODUCTS[i];
    const openingStock = item.targetStock + soldByIdx[i];
    const id = await createProduct(
      {
        name: item.name,
        category: item.category,
        costKobo: item.costKobo,
        priceKobo: item.priceKobo,
        stock: openingStock,
        lowStockLevel: item.lowStockLevel,
        createdAt: nowMs - item.daysOld * 24 * 60 * 60 * 1000,
      },
      database
    );
    ids.push(id);
  }

  const now = new Date();
  const makeTime = (daysAgo: number, hour: number, minute: number) =>
    new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - daysAgo,
      hour,
      minute,
      0,
      0
    ).getTime();

  for (const s of DEMO_SALES) {
    await createSale(
      {
        createdAt: makeTime(s.daysAgo, s.hour, s.minute),
        paymentMethod: s.paymentMethod,
        discountKobo: s.discountKobo,
        items: s.lines.map((l) => ({ productId: ids[l.idx], qty: l.qty })),
      },
      database
    );
  }
}
