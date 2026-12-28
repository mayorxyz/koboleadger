import ExcelJS from 'exceljs';
import { db, type KoboLedgerDB, type Product } from '../db/schema';
import { getLocalDateKey } from './dates';
import {
  getShopName,
  slugifyShopName,
  type PreparedExcelFile,
} from './excelExport';
import { parseNairaToKobo } from './money';
import { computeWeightedAverageCostKobo } from './stock';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NAIRA_FORMAT = '"₦"#,##0.00;-"₦"#,##0.00;"₦"0.00';

const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB safety cap
const MAX_IMPORT_ROWS = 5000;
const DEFAULT_LOW_STOCK_LEVEL = 5;

export type ImportDuplicateMode = 'skip' | 'update';

export type ImportRowStatus =
  | 'new'
  | 'existing'
  | 'duplicate_in_file'
  | 'error';

export interface ParsedImportRow {
  rowNumber: number;
  name: string;
  category: string;
  costKobo: number;
  priceKobo: number;
  stock: number;
  lowStockLevel: number;
  status: ImportRowStatus;
  existingProductId?: number;
  existingStock?: number;
  existingCostKobo?: number;
  error?: string;
}

export interface ParsedImportResult {
  sheetName: string;
  rows: ParsedImportRow[];
  newCount: number;
  existingCount: number;
  duplicateInFileCount: number;
  errorCount: number;
  ignoredRowsCount: number;
  detectedColumns: string[];
}

export interface ImportBatchResult {
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Unwraps ExcelJS cell values (primitives, formula results, rich text, hyperlinks)
 * into either a plain string, number, or null.
 */
function unwrapCellValue(val: ExcelJS.CellValue): string | number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'boolean') return val ? 'true' : 'false';
  if (typeof val === 'string') return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text ?? '').join('');
    }
    if ('result' in val && val.result !== undefined) {
      return unwrapCellValue(val.result as ExcelJS.CellValue);
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
  }
  return String(val);
}

function asCleanString(val: ExcelJS.CellValue): string {
  const unwrapped = unwrapCellValue(val);
  if (unwrapped === null) return '';
  return String(unwrapped).replace(/\s+/g, ' ').trim();
}

function parseMoneyCellKobo(
  val: ExcelJS.CellValue,
  fieldLabel: string
): { kobo: number; error?: string } {
  const unwrapped = unwrapCellValue(val);
  if (unwrapped === null || String(unwrapped).trim() === '') {
    return { kobo: 0, error: `${fieldLabel} is required` };
  }
  if (typeof unwrapped === 'number') {
    if (!Number.isFinite(unwrapped) || unwrapped < 0) {
      return { kobo: 0, error: `${fieldLabel} cannot be negative` };
    }
    const kobo = Math.round(unwrapped * 100);
    if (!Number.isSafeInteger(kobo)) {
      return { kobo: 0, error: `${fieldLabel} is too large` };
    }
    return { kobo };
  }
  const cleaned = String(unwrapped)
    .replace(/\bNGN\b/gi, '')
    .replace(/[,₦\s]/g, '')
    .trim();
  if (cleaned === '') {
    return { kobo: 0, error: `${fieldLabel} is required` };
  }
  const parsed = parseNairaToKobo(cleaned);
  if (parsed === null) {
    return {
      kobo: 0,
      error: `${fieldLabel} ("${String(unwrapped).slice(0, 24)}") is not a valid amount`,
    };
  }
  return { kobo: parsed };
}

function parseWholeIntCell(
  val: ExcelJS.CellValue,
  fieldLabel: string,
  defaultValue: number
): { value: number; error?: string } {
  const unwrapped = unwrapCellValue(val);
  if (unwrapped === null || String(unwrapped).trim() === '') {
    return { value: defaultValue };
  }
  if (typeof unwrapped === 'number') {
    if (!Number.isFinite(unwrapped) || unwrapped < 0) {
      return { value: 0, error: `${fieldLabel} must be 0 or more` };
    }
    if (!Number.isInteger(unwrapped)) {
      // Guard against floating-point noise like 10.000000000000002
      const rounded = Math.round(unwrapped);
      if (Math.abs(unwrapped - rounded) < 1e-6) {
        return { value: rounded };
      }
      return { value: 0, error: `${fieldLabel} must be a whole number` };
    }
    if (!Number.isSafeInteger(unwrapped)) {
      return { value: 0, error: `${fieldLabel} is too large` };
    }
    return { value: unwrapped };
  }
  const cleaned = String(unwrapped).replace(/[,\s]/g, '').trim();
  if (cleaned === '') return { value: defaultValue };
  if (!/^\d+$/.test(cleaned)) {
    return {
      value: 0,
      error: `${fieldLabel} ("${String(unwrapped).slice(0, 20)}") must be a whole number`,
    };
  }
  const num = Number(cleaned);
  if (!Number.isSafeInteger(num) || num < 0) {
    return { value: 0, error: `${fieldLabel} is invalid` };
  }
  return { value: num };
}

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ') // strip "(₦)" or "(required)"
    .replace(/[₦_/\-]+/g, ' ')
    .replace(/[^a-z0-9 ]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type ColumnKey = 'name' | 'category' | 'cost' | 'price' | 'stock' | 'lowStock';

const HEADER_ALIASES: Record<ColumnKey, string[]> = {
  name: [
    'product',
    'product name',
    'item',
    'item name',
    'name',
    'title',
    'description',
    'goods',
  ],
  category: ['category', 'group', 'type', 'department', 'cat'],
  cost: [
    'cost',
    'cost price',
    'unit cost',
    'buying price',
    'buy price',
    'purchase price',
    'wholesale price',
  ],
  price: [
    'price',
    'selling price',
    'sale price',
    'unit price',
    'sell price',
    'retail price',
  ],
  stock: [
    'stock',
    'qty',
    'quantity',
    'current stock',
    'opening stock',
    'in stock',
    'units',
    'count',
  ],
  lowStock: [
    'low stock',
    'low stock level',
    'low stock alert',
    'reorder level',
    'reorder point',
    'min stock',
    'minimum stock',
    'alert level',
  ],
};

function matchHeaderToColumn(headerText: string): ColumnKey | null {
  const norm = normalizeHeader(headerText);
  if (!norm) return null;
  // Exact alias match first
  for (const [key, aliases] of Object.entries(HEADER_ALIASES) as Array<
    [ColumnKey, string[]]
  >) {
    if (aliases.includes(norm)) return key;
  }
  // Ignore derived export columns that contain "stock" or "profit"
  if (norm.includes('stock value') || norm.includes('unit profit')) {
    return null;
  }
  // Safe partial matches for headers like "Product Name *" or "Cost Price NGN"
  if (norm.includes('product') && !norm.includes('id') && !norm.includes('code')) {
    return 'name';
  }
  if (norm.includes('low') && norm.includes('stock')) return 'lowStock';
  if (norm.includes('reorder')) return 'lowStock';
  if (norm.includes('selling') && norm.includes('price')) return 'price';
  if (norm.includes('cost')) return 'cost';
  if (norm.includes('category')) return 'category';
  if (norm.includes('stock') || norm.includes('qty') || norm.includes('quantity')) {
    return 'stock';
  }
  if (norm === 'price' || norm.includes('price')) return 'price';
  return null;
}

function findHeaderRowAndMap(sheet: ExcelJS.Worksheet): {
  headerRowNumber: number;
  columnMap: Partial<Record<ColumnKey, number>>;
  detectedColumns: string[];
} | null {
  const maxScan = Math.min(10, sheet.rowCount);
  for (let r = 1; r <= maxScan; r++) {
    const row = sheet.getRow(r);
    const map: Partial<Record<ColumnKey, number>> = {};
    const detected: string[] = [];
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = asCleanString(cell.value);
      const matched = matchHeaderToColumn(text);
      if (matched && map[matched] === undefined) {
        map[matched] = colNumber;
        detected.push(text);
      }
    });
    if (map.name !== undefined && map.price !== undefined) {
      return { headerRowNumber: r, columnMap: map, detectedColumns: detected };
    }
  }
  return null;
}

function chooseWorksheet(workbook: ExcelJS.Workbook): ExcelJS.Worksheet | null {
  if (workbook.worksheets.length === 0) return null;
  const preferredNames = ['products', 'product list', 'items', 'inventory', 'template'];
  for (const name of preferredNames) {
    const match = workbook.worksheets.find(
      (ws) => ws.name.trim().toLowerCase() === name
    );
    if (match) return match;
  }
  // Fall back to first sheet that contains a valid header row
  for (const ws of workbook.worksheets) {
    if (findHeaderRowAndMap(ws)) return ws;
  }
  return workbook.worksheets[0];
}

function isSummaryOrTotalRow(name: string): boolean {
  const upper = name.trim().toUpperCase();
  return (
    upper === 'TOTAL' ||
    upper === 'GRAND TOTAL' ||
    upper === 'SUMMARY' ||
    upper === 'TOTAL ACTIVE STOCK VALUE' ||
    upper === 'NO PRODUCTS MATCH' ||
    upper.startsWith('TOTAL ')
  );
}

export async function parseProductsExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  database: KoboLedgerDB = db
): Promise<ParsedImportResult> {
  const byteLength =
    buffer instanceof ArrayBuffer ? buffer.byteLength : buffer.byteLength;
  if (byteLength === 0) {
    throw new Error('The selected file is empty.');
  }
  if (byteLength > MAX_IMPORT_BYTES) {
    throw new Error('File is too large. Please upload an Excel file under 10 MB.');
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as ArrayBuffer);
  } catch {
    throw new Error(
      'Could not read this file. Please choose a valid .xlsx Excel file.'
    );
  }

  const sheet = chooseWorksheet(workbook);
  if (!sheet) {
    throw new Error('This Excel file has no sheets.');
  }

  const headerInfo = findHeaderRowAndMap(sheet);
  if (!headerInfo) {
    throw new Error(
      'Could not find the column headers. Make sure the first row includes at least "Product" and "Price" (or download our template).'
    );
  }

  const { headerRowNumber, columnMap, detectedColumns } = headerInfo;
  const existingProducts: Product[] = await database.products.toArray();
  const existingByName = new Map<string, Product>();
  for (const p of existingProducts) {
    existingByName.set(p.name.trim().toLowerCase(), p);
  }

  const seenInFile = new Set<string>();
  const rows: ParsedImportRow[] = [];
  let ignoredRowsCount = 0;

  const totalRows = sheet.rowCount;
  if (totalRows - headerRowNumber > MAX_IMPORT_ROWS) {
    throw new Error(
      `This sheet has too many rows (limit is ${MAX_IMPORT_ROWS.toLocaleString()}). Split it into smaller files.`
    );
  }

  for (let r = headerRowNumber + 1; r <= totalRows; r++) {
    if (r % 200 === 0) await yieldToUi();

    const row = sheet.getRow(r);
    const nameVal = columnMap.name ? row.getCell(columnMap.name).value : null;
    const categoryVal = columnMap.category
      ? row.getCell(columnMap.category).value
      : null;
    const costVal = columnMap.cost ? row.getCell(columnMap.cost).value : null;
    const priceVal = columnMap.price ? row.getCell(columnMap.price).value : null;
    const stockVal = columnMap.stock ? row.getCell(columnMap.stock).value : null;
    const lowStockVal = columnMap.lowStock
      ? row.getCell(columnMap.lowStock).value
      : null;

    const name = asCleanString(nameVal);
    const category = asCleanString(categoryVal) || 'General';
    const hasAnyValue =
      name !== '' ||
      asCleanString(costVal) !== '' ||
      asCleanString(priceVal) !== '' ||
      asCleanString(stockVal) !== '';

    // Skip blank trailing rows
    if (!hasAnyValue) continue;

    // Skip TOTAL rows when re-importing an exported Products sheet
    if (isSummaryOrTotalRow(name)) {
      ignoredRowsCount += 1;
      continue;
    }

    const errors: string[] = [];
    if (!name) errors.push('Product name is required');
    if (name.length > 120) errors.push('Product name is too long (max 120 characters)');

    const costParsed =
      columnMap.cost !== undefined && asCleanString(costVal) !== ''
        ? parseMoneyCellKobo(costVal, 'Cost')
        : { kobo: 0 };
    if (costParsed.error) errors.push(costParsed.error);

    const priceParsed = parseMoneyCellKobo(priceVal, 'Price');
    if (priceParsed.error) errors.push(priceParsed.error);

    const stockParsed = parseWholeIntCell(stockVal, 'Stock', 0);
    if (stockParsed.error) errors.push(stockParsed.error);

    const lowStockParsed = parseWholeIntCell(
      lowStockVal,
      'Low-stock level',
      DEFAULT_LOW_STOCK_LEVEL
    );
    if (lowStockParsed.error) errors.push(lowStockParsed.error);

    const normName = name.toLowerCase();
    let status: ImportRowStatus = 'new';
    let existingProductId: number | undefined;
    let existingStock: number | undefined;
    let existingCostKobo: number | undefined;

    if (errors.length > 0) {
      status = 'error';
    } else if (seenInFile.has(normName)) {
      status = 'duplicate_in_file';
    } else {
      seenInFile.add(normName);
      const existing = existingByName.get(normName);
      if (existing) {
        status = 'existing';
        existingProductId = existing.id;
        existingStock = existing.stock;
        existingCostKobo = existing.costKobo;
      }
    }

    rows.push({
      rowNumber: r,
      name: name || `(Row ${r})`,
      category,
      costKobo: costParsed.kobo,
      priceKobo: priceParsed.kobo,
      stock: stockParsed.value,
      lowStockLevel: lowStockParsed.value,
      status,
      existingProductId,
      existingStock,
      existingCostKobo,
      error: errors.length > 0 ? errors.join(' · ') : undefined,
    });
  }

  let newCount = 0;
  let existingCount = 0;
  let duplicateInFileCount = 0;
  let errorCount = 0;
  for (const row of rows) {
    if (row.status === 'new') newCount += 1;
    else if (row.status === 'existing') existingCount += 1;
    else if (row.status === 'duplicate_in_file') duplicateInFileCount += 1;
    else if (row.status === 'error') errorCount += 1;
  }

  return {
    sheetName: sheet.name,
    rows,
    newCount,
    existingCount,
    duplicateInFileCount,
    errorCount,
    ignoredRowsCount,
    detectedColumns,
  };
}

export async function parseProductsExcelFile(
  file: File,
  database: KoboLedgerDB = db
): Promise<ParsedImportResult> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    throw new Error('Please choose an .xlsx Excel file.');
  }
  const buffer = await file.arrayBuffer();
  return parseProductsExcelBuffer(buffer, database);
}

/**
 * Atomically imports parsed rows into IndexedDB in a single Dexie transaction.
 * Follows whole-kobo money rules, weighted-average cost on existing stock updates,
 * and logs stockMovements audit records.
 */
export async function importProductsBatch(
  rows: ParsedImportRow[],
  duplicateMode: ImportDuplicateMode,
  database: KoboLedgerDB = db
): Promise<ImportBatchResult> {
  const candidates = rows.filter(
    (r) =>
      r.status === 'new' ||
      (r.status === 'existing' && duplicateMode === 'update')
  );
  if (candidates.length === 0) {
    return { addedCount: 0, updatedCount: 0, skippedCount: rows.length };
  }

  const now = Date.now();
  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;

  await database.transaction(
    'rw',
    database.products,
    database.stockMovements,
    async () => {
      for (const row of rows) {
        if (row.status === 'error' || row.status === 'duplicate_in_file') {
          skippedCount += 1;
          continue;
        }

        if (row.status === 'existing') {
          if (duplicateMode === 'skip' || row.existingProductId === undefined) {
            skippedCount += 1;
            continue;
          }
          const existing = await database.products.get(row.existingProductId);
          if (!existing) {
            skippedCount += 1;
            continue;
          }

          if (row.stock > 0) {
            const nextStock = existing.stock + row.stock;
            const nextCostKobo =
              row.costKobo > 0
                ? computeWeightedAverageCostKobo(
                    existing.stock,
                    existing.costKobo,
                    row.stock,
                    row.costKobo
                  )
                : existing.costKobo;
            await database.products.update(row.existingProductId, {
              category: row.category || existing.category,
              costKobo: nextCostKobo,
              priceKobo: row.priceKobo,
              lowStockLevel: row.lowStockLevel,
              stock: nextStock,
              archived: false,
            });
            await database.stockMovements.add({
              productId: row.existingProductId,
              change: row.stock,
              reason: 'Excel import restock',
              createdAt: now,
            });
          } else {
            await database.products.update(row.existingProductId, {
              category: row.category || existing.category,
              costKobo: row.costKobo > 0 ? row.costKobo : existing.costKobo,
              priceKobo: row.priceKobo,
              lowStockLevel: row.lowStockLevel,
            });
          }
          updatedCount += 1;
          continue;
        }

        // New product
        const productId = await database.products.add({
          name: row.name,
          category: row.category || 'General',
          costKobo: row.costKobo,
          priceKobo: row.priceKobo,
          stock: row.stock,
          lowStockLevel: row.lowStockLevel,
          archived: false,
          createdAt: now,
        });

        if (row.stock > 0) {
          await database.stockMovements.add({
            productId,
            change: row.stock,
            reason: 'Opening stock (Excel import)',
            createdAt: now,
          });
        }
        addedCount += 1;
      }
    }
  );

  return { addedCount, updatedCount, skippedCount };
}

/**
 * Generates an offline-ready .xlsx template with example rows and an Instructions sheet.
 */
export async function prepareProductImportTemplateFile(
  database: KoboLedgerDB = db
): Promise<PreparedExcelFile> {
  const shopName = await getShopName(database);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = shopName;
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Products', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Product', key: 'name', width: 28 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Cost (₦)', key: 'cost', width: 14 },
    { header: 'Price (₦)', key: 'price', width: 14 },
    { header: 'Stock', key: 'stock', width: 12 },
    { header: 'Low-Stock Level', key: 'lowStock', width: 16 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell, col) => {
    cell.font = {
      name: 'Calibri',
      size: 11,
      bold: true,
      color: { argb: 'FFFFFFFF' },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF065F46' },
    };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col >= 3 ? 'right' : 'left',
    };
  });

  const sampleRows = [
    {
      name: 'Peak Milk Tin 160g',
      category: 'Dairy',
      cost: 850,
      price: 1000,
      stock: 24,
      lowStock: 6,
    },
    {
      name: 'Indomie Chicken 70g',
      category: 'Noodles',
      cost: 220,
      price: 300,
      stock: 40,
      lowStock: 10,
    },
    {
      name: 'Golden Penny Spaghetti 500g',
      category: 'Grains',
      cost: 950,
      price: 1200,
      stock: 15,
      lowStock: 5,
    },
  ];

  for (const sample of sampleRows) {
    const row = sheet.addRow(sample);
    row.getCell(3).numFmt = NAIRA_FORMAT;
    row.getCell(4).numFmt = NAIRA_FORMAT;
    row.eachCell((cell) => {
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  }

  sheet.autoFilter = 'A1:F4';

  const info = workbook.addWorksheet('Instructions');
  info.columns = [
    { header: 'Column / Tip', width: 24 },
    { header: 'Details', width: 64 },
  ];
  info.getRow(1).eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });

  const tips: Array<[string, string]> = [
    ['Getting started', 'Replace the 3 example rows on the Products sheet with your own shop items, then save as .xlsx and import into the app.'],
    ['Product (required)', 'Name of the item (up to 120 characters). Duplicate names are detected automatically.'],
    ['Category (optional)', 'Group such as Drinks, Grains, or Toiletries. Blank cells default to "General".'],
    ['Cost (₦) (optional)', 'How much you paid per unit in Naira (e.g. 850 or 850.50). Used to calculate profit.'],
    ['Price (₦) (required)', 'Selling price per unit in Naira (e.g. 1000 or 1250.50).'],
    ['Stock (optional)', 'Opening whole-unit quantity on the shelf (0 or more). Blank cells default to 0.'],
    ['Low-Stock Level (optional)', 'Alert threshold when stock runs low. Blank cells default to 5.'],
    ['Existing products', 'During import you can choose to skip existing items or update their prices and add the new stock using weighted-average cost.'],
  ];
  for (const [k, v] of tips) {
    const row = info.addRow([k, v]);
    row.getCell(1).font = { name: 'Calibri', size: 10, bold: true };
    row.getCell(2).alignment = { wrapText: true };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: XLSX_MIME });
  const filename = `${slugifyShopName(shopName)}-product-import-template-${getLocalDateKey()}.xlsx`;

  return {
    blob,
    filename,
    shopName,
    rowCount: sampleRows.length,
    sheetCount: 2,
    isEmpty: false,
    summaryLine: 'Blank template with 3 sample rows and instructions',
  };
}
