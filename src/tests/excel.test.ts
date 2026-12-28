import 'fake-indexeddb/auto';
import ExcelJS from 'exceljs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KoboLedgerDB, SETTING_KEYS } from '../db/schema';
import { createProduct } from '../services/stock';
import { createSale, voidSale } from '../services/sales';
import {
  buildExcelReportWorkbook,
  prepareDailyClosingsExcelFile,
  prepareDeadStockExcelFile,
  prepareEverythingExcelFile,
  prepareProductsExcelFile,
  prepareRestockExcelFile,
  prepareSalesExcelFile,
  prepareSellersExcelFile,
  prepareStockHistoryExcelFile,
} from '../services/excelExport';
import { getPhase1Reports } from '../services/reports';

// Valid 1x1 white PNG data URL for verifying image embedding inside the .xlsx archive
const TINY_PNG_BASE64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC';

let testDb: KoboLedgerDB;

beforeEach(async () => {
  testDb = new KoboLedgerDB(`KoboLedgerExcel_${Math.random().toString(36).slice(2)}`);
  await testDb.open();
});

afterEach(async () => {
  await testDb.delete();
});

describe('Excel export', () => {
  it('writes a valid .xlsx archive with 6 formatted sheets, Naira conversion, voided exclusion, and embedded images', async () => {
    await testDb.settings.put({ key: SETTING_KEYS.SHOP_NAME, value: 'Test Mart' });

    const ts1 = new Date(2026, 11, 18, 10, 0, 0).getTime();
    const ts2 = new Date(2026, 11, 19, 14, 30, 0).getTime();

    const p1 = await createProduct(
      {
        name: 'Rice 1kg',
        category: 'Grains',
        costKobo: 150000, // ₦1,500.00
        priceKobo: 200000, // ₦2,000.00
        stock: 10,
        lowStockLevel: 12, // triggers restock!
        createdAt: ts1,
      },
      testDb
    );

    // Completed sale: 2 x ₦2,000 - ₦200 discount = ₦3,800; cost = ₦3,000; profit = ₦800
    await createSale(
      {
        items: [{ productId: p1, qty: 2 }],
        discountKobo: 20000,
        paymentMethod: 'cash',
        createdAt: ts1,
      },
      testDb
    );

    // Voided sale: should NOT count in totals
    const voidedSaleId = await createSale(
      {
        items: [{ productId: p1, qty: 3 }],
        paymentMethod: 'pos',
        createdAt: ts2,
      },
      testDb
    );
    await voidSale(voidedSaleId, 'Customer changed mind', testDb);

    // Expense: ₦300.00 -> net profit = ₦800 - ₦300 = ₦500.00
    await testDb.expenses.add({
      dateKey: '2026-12-19',
      category: 'Transport',
      description: 'Fuel for generator',
      amountKobo: 30000,
      createdAt: ts2,
    });

    const { workbook, filename, isEmpty } = await buildExcelReportWorkbook(
      '2026-12-18',
      '2026-12-20',
      testDb,
      {
        dailyChartBase64: TINY_PNG_BASE64,
        topProductsChartBase64: TINY_PNG_BASE64,
      }
    );

    expect(isEmpty).toBe(false);
    expect(filename).toBe('test-mart-report-2026-12-18-to-2026-12-20.xlsx');

    const rawBuffer = await workbook.xlsx.writeBuffer();
    const bytes = new Uint8Array(rawBuffer as ArrayBuffer);

    // Verify OOXML ZIP magic header (PK\x03\x04)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // Write to a real temp file and re-load it independently to prove Excel readability
    const tmpPath = path.join(os.tmpdir(), filename);
    fs.writeFileSync(tmpPath, Buffer.from(bytes));

    try {
      const reloaded = new ExcelJS.Workbook();
      await reloaded.xlsx.readFile(tmpPath);

      expect(reloaded.worksheets.map((ws) => ws.name)).toEqual([
        'Summary',
        'Sales',
        'Sale Items',
        'Products',
        'Restock',
        'Expenses',
      ]);

      // Verify Summary sheet values (converted kobo -> naira, voided excluded, net profit after expenses)
      const summary = reloaded.getWorksheet('Summary')!;
      expect(summary.getCell('A1').font?.bold).toBe(true);
      expect(summary.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });

      const summaryMap = new Map<string, unknown>();
      summary.eachRow((row, rowNumber) => {
        if (rowNumber > 1) summaryMap.set(String(row.getCell(1).value), row.getCell(2).value);
      });
      expect(summaryMap.get('Shop name')).toBe('Test Mart');
      expect(summaryMap.get('Completed sales (voided excluded)')).toBe(1);
      expect(summaryMap.get('Voided sales excluded')).toBe(1);
      expect(summaryMap.get('Total sales (₦)')).toBe(3800);
      expect(summaryMap.get('Gross profit (₦)')).toBe(800);
      expect(summaryMap.get('Total expenses (₦)')).toBe(300);
      expect(summaryMap.get('Net profit (₦)')).toBe(500);

      // Both Chart.js PNG images are embedded on Summary
      expect(summary.getImages().length).toBe(2);

      // Verify Sales sheet headers, freeze, filter, Date format, Naira format, and SUMIF formula result
      const sales = reloaded.getWorksheet('Sales')!;
      expect(sales.getCell('A1').font?.bold).toBe(true);
      expect(sales.autoFilter).toBe('A1:J3');
      expect(sales.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
      expect(sales.getCell('B2').value).toBeInstanceOf(Date);
      expect(sales.getCell('B2').numFmt).toBe('yyyy-mm-dd');
      expect(sales.getCell('C2').value).toBeInstanceOf(Date);
      expect(sales.getCell('C2').numFmt).toBe('yyyy-mm-dd hh:mm');
      expect(sales.getCell('G2').numFmt).toContain('₦');
      expect(sales.getCell('G2').value).toBe(3800);
      expect(sales.getCell('J3').value).toBe('Yes'); // voided row preserved visibly
      const salesTotalCell = sales.getCell('G4').value as { formula?: string; result?: number };
      expect(salesTotalCell.formula).toContain('SUMIF');
      expect(salesTotalCell.result).toBe(3800);

      // Verify Sale Items, Products, Restock, Expenses have frozen header, bold font, and autoFilter
      for (const name of ['Sale Items', 'Products', 'Restock', 'Expenses']) {
        const ws = reloaded.getWorksheet(name)!;
        expect(ws.getCell('A1').font?.bold).toBe(true);
        expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
        expect(ws.autoFilter).toBeTruthy();
      }

      const expenses = reloaded.getWorksheet('Expenses')!;
      expect(expenses.getCell('A2').value).toBeInstanceOf(Date);
      expect(expenses.getCell('A2').numFmt).toBe('yyyy-mm-dd');
      expect(expenses.getCell('D2').value).toBe(300);
      expect(expenses.getCell('D2').numFmt).toContain('₦');
    } finally {
      fs.rmSync(tmpPath, { force: true });
    }
  });

  it('builds a 10-sheet Export everything workbook and flags empty date ranges', async () => {
    await testDb.settings.put({ key: SETTING_KEYS.SHOP_NAME, value: 'Mama Ada Shop' });

    const ts = new Date(2026, 11, 20, 9, 0, 0).getTime();
    const p1 = await createProduct(
      {
        name: 'Beans 1kg',
        category: 'Grains',
        costKobo: 120000,
        priceKobo: 160000,
        stock: 8,
        lowStockLevel: 5,
        createdAt: ts,
      },
      testDb
    );

    const voidId = await createSale(
      {
        items: [{ productId: p1, qty: 2 }],
        paymentMethod: 'transfer',
        createdAt: ts,
      },
      testDb
    );
    await voidSale(voidId, 'Duplicate entry', testDb);

    await testDb.dailyClosings.add({
      dateKey: '2026-12-20',
      openingFloatKobo: 0,
      expectedCashKobo: 500000,
      countedCashKobo: 495000,
      differenceKobo: -5000,
      cashSalesKobo: 500000,
      transferSalesKobo: 0,
      posSalesKobo: 0,
      saleCount: 1,
      note: 'Short by 50 naira',
      closedAt: ts,
    });

    const full = await buildExcelReportWorkbook(
      '2026-12-01',
      '2026-12-31',
      testDb,
      {
        dailyChartBase64: TINY_PNG_BASE64,
        topProductsChartBase64: TINY_PNG_BASE64,
      },
      { includeEverything: true }
    );

    expect(full.filename).toMatch(/^mama-ada-shop-all-data-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(full.workbook.worksheets.map((ws) => ws.name)).toEqual([
      'Summary',
      'Sales',
      'Sale Items',
      'Products',
      'Restock',
      'Expenses',
      'Stock History',
      'Dead Stock',
      'Best & Worst',
      'Daily Closing',
    ]);

    for (const ws of full.workbook.worksheets) {
      expect(ws.getCell('A1').font?.bold).toBe(true);
      expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
      if (ws.name !== 'Summary') {
        expect(ws.autoFilter).toBeTruthy();
      }
    }

    const summaryMap = new Map<string, unknown>();
    full.workbook.getWorksheet('Summary')!.eachRow((row, rowNumber) => {
      if (rowNumber > 1) summaryMap.set(String(row.getCell(1).value), row.getCell(2).value);
    });
    expect(summaryMap.get('Report type')).toBe('Full backup workbook (all data)');
    expect(summaryMap.get('Completed sales (voided excluded)')).toBe(0);
    expect(summaryMap.get('Voided sales excluded')).toBe(1);
    expect(summaryMap.get('Total sales (₦)')).toBe(0);

    const empty = await buildExcelReportWorkbook(
      '2025-01-01',
      '2025-01-05',
      testDb,
      {
        dailyChartBase64: null,
        topProductsChartBase64: null,
      }
    );
    expect(empty.isEmpty).toBe(true);
  });

  it('produces zero self-referencing formulas when exporting an empty shop and runs every scoped export cleanly', async () => {
    const emptyFull = await buildExcelReportWorkbook(
      '2026-12-01',
      '2026-12-05',
      testDb,
      { dailyChartBase64: null, topProductsChartBase64: null },
      { includeEverything: true }
    );

    // Every sheet must have NO formula on row 2 that references row 2 (prevents circular refs)
    for (const ws of emptyFull.workbook.worksheets) {
      ws.eachRow((row, rowNumber) => {
        row.eachCell((cell) => {
          const val = cell.value as { formula?: string } | null;
          if (val && typeof val === 'object' && typeof val.formula === 'string') {
            expect(val.formula).not.toMatch(new RegExp(`\\b[A-Z]+${rowNumber}\\b`));
          }
        });
      });
    }

    // Smoke-test every single scoped Excel exporter
    const report = await getPhase1Reports({ windowDays: 30 }, testDb);
    const dummyProduct = {
      id: 1,
      name: 'Sample Item',
      category: 'General',
      costKobo: 50000,
      priceKobo: 70000,
      stock: 5,
      lowStockLevel: 2,
      archived: false,
      createdAt: Date.now(),
    };

    const files = await Promise.all([
      prepareProductsExcelFile([], 'Empty', testDb),
      prepareSalesExcelFile([], 'Empty', testDb),
      prepareStockHistoryExcelFile(dummyProduct, [], testDb),
      prepareRestockExcelFile([], 0, testDb),
      prepareSellersExcelFile(report, 30, 'units', testDb),
      prepareDeadStockExcelFile(report, testDb),
      prepareDailyClosingsExcelFile([], testDb),
      prepareEverythingExcelFile(testDb),
    ]);

    for (const f of files) {
      const bytes = new Uint8Array(await f.blob.arrayBuffer());
      expect(bytes[0]).toBe(0x50);
      expect(bytes[1]).toBe(0x4b);
      expect(f.filename.endsWith('.xlsx')).toBe(true);
    }
  });
});
