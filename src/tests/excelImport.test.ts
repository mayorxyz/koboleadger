import 'fake-indexeddb/auto';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KoboLedgerDB, SETTING_KEYS } from '../db/schema';
import { createProduct } from '../services/stock';
import {
  importProductsBatch,
  parseProductsExcelBuffer,
  prepareProductImportTemplateFile,
} from '../services/excelImport';
import { prepareProductsExcelFile } from '../services/excelExport';

let testDb: KoboLedgerDB;

beforeEach(async () => {
  testDb = new KoboLedgerDB(`KoboLedgerImport_${Math.random().toString(36).slice(2)}`);
  await testDb.open();
});

afterEach(async () => {
  await testDb.delete();
});

describe('Excel product import', () => {
  it('generates a template that parses back cleanly with 3 sample products', async () => {
    await testDb.settings.put({ key: SETTING_KEYS.SHOP_NAME, value: 'Peace Store' });
    const tpl = await prepareProductImportTemplateFile(testDb);
    expect(tpl.filename).toMatch(/^peace-store-product-import-template-\d{4}-\d{2}-\d{2}\.xlsx$/);

    const bytes = new Uint8Array(await tpl.blob.arrayBuffer());
    const parsed = await parseProductsExcelBuffer(bytes, testDb);
    expect(parsed.newCount).toBe(3);
    expect(parsed.errorCount).toBe(0);
    expect(parsed.duplicateInFileCount).toBe(0);
    expect(parsed.rows[0]).toMatchObject({
      name: 'Peak Milk Tin 160g',
      category: 'Dairy',
      costKobo: 85000,
      priceKobo: 100000,
      stock: 24,
      lowStockLevel: 6,
      status: 'new',
    });
  });

  it('handles custom headers, Naira strings, duplicates, errors, TOTAL rows, and skip vs update modes', async () => {
    // Seed an existing product: stock 10 @ ₦1,000 cost
    const existingId = await createProduct(
      {
        name: 'Rice 1kg',
        category: 'Grains',
        costKobo: 100000,
        priceKobo: 150000,
        stock: 10,
        lowStockLevel: 5,
      },
      testDb
    );

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['Item Name', 'Group', 'Cost Price', 'Selling Price', 'Qty', 'Reorder Level']);
    // 1. Existing product (case-insensitive match): adding 10 @ ₦1,200 -> weighted avg ₦1,100
    ws.addRow(['rice 1kg', 'Foodstuff', '₦1,200.00', 1600, 10, 8]);
    // 2. Brand new valid product with formula result and default stock/lowStock
    ws.addRow(['Sugar 500g', '', 'NGN 700.50', { formula: '900+50', result: 950 }, '', '']);
    // 3. Duplicate inside same file
    ws.addRow(['Sugar 500g', 'Baking', 700, 950, 5, 2]);
    // 4. Blank row (should be ignored)
    ws.addRow(['', '', '', '', '', '']);
    // 5. Invalid row (bad price & fractional stock)
    ws.addRow(['Bad Item', 'Misc', 100, 'abc', 2.5, 1]);
    // 6. Exported TOTAL summary row (should be ignored)
    ws.addRow(['TOTAL', '', 0, 0, 25, 0]);

    const raw = await wb.xlsx.writeBuffer();
    const parsed = await parseProductsExcelBuffer(raw as ArrayBuffer, testDb);

    expect(parsed.newCount).toBe(1);
    expect(parsed.existingCount).toBe(1);
    expect(parsed.duplicateInFileCount).toBe(1);
    expect(parsed.errorCount).toBe(1);
    expect(parsed.ignoredRowsCount).toBe(1);

    const sugarRow = parsed.rows.find((r) => r.name === 'Sugar 500g' && r.status === 'new')!;
    expect(sugarRow.category).toBe('General');
    expect(sugarRow.costKobo).toBe(70050);
    expect(sugarRow.priceKobo).toBe(95000);
    expect(sugarRow.stock).toBe(0);
    expect(sugarRow.lowStockLevel).toBe(5);

    // Import with "skip" existing mode
    const skipResult = await importProductsBatch(parsed.rows, 'skip', testDb);
    expect(skipResult).toEqual({ addedCount: 1, updatedCount: 0, skippedCount: 3 });

    const riceAfterSkip = await testDb.products.get(existingId);
    expect(riceAfterSkip?.stock).toBe(10);
    expect(riceAfterSkip?.costKobo).toBe(100000);

    // Import with "update" existing mode -> weighted-average cost = (10*100000 + 10*120000)/20 = 110000
    const updateResult = await importProductsBatch(
      parsed.rows.filter((r) => r.status === 'existing'),
      'update',
      testDb
    );
    expect(updateResult).toEqual({ addedCount: 0, updatedCount: 1, skippedCount: 0 });

    const riceAfterUpdate = await testDb.products.get(existingId);
    expect(riceAfterUpdate?.stock).toBe(20);
    expect(riceAfterUpdate?.costKobo).toBe(110000);
    expect(riceAfterUpdate?.priceKobo).toBe(160000);
    expect(riceAfterUpdate?.lowStockLevel).toBe(8);

    const movements = await testDb.stockMovements.where('productId').equals(existingId).toArray();
    expect(movements.some((m) => m.change === 10 && m.reason === 'Excel import restock')).toBe(true);
  });

  it('round-trips an exported Products .xlsx without turning TOTAL ACTIVE STOCK VALUE into an error', async () => {
    await createProduct(
      {
        name: 'Groundnut Oil 1L',
        category: 'Cooking',
        costKobo: 235050,
        priceKobo: 280075,
        stock: 14,
        lowStockLevel: 4,
      },
      testDb
    );
    const products = await testDb.products.toArray();
    const exported = await prepareProductsExcelFile(products, 'All active', testDb);
    const bytes = new Uint8Array(await exported.blob.arrayBuffer());

    const freshDb = new KoboLedgerDB(`KoboLedgerRoundTrip_${Math.random().toString(36).slice(2)}`);
    await freshDb.open();
    try {
      const parsed = await parseProductsExcelBuffer(bytes, freshDb);
      expect(parsed.newCount).toBe(1);
      expect(parsed.errorCount).toBe(0);
      expect(parsed.ignoredRowsCount).toBe(1);
      expect(parsed.rows[0]).toMatchObject({
        name: 'Groundnut Oil 1L',
        category: 'Cooking',
        costKobo: 235050,
        priceKobo: 280075,
        stock: 14,
        lowStockLevel: 4,
        status: 'new',
      });
    } finally {
      await freshDb.delete();
    }
  });

  it('rejects empty, corrupt, and headerless Excel files with clear messages', async () => {
    await expect(parseProductsExcelBuffer(new Uint8Array(0), testDb)).rejects.toThrow(/empty/i);
    await expect(
      parseProductsExcelBuffer(new TextEncoder().encode('not an xlsx zip'), testDb)
    ).rejects.toThrow(/valid \.xlsx/i);

    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Random').addRow(['Foo', 'Bar', 'Baz']);
    const buf = await wb.xlsx.writeBuffer();
    await expect(parseProductsExcelBuffer(buf as ArrayBuffer, testDb)).rejects.toThrow(
      /column headers/i
    );
  });
});
