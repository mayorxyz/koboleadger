import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KoboLedgerDB } from '../db/schema';
import { createProduct } from '../services/stock';
import { createSale, voidSale } from '../services/sales';
import { getPhase1Reports } from '../services/reports';
import { getDailyCashPreview, listDailyClosings, saveDailyClosing } from '../services/closing';
import { exportBackup, importBackup, validateBackup, eraseAllData } from '../services/backup';

let testDb: KoboLedgerDB;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  testDb = new KoboLedgerDB(`KoboLedgerP1_${Math.random().toString(36).slice(2)}`);
  await testDb.open();
});

afterEach(async () => {
  await testDb.delete();
});

describe('Dexie v1 to v2 upgrade', () => {
  it('preserves existing v1 records and backfills product.createdAt from earliest movement', async () => {
    const dbName = `KoboLedgerUpgrade_${Math.random().toString(36).slice(2)}`;
    const oldTime = Date.now() - 45 * MS_PER_DAY;

    // Seed a v1 database
    const v1 = new Dexie(dbName);
    v1.version(1).stores({
      products: '++id, name, category, archived',
      sales: '++id, createdAt, paymentMethod, voided',
      saleItems: '++id, saleId, productId',
      stockMovements: '++id, productId, createdAt',
      settings: 'key',
    });
    await v1.open();
    const pid = await v1.table('products').add({
      name: 'Legacy Biscuit',
      category: 'Snacks',
      costKobo: 15000,
      priceKobo: 20000,
      stock: 12,
      lowStockLevel: 4,
      archived: false,
    });
    await v1.table('stockMovements').add({
      productId: pid,
      change: 12,
      reason: 'Opening stock',
      createdAt: oldTime,
    });
    await v1.table('settings').put({ key: 'shopName', value: 'Legacy Shop' });
    v1.close();

    // Re-open with v2 schema
    const v2 = new KoboLedgerDB(dbName);
    await v2.open();
    const upgraded = await v2.products.get(pid as number);
    expect(upgraded?.name).toBe('Legacy Biscuit');
    expect(upgraded?.stock).toBe(12);
    expect(upgraded?.createdAt).toBe(oldTime);
    expect((await v2.settings.get('shopName'))?.value).toBe('Legacy Shop');
    expect(await v2.dailyClosings.count()).toBe(0);
    await v2.delete();
  });

  it('restores legacy v1 backups without dailyClosings or product.createdAt', async () => {
    const oldTime = Date.now() - 40 * MS_PER_DAY;
    const legacyBackup = JSON.stringify({
      format: 'koboledger-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      tables: {
        products: [
          {
            id: 1,
            name: 'Old Tea',
            category: 'Beverages',
            costKobo: 10000,
            priceKobo: 15000,
            stock: 5,
            lowStockLevel: 2,
            archived: false,
          },
        ],
        sales: [],
        saleItems: [],
        stockMovements: [
          { id: 1, productId: 1, change: 5, reason: 'Opening stock', createdAt: oldTime },
        ],
        settings: [{ key: 'shopName', value: 'V1 Shop' }],
      },
    });

    const validation = validateBackup(legacyBackup);
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;

    await importBackup(validation.payload, testDb);
    const p = await testDb.products.get(1);
    expect(p?.name).toBe('Old Tea');
    expect(p?.createdAt).toBe(oldTime);
    expect(await testDb.dailyClosings.count()).toBe(0);
  });
});

describe('Phase 1 reports', () => {
  it('ranks best sellers separately by units and by net profit (with discounts and voided exclusion)', async () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const cheapId = await createProduct(
      { name: 'Sachet Water', category: 'Drinks', costKobo: 4000, priceKobo: 5000, stock: 50, lowStockLevel: 10, createdAt: now.getTime() - 10 * MS_PER_DAY },
      testDb
    );
    const highMarginId = await createProduct(
      { name: 'Olive Oil', category: 'Cooking', costKobo: 100000, priceKobo: 200000, stock: 10, lowStockLevel: 2, createdAt: now.getTime() - 10 * MS_PER_DAY },
      testDb
    );
    const unsoldId = await createProduct(
      { name: 'Slow Jam', category: 'Spreads', costKobo: 50000, priceKobo: 70000, stock: 6, lowStockLevel: 2, createdAt: now.getTime() - 10 * MS_PER_DAY },
      testDb
    );

    // 10 cheap items -> 10,000 kobo profit
    await createSale({ items: [{ productId: cheapId, qty: 10 }], paymentMethod: 'cash', createdAt: now.getTime() - MS_PER_DAY }, testDb);
    // 2 high margin items with 20,000 kobo discount -> 180,000 kobo profit
    await createSale({ items: [{ productId: highMarginId, qty: 2 }], discountKobo: 20000, paymentMethod: 'pos', createdAt: now.getTime() - MS_PER_DAY }, testDb);
    // Voided sale of 50 unsold items should be completely excluded
    const voidedId = await createSale({ items: [{ productId: unsoldId, qty: 5 }], paymentMethod: 'cash', createdAt: now.getTime() }, testDb);
    await voidSale(voidedId, 'Test void', testDb);

    const report = await getPhase1Reports({ windowDays: 30, now }, testDb);
    expect(report.bestByUnits[0].name).toBe('Sachet Water');
    expect(report.bestByUnits[0].qtySold).toBe(10);
    expect(report.bestByProfit[0].name).toBe('Olive Oil');
    expect(report.bestByProfit[0].profitKobo).toBe(180000);
    expect(report.worstSellers[0].name).toBe('Slow Jam');
    expect(report.worstSellers[0].qtySold).toBe(0);
  });

  it('flags 30-day dead stock while ignoring newly added, out-of-stock, and recently sold items', async () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const oldDate = now.getTime() - 45 * MS_PER_DAY;
    const recentDate = now.getTime() - 5 * MS_PER_DAY;

    await createProduct(
      { name: 'Dusty Tin', category: 'Canned', costKobo: 80000, priceKobo: 110000, stock: 5, lowStockLevel: 2, createdAt: oldDate },
      testDb
    );
    await createProduct(
      { name: 'Brand New Item', category: 'Snacks', costKobo: 50000, priceKobo: 70000, stock: 10, lowStockLevel: 2, createdAt: recentDate },
      testDb
    );
    await createProduct(
      { name: 'Zero Stock Old', category: 'Grains', costKobo: 100000, priceKobo: 130000, stock: 0, lowStockLevel: 2, createdAt: oldDate },
      testDb
    );
    const movingId = await createProduct(
      { name: 'Active Soap', category: 'Household', costKobo: 30000, priceKobo: 45000, stock: 8, lowStockLevel: 2, createdAt: oldDate },
      testDb
    );
    await createSale({ items: [{ productId: movingId, qty: 1 }], paymentMethod: 'cash', createdAt: recentDate }, testDb);

    const report = await getPhase1Reports({ windowDays: 30, now }, testDb);
    expect(report.ignoredNewProductsCount).toBe(1);
    expect(report.eligibleForDeadStockCount).toBe(2);
    expect(report.deadStock.map((d) => d.name)).toEqual(['Dusty Tin']);
    expect(report.deadStockTotalValueKobo).toBe(400000);
  });

  it('builds restock list with suggested quantity and exact estimated cost', async () => {
    const now = new Date(2026, 11, 20, 12, 0, 0);
    const pId = await createProduct(
      { name: 'Oil', category: 'Cooking', costKobo: 180000, priceKobo: 220000, stock: 2, lowStockLevel: 6, createdAt: now.getTime() - 40 * MS_PER_DAY },
      testDb
    );
    await createProduct(
      { name: 'Plenty Rice', category: 'Grains', costKobo: 150000, priceKobo: 190000, stock: 20, lowStockLevel: 5, createdAt: now.getTime() - 40 * MS_PER_DAY },
      testDb
    );

    const report = await getPhase1Reports({ windowDays: 30, now }, testDb);
    expect(report.restockItems.length).toBe(1);
    expect(report.restockItems[0].productId).toBe(pId);
    // Target = max(6*2, 6+5) = 12; suggested = 12 - 2 = 10
    expect(report.restockItems[0].suggestedQty).toBe(10);
    expect(report.restockItems[0].estimatedCostKobo).toBe(1800000);
    expect(report.restockTotalCostKobo).toBe(1800000);
  });
});

describe('Daily closing', () => {
  it('reconciles expected cash (float + non-voided cash sales only) against counted cash and backs up cleanly', async () => {
    const dateKey = '2026-12-20';
    const ts = new Date(2026, 11, 20, 14, 0, 0).getTime();
    const id = await createProduct(
      { name: 'Milk', category: 'Beverages', costKobo: 10000, priceKobo: 20000, stock: 20, lowStockLevel: 5, createdAt: ts },
      testDb
    );

    // Cash: 3 * 20000 = 60000
    await createSale({ items: [{ productId: id, qty: 3 }], paymentMethod: 'cash', createdAt: ts }, testDb);
    // Transfer & POS should NOT be included in expected cash
    await createSale({ items: [{ productId: id, qty: 2 }], paymentMethod: 'transfer', createdAt: ts }, testDb);
    await createSale({ items: [{ productId: id, qty: 1 }], paymentMethod: 'pos', createdAt: ts }, testDb);
    // Voided cash sale should NOT be included
    const voided = await createSale({ items: [{ productId: id, qty: 2 }], paymentMethod: 'cash', createdAt: ts }, testDb);
    await voidSale(voided, 'Wrong entry', testDb);

    const preview = await getDailyCashPreview(dateKey, testDb);
    expect(preview.cashSalesKobo).toBe(60000);
    expect(preview.transferSalesKobo).toBe(40000);
    expect(preview.posSalesKobo).toBe(20000);
    expect(preview.voidedCount).toBe(1);

    const saved = await saveDailyClosing(
      { dateKey, openingFloatKobo: 50000, countedCashKobo: 105000, note: 'Short ₦50' },
      testDb
    );
    expect(saved.expectedCashKobo).toBe(110000);
    expect(saved.differenceKobo).toBe(-5000);

    // Updating same date keeps a single record for dateKey
    await saveDailyClosing(
      { dateKey, openingFloatKobo: 50000, countedCashKobo: 110000, note: 'Recounted exact' },
      testDb
    );
    const history = await listDailyClosings(10, testDb);
    expect(history.length).toBe(1);
    expect(history[0].differenceKobo).toBe(0);

    // Backup and restore includes dailyClosings
    const exported = await exportBackup(testDb);
    const raw = JSON.stringify(exported);
    await eraseAllData(testDb);
    expect(await testDb.dailyClosings.count()).toBe(0);
    const check = validateBackup(raw);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    await importBackup(check.payload, testDb);
    expect(await testDb.dailyClosings.count()).toBe(1);
  });
});
