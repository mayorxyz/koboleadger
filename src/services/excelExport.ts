import ExcelJS from 'exceljs';
import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Title,
  type Plugin,
} from 'chart.js';
import {
  db,
  SETTING_KEYS,
  type DailyClosing,
  type KoboLedgerDB,
  type Product,
  type SaleItem,
  type StockMovement,
} from '../db/schema';
import {
  formatDateTime,
  formatShortDayLabel,
  getLocalDateKey,
  getLocalDayBounds,
} from './dates';
import { formatPaymentMethod, type SaleWithItems } from './sales';
import {
  getPhase1Reports,
  type Phase1Reports,
  type RestockItem,
} from './reports';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend, Title);

const NAIRA_FORMAT = '"₦"#,##0.00;-"₦"#,##0.00;"₦"0.00';
const DATE_FORMAT = 'yyyy-mm-dd';
const DATETIME_FORMAT = 'yyyy-mm-dd hh:mm';
const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF065F46' },
};
const HEADER_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 11,
  bold: true,
  color: { argb: 'FFFFFFFF' },
};
const TOTAL_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};
const VOIDED_FONT: Partial<ExcelJS.Font> = {
  name: 'Calibri',
  size: 10,
  italic: true,
  color: { argb: 'FF94A3B8' },
};
const THIN_BORDER: Partial<ExcelJS.Borders> = {
  bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
};

const whiteBackgroundPlugin: Plugin<'bar'> = {
  id: 'whiteBg',
  beforeDraw(chart) {
    const { ctx, width, height } = chart;
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  },
};

export type ExportProgressCallback = (message: string) => void;

export interface PreparedExcelFile {
  blob: Blob;
  filename: string;
  shopName: string;
  rowCount: number;
  sheetCount: number;
  isEmpty: boolean;
  summaryLine: string;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function koboToNaira(kobo: number): number {
  return Math.round(kobo) / 100;
}

/**
 * Packs a local YYYY-MM-DD key into a UTC midnight Date so Excel, Google Sheets,
 * and WPS Office display the exact same calendar date in every timezone.
 */
function dateKeyToExcelDate(dateKey: string): Date | string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return dateKey;
  const [, y, m, d] = match;
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 0, 0, 0));
}

/**
 * Packs a device-local epoch timestamp into a UTC Date with identical wall-clock
 * hours and minutes so Excel/Sheets/WPS display the local sale time accurately.
 */
function epochToExcelDateTime(epochMs: number): Date {
  const d = new Date(epochMs);
  return new Date(
    Date.UTC(
      d.getFullYear(),
      d.getMonth(),
      d.getDate(),
      d.getHours(),
      d.getMinutes(),
      d.getSeconds()
    )
  );
}

export function slugifyShopName(shopName: string): string {
  const cleaned = shopName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || 'shop';
}

export async function getShopName(database: KoboLedgerDB = db): Promise<string> {
  const rec = await database.settings.get(SETTING_KEYS.SHOP_NAME);
  return rec?.value?.trim() || 'KoboLedger';
}

export function getExcelReportFilename(
  startDate: string,
  endDate: string,
  shopName?: string
): string {
  const prefix = shopName ? slugifyShopName(shopName) : 'shop';
  return `${prefix}-report-${startDate}-to-${endDate}.xlsx`;
}

export function getScopedExcelFilename(
  sectionSlug: string,
  shopName: string,
  dateKey = getLocalDateKey()
): string {
  return `${slugifyShopName(shopName)}-${sectionSlug}-${dateKey}.xlsx`;
}

export function canShareExcelFile(prepared?: PreparedExcelFile | null): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof File === 'undefined') return false;
  try {
    const sampleFile = new File(
      [prepared?.blob ?? new Uint8Array([0])],
      prepared?.filename ?? 'report.xlsx',
      { type: XLSX_MIME }
    );
    if (typeof navigator.canShare === 'function') {
      return navigator.canShare({ files: [sampleFile] });
    }
    return false;
  } catch {
    return false;
  }
}

export function triggerExcelDownload(prepared: PreparedExcelFile): void {
  const url = URL.createObjectURL(prepared.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = prepared.filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Delay revoke slightly so Android Chrome / iOS Safari / WPS finish reading the blob
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function shareExcelFile(
  prepared: PreparedExcelFile
): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShareExcelFile(prepared)) return 'unsupported';
  try {
    const file = new File([prepared.blob], prepared.filename, { type: XLSX_MIME });
    await navigator.share({
      title: `${prepared.shopName} — Excel Report`,
      text: `${prepared.shopName}: ${prepared.summaryLine}`,
      files: [file],
    });
    return 'shared';
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
    throw err;
  }
}

async function workbookToPreparedFile(
  workbook: ExcelJS.Workbook,
  meta: Omit<PreparedExcelFile, 'blob'>,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Packaging Excel file…');
  await yieldToUi();
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: XLSX_MIME });
  return { ...meta, blob };
}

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
    const share = Math.floor((discountKobo * (item.priceKobo * item.qty)) / subtotalKobo);
    remaining -= share;
    return share;
  });
  if (remaining > 0) {
    let bestIdx = 0;
    let bestVal = -1;
    items.forEach((it, idx) => {
      const val = it.priceKobo * it.qty;
      if (val > bestVal) {
        bestVal = val;
        bestIdx = idx;
      }
    });
    allocated[bestIdx] += remaining;
  }
  return allocated;
}

function enumerateDateKeys(startDate: string, endDate: string): string[] {
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const cursor = new Date(sy, sm - 1, sd, 12, 0, 0);
  const end = new Date(ey, em - 1, ed, 12, 0, 0);
  const keys: string[] = [];
  let safety = 0;
  while (cursor.getTime() <= end.getTime() && safety < 2000) {
    keys.push(getLocalDateKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
    safety += 1;
  }
  return keys;
}

function renderBarChartPng(options: {
  title: string;
  labels: string[];
  datasets: Array<{ label: string; data: number[]; backgroundColor: string }>;
  horizontal?: boolean;
  isMoney?: boolean;
  height?: number;
}): string | null {
  if (typeof document === 'undefined' || options.labels.length === 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = options.height ?? 420;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const isHorizontal = Boolean(options.horizontal);
  const isMoney = options.isMoney !== false;

  const formatTick = (value: string | number) => {
    const num = Number(value);
    return isMoney ? `₦${num.toLocaleString('en-NG')}` : `${num.toLocaleString('en-NG')}`;
  };

  const chart = new Chart(ctx, {
    type: 'bar',
    plugins: [whiteBackgroundPlugin],
    data: {
      labels: options.labels,
      datasets: options.datasets.map((ds) => ({ ...ds, borderRadius: 3 })),
    },
    options: {
      indexAxis: isHorizontal ? 'y' : 'x',
      responsive: false,
      animation: false,
      devicePixelRatio: 1,
      layout: { padding: 16 },
      plugins: {
        title: {
          display: true,
          text: options.title,
          color: '#0F172A',
          font: { family: 'sans-serif', size: 16, weight: 'bold' },
          padding: { bottom: 12 },
        },
        legend: {
          position: 'top',
          labels: { color: '#334155', font: { family: 'sans-serif', size: 12 } },
        },
      },
      scales: {
        x: {
          beginAtZero: isHorizontal,
          grid: { display: isHorizontal, color: '#E2E8F0' },
          ticks: {
            color: '#475569',
            maxRotation: isHorizontal ? 0 : 45,
            autoSkip: true,
            maxTicksLimit: 18,
            font: { size: 11 },
            ...(isHorizontal ? { callback: formatTick } : {}),
          },
        },
        y: {
          beginAtZero: !isHorizontal,
          grid: { display: !isHorizontal, color: '#E2E8F0' },
          ticks: {
            color: isHorizontal ? '#0F172A' : '#475569',
            font: { size: 11 },
            ...(!isHorizontal ? { callback: formatTick } : {}),
          },
        },
      },
    },
  });

  const dataUrl = canvas.toDataURL('image/png');
  chart.destroy();
  return dataUrl;
}

function renderDailyChartPng(
  shopName: string,
  daily: Array<{ dateKey: string; salesKobo: number; profitKobo: number }>
): string | null {
  if (daily.length === 0) return null;
  const maxPoints = 60;
  const series = daily.length > maxPoints ? daily.slice(-maxPoints) : daily;
  return renderBarChartPng({
    title: `${shopName} — Daily Sales & Profit (Voided Excluded)`,
    labels: series.map((d) =>
      series.length > 14 ? d.dateKey.slice(5) : formatShortDayLabel(d.dateKey)
    ),
    datasets: [
      {
        label: 'Sales (₦)',
        data: series.map((d) => koboToNaira(d.salesKobo)),
        backgroundColor: '#0F172A',
      },
      {
        label: 'Profit (₦)',
        data: series.map((d) => koboToNaira(d.profitKobo)),
        backgroundColor: '#047857',
      },
    ],
  });
}

function renderTopProductsChartPng(
  shopName: string,
  topProducts: Array<{ name: string; revenueKobo: number; profitKobo: number }>
): string | null {
  if (topProducts.length === 0) return null;
  return renderBarChartPng({
    title: `${shopName} — Top ${topProducts.length} Products (Net Sales & Profit)`,
    labels: topProducts.map((p) =>
      p.name.length > 26 ? `${p.name.slice(0, 25)}…` : p.name
    ),
    datasets: [
      {
        label: 'Net Sales (₦)',
        data: topProducts.map((p) => koboToNaira(p.revenueKobo)),
        backgroundColor: '#0F172A',
      },
      {
        label: 'Net Profit (₦)',
        data: topProducts.map((p) => koboToNaira(p.profitKobo)),
        backgroundColor: '#047857',
      },
    ],
    horizontal: true,
    height: Math.max(320, topProducts.length * 42 + 120),
  });
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.height = 24;
  row.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
}

function applyRightAlignHeader(row: ExcelJS.Row, colIndices: number[]) {
  for (const col of colIndices) {
    row.getCell(col).alignment = { vertical: 'middle', horizontal: 'right' };
  }
}

function createWorkbook(shopName: string): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${shopName} (KoboLedger)`;
  wb.created = new Date();
  wb.modified = new Date();
  return wb;
}

function addImageToSheet(
  workbook: ExcelJS.Workbook,
  sheet: ExcelJS.Worksheet,
  pngDataUrl: string | null,
  anchorRow: number,
  heightPx = 336
): number {
  if (!pngDataUrl) return anchorRow;
  const imgId = workbook.addImage({ base64: pngDataUrl, extension: 'png' });
  sheet.addImage(imgId, {
    tl: { col: 0, row: anchorRow },
    ext: { width: 720, height: heightPx },
  });
  return anchorRow + Math.ceil(heightPx / 19) + 2;
}

function addSummarySheet(
  workbook: ExcelJS.Workbook,
  rows: Array<{ metric: string; value: string | number; isMoney?: boolean; isBold?: boolean }>,
  sheetName = 'Summary'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'Metric', key: 'metric', width: 34 },
    { header: 'Value', key: 'value', width: 28 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [2]);

  for (const entry of rows) {
    const row = sheet.addRow({ metric: entry.metric, value: entry.value });
    row.getCell(1).border = THIN_BORDER;
    row.getCell(2).border = THIN_BORDER;
    if (entry.isMoney) {
      row.getCell(2).numFmt = NAIRA_FORMAT;
      row.getCell(2).alignment = { horizontal: 'right' };
    } else if (typeof entry.value === 'number') {
      row.getCell(2).numFmt = '#,##0';
      row.getCell(2).alignment = { horizontal: 'right' };
    } else {
      row.getCell(2).alignment = { horizontal: 'right' };
    }
    if (entry.isBold) {
      row.getCell(1).font = { name: 'Calibri', size: 11, bold: true };
      row.getCell(2).font = { name: 'Calibri', size: 11, bold: true };
      row.getCell(1).fill = TOTAL_FILL;
      row.getCell(2).fill = TOTAL_FILL;
    }
  }
  return sheet;
}

function addProductsWorksheet(
  workbook: ExcelJS.Workbook,
  products: Product[],
  sheetName = 'Products'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'ID', key: 'id', width: 8 },
    { header: 'Product', key: 'name', width: 28 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Unit Cost (₦)', key: 'cost', width: 15 },
    { header: 'Selling Price (₦)', key: 'price', width: 16 },
    { header: 'Unit Profit (₦)', key: 'profit', width: 15 },
    { header: 'Stock', key: 'stock', width: 10 },
    { header: 'Low-Stock Level', key: 'lowStock', width: 15 },
    { header: 'Stock Value (₦)', key: 'value', width: 16 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Added Date', key: 'createdAt', width: 14 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [4, 5, 6, 7, 8, 9]);

  const activeProducts = products.filter((p) => !p.archived);
  const activeStockValueKobo = activeProducts.reduce((sum, p) => sum + p.stock * p.costKobo, 0);

  for (const p of products) {
    const row = sheet.addRow({
      id: p.id ?? '',
      name: p.name,
      category: p.category,
      cost: koboToNaira(p.costKobo),
      price: koboToNaira(p.priceKobo),
      profit: koboToNaira(p.priceKobo - p.costKobo),
      stock: p.stock,
      lowStock: p.lowStockLevel,
      value: koboToNaira(p.stock * p.costKobo),
      status: p.archived ? 'Archived' : 'Active',
      createdAt: p.createdAt ? dateKeyToExcelDate(getLocalDateKey(p.createdAt)) : '',
    });
    [4, 5, 6, 9].forEach((c) => {
      row.getCell(c).numFmt = NAIRA_FORMAT;
    });
    if (p.createdAt) row.getCell(11).numFmt = DATE_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
      if (p.archived) cell.font = VOIDED_FONT;
    });
  }

  const lastRow = Math.max(2, products.length + 1);
  sheet.autoFilter = `A1:K${lastRow}`;

  const totalRow = sheet.addRow({
    id: '',
    name: products.length === 0 ? 'No products match' : 'TOTAL ACTIVE STOCK VALUE',
    category: '',
    cost: '',
    price: '',
    profit: '',
    stock:
      products.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastRow},"Active",G2:G${lastRow})`,
            result: activeProducts.reduce((sum, p) => sum + p.stock, 0),
          },
    lowStock: '',
    value:
      products.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastRow},"Active",I2:I${lastRow})`,
            result: koboToNaira(activeStockValueKobo),
          },
    status: 'Active',
    createdAt: '',
  });
  totalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if (col === 9) cell.numFmt = NAIRA_FORMAT;
  });

  return sheet;
}

function addRestockWorksheet(
  workbook: ExcelJS.Workbook,
  restockItems: RestockItem[],
  totalCostKobo: number,
  sheetName = 'Restock'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'Product', key: 'name', width: 28 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'In Stock', key: 'stock', width: 11 },
    { header: 'Low-Stock Level', key: 'lowStock', width: 15 },
    { header: 'Avg Daily Sales (30d)', key: 'avgDaily', width: 19 },
    { header: 'Suggested Order Qty', key: 'qty', width: 18 },
    { header: 'Unit Cost (₦)', key: 'cost', width: 15 },
    { header: 'Estimated Cost (₦)', key: 'total', width: 18 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [3, 4, 5, 6, 7, 8]);

  for (const r of restockItems) {
    const row = sheet.addRow({
      name: r.name,
      category: r.category,
      stock: r.stock,
      lowStock: r.lowStockLevel,
      avgDaily: Number(r.avgDailySales.toFixed(2)),
      qty: r.suggestedQty,
      cost: koboToNaira(r.unitCostKobo),
      total: koboToNaira(r.estimatedCostKobo),
    });
    row.getCell(5).numFmt = '0.00';
    row.getCell(7).numFmt = NAIRA_FORMAT;
    row.getCell(8).numFmt = NAIRA_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  }

  const lastRow = Math.max(2, restockItems.length + 1);
  sheet.autoFilter = `A1:H${lastRow}`;

  const totalRow = sheet.addRow({
    name: restockItems.length === 0 ? 'Nothing needs restocking' : 'TOTAL ESTIMATED RESTOCK',
    category: '',
    stock: '',
    lowStock: '',
    avgDaily: '',
    qty: restockItems.reduce((sum, r) => sum + r.suggestedQty, 0),
    cost: '',
    total:
      restockItems.length === 0
        ? 0
        : {
            formula: `SUM(H2:H${lastRow})`,
            result: koboToNaira(totalCostKobo),
          },
  });
  totalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if (col === 8) cell.numFmt = NAIRA_FORMAT;
  });

  return sheet;
}

function addDeadStockWorksheet(
  workbook: ExcelJS.Workbook,
  phase1: Phase1Reports,
  sheetName = 'Dead Stock'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'Product', key: 'name', width: 28 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Stock', key: 'stock', width: 10 },
    { header: 'Unit Cost (₦)', key: 'cost', width: 15 },
    { header: 'Money Tied Up (₦)', key: 'value', width: 18 },
    { header: 'Days Since Added', key: 'addedDays', width: 16 },
    { header: 'Last Sale', key: 'lastSale', width: 22 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [3, 4, 5, 6]);

  for (const d of phase1.deadStock) {
    const row = sheet.addRow({
      name: d.name,
      category: d.category,
      stock: d.stock,
      cost: koboToNaira(d.costKobo),
      value: koboToNaira(d.valueTiedUpKobo),
      addedDays: d.daysSinceAdded,
      lastSale:
        d.daysSinceLastSale !== null
          ? `${d.daysSinceLastSale} days ago`
          : 'Never sold',
    });
    row.getCell(4).numFmt = NAIRA_FORMAT;
    row.getCell(5).numFmt = NAIRA_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  }

  const lastRow = Math.max(2, phase1.deadStock.length + 1);
  sheet.autoFilter = `A1:G${lastRow}`;

  const totalRow = sheet.addRow({
    name: phase1.deadStock.length === 0 ? 'No dead stock found' : 'TOTAL MONEY TIED UP',
    category: '',
    stock: phase1.deadStock.reduce((sum, d) => sum + d.stock, 0),
    cost: '',
    value:
      phase1.deadStock.length === 0
        ? 0
        : {
            formula: `SUM(E2:E${lastRow})`,
            result: koboToNaira(phase1.deadStockTotalValueKobo),
          },
    addedDays: '',
    lastSale: `${phase1.ignoredNewProductsCount} new items skipped`,
  });
  totalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if (col === 5) cell.numFmt = NAIRA_FORMAT;
  });

  return sheet;
}

function addDailyClosingsWorksheet(
  workbook: ExcelJS.Workbook,
  closings: DailyClosing[],
  sheetName = 'Daily Closing'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'Date', key: 'dateKey', width: 13 },
    { header: 'Opening Float (₦)', key: 'opening', width: 17 },
    { header: 'Cash Sales (₦)', key: 'cashSales', width: 15 },
    { header: 'Expected Cash (₦)', key: 'expected', width: 17 },
    { header: 'Counted Cash (₦)', key: 'counted', width: 17 },
    { header: 'Difference (₦)', key: 'diff', width: 15 },
    { header: 'Transfer (₦)', key: 'transfer', width: 15 },
    { header: 'POS (₦)', key: 'pos', width: 14 },
    { header: 'Completed Sales', key: 'count', width: 15 },
    { header: 'Note', key: 'note', width: 28 },
    { header: 'Saved At', key: 'closedAt', width: 18 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [2, 3, 4, 5, 6, 7, 8, 9]);

  for (const c of closings) {
    const row = sheet.addRow({
      dateKey: dateKeyToExcelDate(c.dateKey),
      opening: koboToNaira(c.openingFloatKobo),
      cashSales: koboToNaira(c.cashSalesKobo),
      expected: koboToNaira(c.expectedCashKobo),
      counted: koboToNaira(c.countedCashKobo),
      diff: koboToNaira(c.differenceKobo),
      transfer: koboToNaira(c.transferSalesKobo),
      pos: koboToNaira(c.posSalesKobo),
      count: c.saleCount,
      note: c.note,
      closedAt: epochToExcelDateTime(c.closedAt),
    });
    row.getCell(1).numFmt = DATE_FORMAT;
    [2, 3, 4, 5, 6, 7, 8].forEach((col) => {
      row.getCell(col).numFmt = NAIRA_FORMAT;
    });
    row.getCell(11).numFmt = DATETIME_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  }

  const lastRow = Math.max(2, closings.length + 1);
  sheet.autoFilter = `A1:K${lastRow}`;
  return sheet;
}

function addStockMovementsWorksheet(
  workbook: ExcelJS.Workbook,
  rows: Array<{ movement: StockMovement; productName: string }>,
  sheetName = 'Stock History'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'Date & Time', key: 'createdAt', width: 19 },
    { header: 'Product', key: 'productName', width: 28 },
    { header: 'Change', key: 'change', width: 12 },
    { header: 'Reason', key: 'reason', width: 34 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [3]);

  for (const { movement, productName } of rows) {
    const row = sheet.addRow({
      createdAt: epochToExcelDateTime(movement.createdAt),
      productName,
      change: movement.change,
      reason: movement.reason,
    });
    row.getCell(1).numFmt = DATETIME_FORMAT;
    row.getCell(3).numFmt = '+#,##0;-#,##0;0';
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  }

  const lastRow = Math.max(2, rows.length + 1);
  sheet.autoFilter = `A1:D${lastRow}`;

  const totalRow = sheet.addRow({
    createdAt: 'NET CHANGE',
    productName: `${rows.length} entries`,
    change:
      rows.length === 0
        ? 0
        : {
            formula: `SUM(C2:C${lastRow})`,
            result: rows.reduce((sum, r) => sum + r.movement.change, 0),
          },
    reason: '',
  });
  totalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if (col === 3) cell.numFmt = '+#,##0;-#,##0;0';
  });

  return sheet;
}

function addBestWorstWorksheet(
  workbook: ExcelJS.Workbook,
  bestItems: Phase1Reports['bestByUnits'],
  worstItems: Phase1Reports['worstSellers'],
  rankLabel: string,
  sheetName = 'Best & Worst'
): ExcelJS.Worksheet {
  const sheet = workbook.addWorksheet(sheetName, {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'List', key: 'list', width: 16 },
    { header: 'Rank', key: 'rank', width: 8 },
    { header: 'Product', key: 'name', width: 28 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Units Sold', key: 'qty', width: 12 },
    { header: 'Net Sales (₦)', key: 'revenue', width: 16 },
    { header: 'Net Profit (₦)', key: 'profit', width: 16 },
    { header: 'Current Stock', key: 'stock', width: 14 },
    { header: 'Last Sold', key: 'lastSold', width: 14 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [2, 5, 6, 7, 8]);

  bestItems.forEach((item, idx) => {
    const row = sheet.addRow({
      list: `Best (${rankLabel})`,
      rank: idx + 1,
      name: item.name,
      category: '',
      qty: item.qtySold,
      revenue: koboToNaira(item.revenueKobo),
      profit: koboToNaira(item.profitKobo),
      stock: '',
      lastSold: '',
    });
    row.getCell(6).numFmt = NAIRA_FORMAT;
    row.getCell(7).numFmt = NAIRA_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  });

  worstItems.forEach((item, idx) => {
    const row = sheet.addRow({
      list: 'Worst sellers',
      rank: idx + 1,
      name: item.name,
      category: item.category,
      qty: item.qtySold,
      revenue: koboToNaira(item.revenueKobo),
      profit: '',
      stock: item.stock,
      lastSold: item.lastSoldAt ? dateKeyToExcelDate(getLocalDateKey(item.lastSoldAt)) : 'Never',
    });
    row.getCell(6).numFmt = NAIRA_FORMAT;
    if (item.lastSoldAt) row.getCell(9).numFmt = DATE_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  });

  const lastRow = Math.max(2, bestItems.length + worstItems.length + 1);
  sheet.autoFilter = `A1:I${lastRow}`;
  return sheet;
}

export interface ExcelChartOverrides {
  dailyChartBase64?: string | null;
  topProductsChartBase64?: string | null;
}

interface BuildReportOptions {
  includeEverything?: boolean;
  onProgress?: ExportProgressCallback;
}

export async function buildExcelReportWorkbook(
  startDate: string,
  endDate: string,
  database: KoboLedgerDB = db,
  chartOverrides?: ExcelChartOverrides,
  options?: BuildReportOptions
): Promise<{
  workbook: ExcelJS.Workbook;
  filename: string;
  shopName: string;
  rowCount: number;
  isEmpty: boolean;
}> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error('Choose valid start and end dates.');
  }
  if (startDate > endDate) {
    throw new Error('Start date cannot be after end date.');
  }

  const onProgress = options?.onProgress;
  onProgress?.('Reading records from this device…');
  await yieldToUi();

  const startBounds = getLocalDayBounds(startDate);
  const endBounds = getLocalDayBounds(endDate);

  const [
    shopName,
    salesRaw,
    allSaleItems,
    products,
    expensesRaw,
    phase1,
    stockMovements,
    dailyClosings,
  ] = await Promise.all([
    getShopName(database),
    database.sales
      .where('createdAt')
      .between(startBounds.start, endBounds.end, true, true)
      .toArray(),
    database.saleItems.toArray(),
    database.products.toArray(),
    database.expenses
      .where('dateKey')
      .between(startDate, endDate, true, true)
      .toArray(),
    getPhase1Reports({ windowDays: 30 }, database),
    options?.includeEverything ? database.stockMovements.toArray() : Promise.resolve([]),
    options?.includeEverything ? database.dailyClosings.toArray() : Promise.resolve([]),
  ]);

  salesRaw.sort((a, b) => a.createdAt - b.createdAt || (a.id ?? 0) - (b.id ?? 0));
  products.sort((a, b) => a.name.localeCompare(b.name));
  expensesRaw.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || (a.id ?? 0) - (b.id ?? 0));

  const productNameById = new Map<number, string>();
  for (const p of products) {
    if (p.id !== undefined) productNameById.set(p.id, p.name);
  }

  const itemsBySale = new Map<number, SaleItem[]>();
  for (const item of allSaleItems) {
    const arr = itemsBySale.get(item.saleId) ?? [];
    arr.push(item);
    itemsBySale.set(item.saleId, arr);
  }

  const dateKeys = enumerateDateKeys(startDate, endDate);
  const dailyMap = new Map<string, { dateKey: string; salesKobo: number; profitKobo: number }>();
  for (const key of dateKeys) {
    dailyMap.set(key, { dateKey: key, salesKobo: 0, profitKobo: 0 });
  }

  const productPerf = new Map<
    number,
    { name: string; qty: number; revenueKobo: number; profitKobo: number }
  >();

  let completedSalesCount = 0;
  let voidedSalesCount = 0;
  let totalSalesKobo = 0;
  let totalCostKobo = 0;
  let totalDiscountKobo = 0;

  interface EnrichedItemRow {
    dateKey: string;
    saleId: number;
    name: string;
    qty: number;
    costKobo: number;
    priceKobo: number;
    grossKobo: number;
    discountKobo: number;
    netKobo: number;
    profitKobo: number;
    voided: boolean;
  }

  const saleRowsData: Array<{
    id: number;
    dateKey: string;
    createdAt: number;
    payment: string;
    subtotalKobo: number;
    discountKobo: number;
    totalKobo: number;
    costKobo: number;
    profitKobo: number;
    voided: boolean;
  }> = [];

  const itemRowsData: EnrichedItemRow[] = [];

  for (const sale of salesRaw) {
    const saleId = sale.id ?? 0;
    const dateKey = getLocalDateKey(sale.createdAt);
    const items = itemsBySale.get(saleId) ?? [];
    const discounts = allocateDiscountKobo(items, sale.subtotalKobo, sale.discountKobo);
    const saleCostKobo = items.reduce((sum, it) => sum + it.costKobo * it.qty, 0);
    const saleProfitKobo = sale.totalKobo - saleCostKobo;

    saleRowsData.push({
      id: saleId,
      dateKey,
      createdAt: sale.createdAt,
      payment: formatPaymentMethod(sale.paymentMethod),
      subtotalKobo: sale.subtotalKobo,
      discountKobo: sale.discountKobo,
      totalKobo: sale.totalKobo,
      costKobo: saleCostKobo,
      profitKobo: saleProfitKobo,
      voided: sale.voided,
    });

    if (sale.voided) {
      voidedSalesCount += 1;
    } else {
      completedSalesCount += 1;
      totalSalesKobo += sale.totalKobo;
      totalCostKobo += saleCostKobo;
      totalDiscountKobo += sale.discountKobo;

      const bucket = dailyMap.get(dateKey);
      if (bucket) {
        bucket.salesKobo += sale.totalKobo;
        bucket.profitKobo += saleProfitKobo;
      }
    }

    items.forEach((item, idx) => {
      const grossKobo = item.priceKobo * item.qty;
      const netKobo = grossKobo - discounts[idx];
      const itemProfitKobo = netKobo - item.costKobo * item.qty;

      itemRowsData.push({
        dateKey,
        saleId,
        name: item.name,
        qty: item.qty,
        costKobo: item.costKobo,
        priceKobo: item.priceKobo,
        grossKobo,
        discountKobo: discounts[idx],
        netKobo,
        profitKobo: itemProfitKobo,
        voided: sale.voided,
      });

      if (!sale.voided) {
        const cur = productPerf.get(item.productId) ?? {
          name: item.name,
          qty: 0,
          revenueKobo: 0,
          profitKobo: 0,
        };
        cur.qty += item.qty;
        cur.revenueKobo += netKobo;
        cur.profitKobo += itemProfitKobo;
        productPerf.set(item.productId, cur);
      }
    });
  }

  const grossProfitKobo = totalSalesKobo - totalCostKobo;
  const totalExpensesKobo = expensesRaw.reduce((sum, ex) => sum + ex.amountKobo, 0);
  const netProfitKobo = grossProfitKobo - totalExpensesKobo;
  const activeStockValueKobo = products
    .filter((p) => !p.archived)
    .reduce((sum, p) => sum + p.stock * p.costKobo, 0);

  const top10Products = Array.from(productPerf.values())
    .sort((a, b) => b.profitKobo - a.profitKobo || b.qty - a.qty)
    .slice(0, 10);

  const dailySeries = dateKeys.map((k) => dailyMap.get(k)!);
  const workbook = createWorkbook(shopName);

  onProgress?.('Drawing charts…');
  await yieldToUi();

  // ---------------------------------------------------------------------------
  // 1. SUMMARY SHEET
  // ---------------------------------------------------------------------------
  const summarySheet = addSummarySheet(workbook, [
    { metric: 'Shop name', value: shopName },
    {
      metric: 'Report type',
      value: options?.includeEverything ? 'Full backup workbook (all data)' : 'Date-range shop report',
    },
    { metric: 'Report period', value: `${startDate} to ${endDate}` },
    { metric: 'Generated at', value: formatDateTime(Date.now()) },
    { metric: 'Completed sales (voided excluded)', value: completedSalesCount },
    { metric: 'Voided sales excluded', value: voidedSalesCount },
    { metric: 'Total sales (₦)', value: koboToNaira(totalSalesKobo), isMoney: true, isBold: true },
    { metric: 'Total discounts given (₦)', value: koboToNaira(totalDiscountKobo), isMoney: true },
    { metric: 'Cost of goods sold (₦)', value: koboToNaira(totalCostKobo), isMoney: true },
    { metric: 'Gross profit (₦)', value: koboToNaira(grossProfitKobo), isMoney: true, isBold: true },
    { metric: 'Total expenses (₦)', value: koboToNaira(totalExpensesKobo), isMoney: true },
    { metric: 'Net profit (₦)', value: koboToNaira(netProfitKobo), isMoney: true, isBold: true },
    {
      metric: 'Current active stock value (cost)',
      value: koboToNaira(activeStockValueKobo),
      isMoney: true,
    },
    {
      metric: 'Estimated restock cost',
      value: koboToNaira(phase1.restockTotalCostKobo),
      isMoney: true,
    },
  ]);

  const dailyPng =
    chartOverrides?.dailyChartBase64 !== undefined
      ? chartOverrides.dailyChartBase64
      : renderDailyChartPng(shopName, dailySeries);

  const topPng =
    chartOverrides?.topProductsChartBase64 !== undefined
      ? chartOverrides.topProductsChartBase64
      : renderTopProductsChartPng(shopName, top10Products);

  let chartRowAnchor = 16;
  if (dailyPng) {
    chartRowAnchor = addImageToSheet(workbook, summarySheet, dailyPng, chartRowAnchor, 336);
  } else {
    summarySheet.getCell(`A${chartRowAnchor + 1}`).value =
      'Daily sales & profit chart: no data or canvas unavailable.';
    chartRowAnchor += 2;
  }

  if (topPng) {
    const imgHeight = Math.max(256, Math.round((top10Products.length * 42 + 120) * 0.8));
    addImageToSheet(workbook, summarySheet, topPng, chartRowAnchor, imgHeight);
  } else if (top10Products.length === 0) {
    summarySheet.getCell(`A${chartRowAnchor + 1}`).value =
      'Top 10 products chart: no completed sales in this date range.';
  }

  onProgress?.('Building spreadsheet sheets…');
  await yieldToUi();

  // ---------------------------------------------------------------------------
  // 2. SALES SHEET
  // ---------------------------------------------------------------------------
  const salesSheet = workbook.addWorksheet('Sales', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  salesSheet.columns = [
    { header: 'Sale #', key: 'id', width: 10 },
    { header: 'Date', key: 'dateKey', width: 13 },
    { header: 'Date & Time', key: 'createdAt', width: 19 },
    { header: 'Payment', key: 'payment', width: 12 },
    { header: 'Subtotal (₦)', key: 'subtotal', width: 15 },
    { header: 'Discount (₦)', key: 'discount', width: 15 },
    { header: 'Total (₦)', key: 'total', width: 15 },
    { header: 'Cost (₦)', key: 'cost', width: 15 },
    { header: 'Profit (₦)', key: 'profit', width: 15 },
    { header: 'Voided', key: 'voided', width: 10 },
  ];
  styleHeaderRow(salesSheet.getRow(1));
  applyRightAlignHeader(salesSheet.getRow(1), [5, 6, 7, 8, 9]);

  for (const s of saleRowsData) {
    const row = salesSheet.addRow({
      id: s.id,
      dateKey: dateKeyToExcelDate(s.dateKey),
      createdAt: epochToExcelDateTime(s.createdAt),
      payment: s.payment,
      subtotal: koboToNaira(s.subtotalKobo),
      discount: koboToNaira(s.discountKobo),
      total: koboToNaira(s.totalKobo),
      cost: koboToNaira(s.costKobo),
      profit: koboToNaira(s.profitKobo),
      voided: s.voided ? 'Yes' : 'No',
    });
    row.getCell(2).numFmt = DATE_FORMAT;
    row.getCell(3).numFmt = DATETIME_FORMAT;
    [5, 6, 7, 8, 9].forEach((c) => {
      row.getCell(c).numFmt = NAIRA_FORMAT;
    });
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
      if (s.voided) cell.font = VOIDED_FONT;
    });
  }

  const lastSaleDataRow = Math.max(2, saleRowsData.length + 1);
  salesSheet.autoFilter = `A1:J${lastSaleDataRow}`;

  const saleTotalRow = salesSheet.addRow({
    id: '',
    dateKey: 'TOTAL',
    createdAt: '(Voided excluded)',
    payment: `${completedSalesCount} sales`,
    subtotal:
      saleRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastSaleDataRow},"No",E2:E${lastSaleDataRow})`,
            result: koboToNaira(totalSalesKobo + totalDiscountKobo),
          },
    discount:
      saleRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastSaleDataRow},"No",F2:F${lastSaleDataRow})`,
            result: koboToNaira(totalDiscountKobo),
          },
    total:
      saleRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastSaleDataRow},"No",G2:G${lastSaleDataRow})`,
            result: koboToNaira(totalSalesKobo),
          },
    cost:
      saleRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastSaleDataRow},"No",H2:H${lastSaleDataRow})`,
            result: koboToNaira(totalCostKobo),
          },
    profit:
      saleRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastSaleDataRow},"No",I2:I${lastSaleDataRow})`,
            result: koboToNaira(grossProfitKobo),
          },
    voided: 'No',
  });
  saleTotalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if ([5, 6, 7, 8, 9].includes(col)) cell.numFmt = NAIRA_FORMAT;
  });

  // ---------------------------------------------------------------------------
  // 3. SALE ITEMS SHEET
  // ---------------------------------------------------------------------------
  const itemsSheet = workbook.addWorksheet('Sale Items', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  itemsSheet.columns = [
    { header: 'Date', key: 'dateKey', width: 13 },
    { header: 'Sale #', key: 'saleId', width: 10 },
    { header: 'Product', key: 'name', width: 28 },
    { header: 'Qty', key: 'qty', width: 9 },
    { header: 'Unit Cost (₦)', key: 'cost', width: 14 },
    { header: 'Unit Price (₦)', key: 'price', width: 14 },
    { header: 'Gross Sales (₦)', key: 'gross', width: 15 },
    { header: 'Discount Share (₦)', key: 'discount', width: 16 },
    { header: 'Net Sales (₦)', key: 'net', width: 15 },
    { header: 'Item Profit (₦)', key: 'profit', width: 15 },
    { header: 'Voided', key: 'voided', width: 10 },
  ];
  styleHeaderRow(itemsSheet.getRow(1));
  applyRightAlignHeader(itemsSheet.getRow(1), [4, 5, 6, 7, 8, 9, 10]);

  for (const it of itemRowsData) {
    const row = itemsSheet.addRow({
      dateKey: dateKeyToExcelDate(it.dateKey),
      saleId: it.saleId,
      name: it.name,
      qty: it.qty,
      cost: koboToNaira(it.costKobo),
      price: koboToNaira(it.priceKobo),
      gross: koboToNaira(it.grossKobo),
      discount: koboToNaira(it.discountKobo),
      net: koboToNaira(it.netKobo),
      profit: koboToNaira(it.profitKobo),
      voided: it.voided ? 'Yes' : 'No',
    });
    row.getCell(1).numFmt = DATE_FORMAT;
    [5, 6, 7, 8, 9, 10].forEach((c) => {
      row.getCell(c).numFmt = NAIRA_FORMAT;
    });
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
      if (it.voided) cell.font = VOIDED_FONT;
    });
  }

  const lastItemRow = Math.max(2, itemRowsData.length + 1);
  itemsSheet.autoFilter = `A1:K${lastItemRow}`;

  const activeItemsQty = itemRowsData
    .filter((i) => !i.voided)
    .reduce((sum, i) => sum + i.qty, 0);
  const itemTotalRow = itemsSheet.addRow({
    dateKey: 'TOTAL',
    saleId: '',
    name: '(Voided excluded)',
    qty:
      itemRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(K2:K${lastItemRow},"No",D2:D${lastItemRow})`,
            result: activeItemsQty,
          },
    cost: '',
    price: '',
    gross:
      itemRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(K2:K${lastItemRow},"No",G2:G${lastItemRow})`,
            result: koboToNaira(totalSalesKobo + totalDiscountKobo),
          },
    discount:
      itemRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(K2:K${lastItemRow},"No",H2:H${lastItemRow})`,
            result: koboToNaira(totalDiscountKobo),
          },
    net:
      itemRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(K2:K${lastItemRow},"No",I2:I${lastItemRow})`,
            result: koboToNaira(totalSalesKobo),
          },
    profit:
      itemRowsData.length === 0
        ? 0
        : {
            formula: `SUMIF(K2:K${lastItemRow},"No",J2:J${lastItemRow})`,
            result: koboToNaira(grossProfitKobo),
          },
    voided: 'No',
  });
  itemTotalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if ([7, 8, 9, 10].includes(col)) cell.numFmt = NAIRA_FORMAT;
  });

  // ---------------------------------------------------------------------------
  // 4. PRODUCTS SHEET
  // ---------------------------------------------------------------------------
  addProductsWorksheet(workbook, products, 'Products');

  // ---------------------------------------------------------------------------
  // 5. RESTOCK SHEET
  // ---------------------------------------------------------------------------
  const restockSheet = addRestockWorksheet(
    workbook,
    phase1.restockItems,
    phase1.restockTotalCostKobo,
    'Restock'
  );
  if (options?.includeEverything && phase1.restockItems.length > 0) {
    const restockPng = renderBarChartPng({
      title: `${shopName} — Estimated Restock Cost`,
      labels: phase1.restockItems
        .slice(0, 12)
        .map((r) => (r.name.length > 24 ? `${r.name.slice(0, 23)}…` : r.name)),
      datasets: [
        {
          label: 'Estimated Cost (₦)',
          data: phase1.restockItems.slice(0, 12).map((r) => koboToNaira(r.estimatedCostKobo)),
          backgroundColor: '#047857',
        },
      ],
      horizontal: true,
      height: Math.max(300, Math.min(12, phase1.restockItems.length) * 38 + 120),
    });
    addImageToSheet(workbook, restockSheet, restockPng, phase1.restockItems.length + 4, 300);
  }

  // ---------------------------------------------------------------------------
  // 6. EXPENSES SHEET
  // ---------------------------------------------------------------------------
  const expensesSheet = workbook.addWorksheet('Expenses', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  expensesSheet.columns = [
    { header: 'Date', key: 'dateKey', width: 14 },
    { header: 'Category', key: 'category', width: 18 },
    { header: 'Description', key: 'description', width: 34 },
    { header: 'Amount (₦)', key: 'amount', width: 16 },
    { header: 'Recorded At', key: 'recordedAt', width: 19 },
  ];
  styleHeaderRow(expensesSheet.getRow(1));
  applyRightAlignHeader(expensesSheet.getRow(1), [4]);

  for (const ex of expensesRaw) {
    const row = expensesSheet.addRow({
      dateKey: dateKeyToExcelDate(ex.dateKey),
      category: ex.category,
      description: ex.description,
      amount: koboToNaira(ex.amountKobo),
      recordedAt: epochToExcelDateTime(ex.createdAt),
    });
    row.getCell(1).numFmt = DATE_FORMAT;
    row.getCell(4).numFmt = NAIRA_FORMAT;
    row.getCell(5).numFmt = DATETIME_FORMAT;
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
    });
  }

  const lastExpenseRow = Math.max(2, expensesRaw.length + 1);
  expensesSheet.autoFilter = `A1:E${lastExpenseRow}`;

  const expenseTotalRow = expensesSheet.addRow({
    dateKey: 'TOTAL',
    category: '',
    description:
      expensesRaw.length === 0
        ? 'No expenses recorded in this date range'
        : `${expensesRaw.length} entries`,
    amount:
      expensesRaw.length === 0
        ? 0
        : {
            formula: `SUM(D2:D${lastExpenseRow})`,
            result: koboToNaira(totalExpensesKobo),
          },
    recordedAt: '',
  });
  expenseTotalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if (col === 4) cell.numFmt = NAIRA_FORMAT;
  });

  // Extra sheets when exporting everything from Settings
  // (No staff PINs or sensitive settings keys are ever included.)
  if (options?.includeEverything) {
    stockMovements.sort((a, b) => a.createdAt - b.createdAt || (a.id ?? 0) - (b.id ?? 0));
    addStockMovementsWorksheet(
      workbook,
      stockMovements.map((m) => ({
        movement: m,
        productName: productNameById.get(m.productId) ?? `Product #${m.productId}`,
      })),
      'Stock History'
    );

    const deadSheet = addDeadStockWorksheet(workbook, phase1, 'Dead Stock');
    if (phase1.deadStock.length > 0) {
      const deadPng = renderBarChartPng({
        title: `${shopName} — Dead Stock Money Tied Up`,
        labels: phase1.deadStock
          .slice(0, 12)
          .map((d) => (d.name.length > 24 ? `${d.name.slice(0, 23)}…` : d.name)),
        datasets: [
          {
            label: 'Tied Up (₦)',
            data: phase1.deadStock.slice(0, 12).map((d) => koboToNaira(d.valueTiedUpKobo)),
            backgroundColor: '#B45309',
          },
        ],
        horizontal: true,
        height: Math.max(280, Math.min(12, phase1.deadStock.length) * 38 + 120),
      });
      addImageToSheet(workbook, deadSheet, deadPng, phase1.deadStock.length + 4, 280);
    }

    addBestWorstWorksheet(
      workbook,
      phase1.bestByProfit,
      phase1.worstSellers,
      '30d Profit',
      'Best & Worst'
    );

    dailyClosings.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    const closingSheet = addDailyClosingsWorksheet(workbook, dailyClosings, 'Daily Closing');
    if (dailyClosings.length > 0) {
      const slice = dailyClosings.slice(-21);
      const closingPng = renderBarChartPng({
        title: `${shopName} — Expected vs Counted Cash`,
        labels: slice.map((c) => c.dateKey.slice(5)),
        datasets: [
          {
            label: 'Expected Cash (₦)',
            data: slice.map((c) => koboToNaira(c.expectedCashKobo)),
            backgroundColor: '#0F172A',
          },
          {
            label: 'Counted Cash (₦)',
            data: slice.map((c) => koboToNaira(c.countedCashKobo)),
            backgroundColor: '#047857',
          },
        ],
      });
      addImageToSheet(workbook, closingSheet, closingPng, dailyClosings.length + 4, 300);
    }
  }

  const filename = options?.includeEverything
    ? getScopedExcelFilename('all-data', shopName)
    : getExcelReportFilename(startDate, endDate, shopName);

  const isEmpty = salesRaw.length === 0 && expensesRaw.length === 0;
  const rowCount = saleRowsData.length + itemRowsData.length + expensesRaw.length;

  return { workbook, filename, shopName, rowCount, isEmpty };
}

export async function prepareExcelReportFile(
  startDate: string,
  endDate: string,
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  const { workbook, filename, shopName, rowCount, isEmpty } = await buildExcelReportWorkbook(
    startDate,
    endDate,
    database,
    undefined,
    { onProgress }
  );
  return workbookToPreparedFile(
    workbook,
    {
      filename,
      shopName,
      rowCount,
      sheetCount: workbook.worksheets.length,
      isEmpty,
      summaryLine: `${startDate} to ${endDate} report (${workbook.worksheets.length} sheets)`,
    },
    onProgress
  );
}

export async function prepareEverythingExcelFile(
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Finding your full record history…');
  const [sales, expenses, closings] = await Promise.all([
    database.sales.toArray(),
    database.expenses.toArray(),
    database.dailyClosings.toArray(),
  ]);

  const todayKey = getLocalDateKey();
  const dateCandidates: string[] = [todayKey];
  for (const s of sales) dateCandidates.push(getLocalDateKey(s.createdAt));
  for (const ex of expenses) dateCandidates.push(ex.dateKey);
  for (const c of closings) dateCandidates.push(c.dateKey);
  dateCandidates.sort();

  const startDate = dateCandidates[0] ?? todayKey;
  const endDate = dateCandidates[dateCandidates.length - 1] ?? todayKey;

  const { workbook, filename, shopName } = await buildExcelReportWorkbook(
    startDate,
    endDate,
    database,
    undefined,
    { includeEverything: true, onProgress }
  );

  const productsCount = await database.products.count();
  const rowCount = sales.length + productsCount + expenses.length + closings.length;

  return workbookToPreparedFile(
    workbook,
    {
      filename,
      shopName,
      rowCount,
      sheetCount: workbook.worksheets.length,
      isEmpty: rowCount === 0,
      summaryLine: `Full backup workbook (${workbook.worksheets.length} sheets, ${startDate} to ${endDate})`,
    },
    onProgress
  );
}

export async function prepareProductsExcelFile(
  products: Product[],
  filterSummary: string,
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing filtered products…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);

  const valueByCat = new Map<string, number>();
  for (const p of products) {
    const key = p.category.trim() || 'Uncategorized';
    valueByCat.set(key, (valueByCat.get(key) ?? 0) + p.stock * p.costKobo);
  }
  const catEntries = Array.from(valueByCat.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);

  const summary = addSummarySheet(workbook, [
    { metric: 'Shop name', value: shopName },
    { metric: 'Export', value: 'Products' },
    { metric: 'Active filter', value: filterSummary },
    { metric: 'Exported at', value: formatDateTime(Date.now()) },
    { metric: 'Products exported', value: products.length },
    {
      metric: 'Total stock value at cost (₦)',
      value: koboToNaira(products.reduce((sum, p) => sum + p.stock * p.costKobo, 0)),
      isMoney: true,
      isBold: true,
    },
  ]);

  if (catEntries.length > 0) {
    onProgress?.('Drawing category stock chart…');
    await yieldToUi();
    const png = renderBarChartPng({
      title: `${shopName} — Stock Value by Category`,
      labels: catEntries.map(([cat]) => cat),
      datasets: [
        {
          label: 'Stock Value (₦)',
          data: catEntries.map(([, val]) => koboToNaira(val)),
          backgroundColor: '#047857',
        },
      ],
    });
    addImageToSheet(workbook, summary, png, 8, 320);
  }

  addProductsWorksheet(workbook, products, 'Products');

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename('products', shopName),
      shopName,
      rowCount: products.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: products.length === 0,
      summaryLine: `${products.length} products (${filterSummary})`,
    },
    onProgress
  );
}

export async function prepareSalesExcelFile(
  sales: SaleWithItems[],
  filterSummary: string,
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing filtered sales…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);

  const activeSales = sales.filter((s) => !s.voided);
  const totalSalesKobo = activeSales.reduce((sum, s) => sum + s.totalKobo, 0);
  const totalProfitKobo = activeSales.reduce((sum, s) => sum + s.profitKobo, 0);
  const totalDiscountKobo = activeSales.reduce((sum, s) => sum + s.discountKobo, 0);
  const totalCostKobo = activeSales.reduce((sum, s) => sum + s.costTotalKobo, 0);

  const dailyTotals = new Map<string, { dateKey: string; salesKobo: number; profitKobo: number }>();
  for (const s of activeSales) {
    const key = getLocalDateKey(s.createdAt);
    const cur = dailyTotals.get(key) ?? { dateKey: key, salesKobo: 0, profitKobo: 0 };
    cur.salesKobo += s.totalKobo;
    cur.profitKobo += s.profitKobo;
    dailyTotals.set(key, cur);
  }
  const orderedDaily = Array.from(dailyTotals.values()).sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey)
  );

  const summary = addSummarySheet(workbook, [
    { metric: 'Shop name', value: shopName },
    { metric: 'Export', value: 'Sales history' },
    { metric: 'Active filter', value: filterSummary },
    { metric: 'Exported at', value: formatDateTime(Date.now()) },
    { metric: 'Completed sales', value: activeSales.length },
    { metric: 'Voided sales (excluded from totals)', value: sales.length - activeSales.length },
    { metric: 'Total sales (₦)', value: koboToNaira(totalSalesKobo), isMoney: true, isBold: true },
    { metric: 'Total discounts (₦)', value: koboToNaira(totalDiscountKobo), isMoney: true },
    { metric: 'Cost of goods (₦)', value: koboToNaira(totalCostKobo), isMoney: true },
    { metric: 'Total profit (₦)', value: koboToNaira(totalProfitKobo), isMoney: true, isBold: true },
  ]);

  if (orderedDaily.length > 0) {
    onProgress?.('Drawing sales chart…');
    await yieldToUi();
    const png = renderDailyChartPng(shopName, orderedDaily);
    addImageToSheet(workbook, summary, png, 12, 320);
  }

  const sheet = workbook.addWorksheet('Sales', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  sheet.columns = [
    { header: 'Sale #', key: 'id', width: 10 },
    { header: 'Date', key: 'dateKey', width: 13 },
    { header: 'Date & Time', key: 'createdAt', width: 19 },
    { header: 'Payment', key: 'payment', width: 12 },
    { header: 'Items', key: 'itemCount', width: 8 },
    { header: 'Subtotal (₦)', key: 'subtotal', width: 15 },
    { header: 'Discount (₦)', key: 'discount', width: 15 },
    { header: 'Total (₦)', key: 'total', width: 15 },
    { header: 'Profit (₦)', key: 'profit', width: 15 },
    { header: 'Voided', key: 'voided', width: 10 },
  ];
  styleHeaderRow(sheet.getRow(1));
  applyRightAlignHeader(sheet.getRow(1), [5, 6, 7, 8, 9]);

  for (const s of sales) {
    const row = sheet.addRow({
      id: s.id ?? 0,
      dateKey: dateKeyToExcelDate(getLocalDateKey(s.createdAt)),
      createdAt: epochToExcelDateTime(s.createdAt),
      payment: formatPaymentMethod(s.paymentMethod),
      itemCount: s.items.reduce((sum, i) => sum + i.qty, 0),
      subtotal: koboToNaira(s.subtotalKobo),
      discount: koboToNaira(s.discountKobo),
      total: koboToNaira(s.totalKobo),
      profit: koboToNaira(s.profitKobo),
      voided: s.voided ? 'Yes' : 'No',
    });
    row.getCell(2).numFmt = DATE_FORMAT;
    row.getCell(3).numFmt = DATETIME_FORMAT;
    [6, 7, 8, 9].forEach((c) => {
      row.getCell(c).numFmt = NAIRA_FORMAT;
    });
    row.eachCell((cell) => {
      cell.border = THIN_BORDER;
      if (s.voided) cell.font = VOIDED_FONT;
    });
  }

  const lastRow = Math.max(2, sales.length + 1);
  sheet.autoFilter = `A1:J${lastRow}`;
  const totalRow = sheet.addRow({
    id: '',
    dateKey: 'TOTAL',
    createdAt: '(Voided excluded)',
    payment: `${activeSales.length} sales`,
    itemCount: '',
    subtotal:
      sales.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastRow},"No",F2:F${lastRow})`,
            result: koboToNaira(totalSalesKobo + totalDiscountKobo),
          },
    discount:
      sales.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastRow},"No",G2:G${lastRow})`,
            result: koboToNaira(totalDiscountKobo),
          },
    total:
      sales.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastRow},"No",H2:H${lastRow})`,
            result: koboToNaira(totalSalesKobo),
          },
    profit:
      sales.length === 0
        ? 0
        : {
            formula: `SUMIF(J2:J${lastRow},"No",I2:I${lastRow})`,
            result: koboToNaira(totalProfitKobo),
          },
    voided: 'No',
  });
  totalRow.eachCell((cell, col) => {
    cell.fill = TOTAL_FILL;
    cell.font = { name: 'Calibri', size: 11, bold: true };
    if ([6, 7, 8, 9].includes(col)) cell.numFmt = NAIRA_FORMAT;
  });

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename('sales', shopName),
      shopName,
      rowCount: sales.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: sales.length === 0,
      summaryLine: `${activeSales.length} completed sales (${filterSummary})`,
    },
    onProgress
  );
}

export async function prepareStockHistoryExcelFile(
  product: Product,
  movements: StockMovement[],
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing stock movement ledger…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);

  addSummarySheet(workbook, [
    { metric: 'Shop name', value: shopName },
    { metric: 'Export', value: 'Stock history' },
    { metric: 'Product', value: product.name },
    { metric: 'Category', value: product.category },
    { metric: 'Current stock', value: product.stock },
    { metric: 'Unit cost (₦)', value: koboToNaira(product.costKobo), isMoney: true },
    { metric: 'Selling price (₦)', value: koboToNaira(product.priceKobo), isMoney: true },
    { metric: 'Exported at', value: formatDateTime(Date.now()) },
  ]);

  addStockMovementsWorksheet(
    workbook,
    movements.map((m) => ({ movement: m, productName: product.name })),
    'Stock History'
  );

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename(
        `stock-${slugifyShopName(product.name).slice(0, 20)}`,
        shopName
      ),
      shopName,
      rowCount: movements.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: movements.length === 0,
      summaryLine: `${product.name} (${movements.length} stock movements)`,
    },
    onProgress
  );
}

export async function prepareRestockExcelFile(
  restockItems: RestockItem[],
  totalCostKobo: number,
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing restock list…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);

  const sheet = addRestockWorksheet(workbook, restockItems, totalCostKobo, 'Restock List');
  if (restockItems.length > 0) {
    onProgress?.('Drawing restock cost chart…');
    await yieldToUi();
    const top = restockItems.slice(0, 12);
    const png = renderBarChartPng({
      title: `${shopName} — Estimated Restock Cost`,
      labels: top.map((r) => (r.name.length > 26 ? `${r.name.slice(0, 25)}…` : r.name)),
      datasets: [
        {
          label: 'Estimated Cost (₦)',
          data: top.map((r) => koboToNaira(r.estimatedCostKobo)),
          backgroundColor: '#047857',
        },
      ],
      horizontal: true,
      height: Math.max(300, top.length * 40 + 120),
    });
    addImageToSheet(workbook, sheet, png, restockItems.length + 4, 300);
  }

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename('restock-list', shopName),
      shopName,
      rowCount: restockItems.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: restockItems.length === 0,
      summaryLine: `${restockItems.length} items to restock`,
    },
    onProgress
  );
}

export async function prepareSellersExcelFile(
  report: Phase1Reports,
  windowDays: number,
  rankBy: 'units' | 'profit',
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing best & worst sellers…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);
  const bestList = rankBy === 'units' ? report.bestByUnits : report.bestByProfit;

  const summary = addSummarySheet(workbook, [
    { metric: 'Shop name', value: shopName },
    { metric: 'Report', value: 'Best & worst sellers' },
    { metric: 'Period', value: `Last ${windowDays} days` },
    { metric: 'Ranked by', value: rankBy === 'units' ? 'Units sold' : 'Net profit' },
    { metric: 'Completed sales in period', value: report.completedSalesInWindow },
    { metric: 'Exported at', value: formatDateTime(Date.now()) },
  ]);

  if (bestList.length > 0) {
    onProgress?.('Drawing sellers chart…');
    await yieldToUi();
    const top = bestList.slice(0, 10);
    const png = renderBarChartPng({
      title: `${shopName} — Top Sellers (Last ${windowDays} days)`,
      labels: top.map((i) => (i.name.length > 26 ? `${i.name.slice(0, 25)}…` : i.name)),
      datasets: [
        {
          label: rankBy === 'units' ? 'Units Sold' : 'Net Profit (₦)',
          data: top.map((i) => (rankBy === 'units' ? i.qtySold : koboToNaira(i.profitKobo))),
          backgroundColor: '#047857',
        },
      ],
      horizontal: true,
      isMoney: rankBy === 'profit',
      height: Math.max(300, top.length * 40 + 120),
    });
    addImageToSheet(workbook, summary, png, 8, 300);
  }

  addBestWorstWorksheet(
    workbook,
    bestList,
    report.worstSellers,
    rankBy === 'units' ? 'Units' : 'Profit',
    'Best & Worst'
  );

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename(`best-worst-${windowDays}d`, shopName),
      shopName,
      rowCount: bestList.length + report.worstSellers.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: report.completedSalesInWindow === 0,
      summaryLine: `Best & worst sellers (last ${windowDays} days)`,
    },
    onProgress
  );
}

export async function prepareDeadStockExcelFile(
  report: Phase1Reports,
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing dead stock report…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);

  const summary = addSummarySheet(workbook, [
    { metric: 'Shop name', value: shopName },
    { metric: 'Report', value: 'Dead stock (30+ days unsold)' },
    { metric: 'Dead stock items', value: report.deadStock.length },
    {
      metric: 'Money tied up (₦)',
      value: koboToNaira(report.deadStockTotalValueKobo),
      isMoney: true,
      isBold: true,
    },
    { metric: 'New items skipped', value: report.ignoredNewProductsCount },
    { metric: 'Exported at', value: formatDateTime(Date.now()) },
  ]);

  if (report.deadStock.length > 0) {
    onProgress?.('Drawing dead stock chart…');
    await yieldToUi();
    const top = report.deadStock.slice(0, 12);
    const png = renderBarChartPng({
      title: `${shopName} — Money Tied Up in Dead Stock`,
      labels: top.map((d) => (d.name.length > 26 ? `${d.name.slice(0, 25)}…` : d.name)),
      datasets: [
        {
          label: 'Money Tied Up (₦)',
          data: top.map((d) => koboToNaira(d.valueTiedUpKobo)),
          backgroundColor: '#B45309',
        },
      ],
      horizontal: true,
      height: Math.max(300, top.length * 40 + 120),
    });
    addImageToSheet(workbook, summary, png, 8, 300);
  }

  addDeadStockWorksheet(workbook, report, 'Dead Stock');

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename('dead-stock', shopName),
      shopName,
      rowCount: report.deadStock.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: report.deadStock.length === 0,
      summaryLine: `${report.deadStock.length} dead stock items`,
    },
    onProgress
  );
}

export async function prepareDailyClosingsExcelFile(
  closings: DailyClosing[],
  database: KoboLedgerDB = db,
  onProgress?: ExportProgressCallback
): Promise<PreparedExcelFile> {
  onProgress?.('Preparing daily closing history…');
  await yieldToUi();
  const shopName = await getShopName(database);
  const workbook = createWorkbook(shopName);

  const ordered = [...closings].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const sheet = addDailyClosingsWorksheet(workbook, ordered, 'Daily Closing');

  if (ordered.length > 0) {
    onProgress?.('Drawing cash closing chart…');
    await yieldToUi();
    const slice = ordered.slice(-21);
    const png = renderBarChartPng({
      title: `${shopName} — Expected vs Counted Cash`,
      labels: slice.map((c) => c.dateKey.slice(5)),
      datasets: [
        {
          label: 'Expected Cash (₦)',
          data: slice.map((c) => koboToNaira(c.expectedCashKobo)),
          backgroundColor: '#0F172A',
        },
        {
          label: 'Counted Cash (₦)',
          data: slice.map((c) => koboToNaira(c.countedCashKobo)),
          backgroundColor: '#047857',
        },
      ],
    });
    addImageToSheet(workbook, sheet, png, ordered.length + 4, 300);
  }

  return workbookToPreparedFile(
    workbook,
    {
      filename: getScopedExcelFilename('daily-closings', shopName),
      shopName,
      rowCount: ordered.length,
      sheetCount: workbook.worksheets.length,
      isEmpty: ordered.length === 0,
      summaryLine: `${ordered.length} daily closing records`,
    },
    onProgress
  );
}

/** Convenience wrapper used by quick tests or callers expecting direct download. */
export async function downloadExcelReport(
  startDate: string,
  endDate: string,
  database: KoboLedgerDB = db
): Promise<string> {
  const prepared = await prepareExcelReportFile(startDate, endDate, database);
  triggerExcelDownload(prepared);
  return prepared.filename;
}
