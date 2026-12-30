import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { KoboLedgerDB } from '../db/schema';
import { createProduct, restockProduct, adjustStock, updateProduct } from '../services/stock';
import { createSale, getSaleWithItems, voidSale } from '../services/sales';
import { eraseAllData, exportBackup, importBackup, validateBackup } from '../services/backup';
import { getDashboardSummary } from '../services/reports';
import { loadDemoData } from '../services/demo';
import { parseNairaToKobo, formatNairaExact } from '../services/money';

let testDb: KoboLedgerDB;

beforeEach(async () => {
  testDb = new KoboLedgerDB(`KoboLedgerTest_${Math.random().toString(36).slice(2)}`);
  await testDb.open();
});

afterEach(async () => {
  await testDb.delete();
});

describe('money helpers', () => {
  it('parses decimal naira strings into exact whole kobo without float drift', () => {
    expect(parseNairaToKobo('0.14')).toBe(14);
    expect(parseNairaToKobo('19.99')).toBe(1999);
    expect(parseNairaToKobo('1,500.5')).toBe(150050);
    expect(parseNairaToKobo('₦250')).toBe(25000);
    expect(parseNairaToKobo('-5')).toBeNull();
    expect(parseNairaToKobo('12.345')).toBeNull();
    expect(formatNairaExact(1999)).toBe('₦19.99');
  });
});

describe('sales and stock transactions', () => {
  it('rejects overselling and rolls back everything atomically', async () => {
    const p1 = await createProduct(
      { name: 'Rice', category: 'Grains', costKobo: 10000, priceKobo: 15000, stock: 5, lowStockLevel: 2 },
      testDb
    );
    const p2 = await createProduct(
      { name: 'Oil', category: 'Cooking', costKobo: 20000, priceKobo: 25000, stock: 2, lowStockLevel: 1 },
      testDb
    );

    await expect(
      createSale(
        {
          items: [
            { productId: p1, qty: 2 },
            { productId: p2, qty: 3 }, // exceeds stock of 2
          ],
          paymentMethod: 'cash',
        },
        testDb
      )
    ).rejects.toThrow(/Not enough stock/);

    expect((await testDb.products.get(p1))?.stock).toBe(5);
    expect((await testDb.products.get(p2))?.stock).toBe(2);
    expect(await testDb.sales.count()).toBe(0);
    expect(await testDb.saleItems.count()).toBe(0);
    expect(await testDb.stockMovements.count()).toBe(2); // opening stock only
  });

  it('prevents bypassing stock check with duplicate product lines in cart', async () => {
    const id = await createProduct(
      { name: 'Water', category: 'Drinks', costKobo: 10000, priceKobo: 15000, stock: 3, lowStockLevel: 1 },
      testDb
    );

    await expect(
      createSale(
        {
          items: [
            { productId: id, qty: 2 },
            { productId: id, qty: 2 }, // combined 4 > 3
          ],
          paymentMethod: 'pos',
        },
        testDb
      )
    ).rejects.toThrow(/Not enough stock/);

    expect((await testDb.products.get(id))?.stock).toBe(3);
  });

  it('rejects discount above subtotal', async () => {
    const id = await createProduct(
      { name: 'Milk', category: 'Beverages', costKobo: 10000, priceKobo: 15000, stock: 10, lowStockLevel: 2 },
      testDb
    );

    await expect(
      createSale(
        {
          items: [{ productId: id, qty: 2 }], // subtotal 30000
          discountKobo: 30001,
          paymentMethod: 'transfer',
        },
        testDb
      )
    ).rejects.toThrow(/Discount cannot be more/);

    expect((await testDb.products.get(id))?.stock).toBe(10);
    expect(await testDb.sales.count()).toBe(0);
  });

  it('counts discounts in profit and keeps snapshot prices after product edits', async () => {
    const id = await createProduct(
      { name: 'Noodles', category: 'Noodles', costKobo: 25000, priceKobo: 35000, stock: 10, lowStockLevel: 2 },
      testDb
    );

    const saleId = await createSale(
      {
        items: [{ productId: id, qty: 2 }], // subtotal 70000, cost 50000
        discountKobo: 5000, // total 65000, profit 15000
        paymentMethod: 'cash',
      },
      testDb
    );

    await updateProduct(
      id,
      { name: 'Noodles Super Pack', category: 'Noodles', costKobo: 30000, priceKobo: 50000, lowStockLevel: 3 },
      testDb
    );

    const sale = await getSaleWithItems(saleId, testDb);
    expect(sale?.items[0].name).toBe('Noodles');
    expect(sale?.items[0].costKobo).toBe(25000);
    expect(sale?.items[0].priceKobo).toBe(35000);
    expect(sale?.totalKobo).toBe(65000);
    expect(sale?.profitKobo).toBe(15000);
  });

  it('voiding twice throws and restores stock only once', async () => {
    const id = await createProduct(
      { name: 'Soap', category: 'Household', costKobo: 15000, priceKobo: 20000, stock: 10, lowStockLevel: 2 },
      testDb
    );

    const saleId = await createSale(
      { items: [{ productId: id, qty: 4 }], paymentMethod: 'cash' },
      testDb
    );
    expect((await testDb.products.get(id))?.stock).toBe(6);

    await voidSale(saleId, 'Customer returned', testDb);
    expect((await testDb.products.get(id))?.stock).toBe(10);

    await expect(voidSale(saleId, 'Retry void', testDb)).rejects.toThrow(/already been voided/);
    expect((await testDb.products.get(id))?.stock).toBe(10);

    const summary = await getDashboardSummary(new Date(), testDb);
    expect(summary.todaySalesKobo).toBe(0);
    expect(summary.todayProfitKobo).toBe(0);
  });

  it('matches stock to the exact sum of movements after restock, correction, and demo load', async () => {
    await loadDemoData(testDb);
    const products = await testDb.products.toArray();
    const firstId = products[0].id!;

    await restockProduct(firstId, 12, 'Supplier delivery', testDb);
    await adjustStock(firstId, (await testDb.products.get(firstId))!.stock - 2, 'Damaged pack', testDb);

    for (const p of await testDb.products.toArray()) {
      const movements = await testDb.stockMovements.where('productId').equals(p.id!).toArray();
      const sum = movements.reduce((acc, m) => acc + m.change, 0);
      expect(sum).toBe(p.stock);
    }
  });

  it('recalculates product cost using weighted average when restocking at a new cost', async () => {
    const id = await createProduct(
      { name: 'Sugar', category: 'Grains', costKobo: 10000, priceKobo: 15000, stock: 10, lowStockLevel: 2 },
      testDb
    );

    // 10 * 10000 + 10 * 14000 = 240000 / 20 = 12000
    await restockProduct(id, 10, 'New price', testDb, 14000);
    let updated = await testDb.products.get(id);
    expect(updated?.stock).toBe(20);
    expect(updated?.costKobo).toBe(12000);

    // Restocking without a new cost leaves average unchanged
    await restockProduct(id, 5, 'Same batch', testDb);
    updated = await testDb.products.get(id);
    expect(updated?.stock).toBe(25);
    expect(updated?.costKobo).toBe(12000);

    // Restocking from zero adopts the new cost directly
    const emptyId = await createProduct(
      { name: 'Salt', category: 'Cooking', costKobo: 5000, priceKobo: 8000, stock: 0, lowStockLevel: 2 },
      testDb
    );
    await restockProduct(emptyId, 4, 'Fresh stock', testDb, 7500);
    expect((await testDb.products.get(emptyId))?.costKobo).toBe(7500);
  });

  it('updates the resell price only when one is provided during restock', async () => {
    const id = await createProduct(
      { name: 'Tea', category: 'Drinks', costKobo: 5000, priceKobo: 8000, stock: 5, lowStockLevel: 1 },
      testDb
    );

    await restockProduct(id, 3, 'Supplier delivery', testDb, undefined, 9500);
    expect((await testDb.products.get(id))?.priceKobo).toBe(9500);

    await restockProduct(id, 2, 'No price change', testDb);
    expect((await testDb.products.get(id))?.priceKobo).toBe(9500);
  });
});

describe('midnight boundaries', () => {
  it('separates sales on either side of local midnight', async () => {
    const id = await createProduct(
      { name: 'Bread', category: 'Bakery', costKobo: 100000, priceKobo: 130000, stock: 10, lowStockLevel: 2 },
      testDb
    );

    const lateNight = new Date(2026, 5, 10, 23, 59, 50).getTime();
    const earlyMorning = new Date(2026, 5, 11, 0, 0, 10).getTime();

    await createSale({ items: [{ productId: id, qty: 1 }], paymentMethod: 'cash', createdAt: lateNight }, testDb);
    await createSale({ items: [{ productId: id, qty: 2 }], paymentMethod: 'cash', createdAt: earlyMorning }, testDb);

    const summary = await getDashboardSummary(new Date(2026, 5, 11, 12, 0, 0), testDb);
    expect(summary.todaySaleCount).toBe(1);
    expect(summary.todaySalesKobo).toBe(260000);
    expect(summary.todayProfitKobo).toBe(60000);

    const yesterday = summary.last7Days.find((d) => d.dateKey === '2026-06-10');
    expect(yesterday?.saleCount).toBe(1);
    expect(yesterday?.salesKobo).toBe(130000);
  });
});

describe('backup and restore', () => {
  it('rejects broken JSON and unrecognized formats', () => {
    expect(validateBackup('{ broken json').ok).toBe(false);
    expect(validateBackup(JSON.stringify({ hello: 'world' })).ok).toBe(false);
    expect(
      validateBackup(
        JSON.stringify({
          format: 'koboledger-backup',
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          tables: {
            products: [{ id: 1, name: 'Bad', category: 'X', costKobo: 12.5, priceKobo: 20, stock: 1, lowStockLevel: 1, archived: false }],
            sales: [],
            saleItems: [],
            stockMovements: [],
            settings: [],
          },
        })
      ).ok
    ).toBe(false);
  });

  it('recovers erased database fully from a valid exported backup', async () => {
    await loadDemoData(testDb);
    const originalProducts = await testDb.products.count();
    const originalSales = await testDb.sales.count();
    const originalMovements = await testDb.stockMovements.count();

    const exported = await exportBackup(testDb);
    const serialized = JSON.stringify(exported);

    await eraseAllData(testDb);
    expect(await testDb.products.count()).toBe(0);
    expect(await testDb.sales.count()).toBe(0);

    const check = validateBackup(serialized);
    expect(check.ok).toBe(true);
    if (!check.ok) return;

    await importBackup(check.payload, testDb);
    expect(await testDb.products.count()).toBe(originalProducts);
    expect(await testDb.sales.count()).toBe(originalSales);
    expect(await testDb.stockMovements.count()).toBe(originalMovements);
  });
});
