import {
  db,
  DB_VERSION,
  SETTING_KEYS,
  type DailyClosing,
  type Expense,
  type KoboLedgerDB,
  type PaymentMethod,
  type Product,
  type Sale,
  type SaleItem,
  type SettingRecord,
  type StockMovement,
} from '../db/schema';

export const BACKUP_FORMAT = 'koboledger-backup';

export interface BackupPayload {
  format: typeof BACKUP_FORMAT;
  schemaVersion: number;
  exportedAt: string;
  tables: {
    products: Product[];
    sales: Sale[];
    saleItems: SaleItem[];
    stockMovements: StockMovement[];
    settings: SettingRecord[];
    dailyClosings?: DailyClosing[]; // added in schema v2; optional so v1 backups still restore
    expenses?: Expense[]; // added in schema v3; optional so v1/v2 backups still restore
  };
}

export interface BackupSummary {
  schemaVersion: number;
  exportedAt: string;
  productsCount: number;
  salesCount: number;
  saleItemsCount: number;
  stockMovementsCount: number;
  settingsCount: number;
  dailyClosingsCount: number;
  expensesCount: number;
}

const VALID_PAYMENTS = new Set<PaymentMethod>(['cash', 'transfer', 'pos']);

function isNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0;
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

function isStr(v: unknown): v is string {
  return typeof v === 'string';
}

function isBool(v: unknown): v is boolean {
  return typeof v === 'boolean';
}

export async function exportBackup(database: KoboLedgerDB = db): Promise<BackupPayload> {
  const exportedAt = new Date().toISOString();
  const [products, sales, saleItems, stockMovements, settings, dailyClosings, expenses] =
    await Promise.all([
      database.products.toArray(),
      database.sales.toArray(),
      database.saleItems.toArray(),
      database.stockMovements.toArray(),
      database.settings.toArray(),
      database.dailyClosings.toArray(),
      database.expenses.toArray(),
    ]);

  await database.settings.put({ key: SETTING_KEYS.LAST_BACKUP_AT, value: exportedAt });

  return {
    format: BACKUP_FORMAT,
    schemaVersion: DB_VERSION,
    exportedAt,
    tables: {
      products,
      sales,
      saleItems,
      stockMovements,
      settings,
      dailyClosings,
      expenses,
    },
  };
}

export function validateBackup(rawText: string): {
  ok: true;
  payload: BackupPayload;
  summary: BackupSummary;
} | {
  ok: false;
  error: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'This file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Backup file must contain a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== BACKUP_FORMAT) {
    return {
      ok: false,
      error: 'Unrecognized backup file format. Export a backup from KoboLedger first.',
    };
  }

  if (!isNonNegInt(obj.schemaVersion) || obj.schemaVersion < 1) {
    return { ok: false, error: 'Backup file is missing a valid schema version.' };
  }

  if (obj.schemaVersion > DB_VERSION) {
    return {
      ok: false,
      error: `This backup was created by a newer app version (v${obj.schemaVersion}). Update the app before restoring.`,
    };
  }

  if (!isStr(obj.exportedAt)) {
    return { ok: false, error: 'Backup file is missing export timestamp.' };
  }

  if (!obj.tables || typeof obj.tables !== 'object') {
    return { ok: false, error: 'Backup file is missing table data.' };
  }

  const tables = obj.tables as Record<string, unknown>;
  const requiredTables = ['products', 'sales', 'saleItems', 'stockMovements', 'settings'];
  for (const name of requiredTables) {
    if (!Array.isArray(tables[name])) {
      return { ok: false, error: `Backup file is missing the "${name}" table.` };
    }
  }

  const products = tables.products as unknown[];
  const productIds = new Set<number>();
  for (let i = 0; i < products.length; i++) {
    const p = products[i] as Record<string, unknown>;
    if (
      !p ||
      typeof p !== 'object' ||
      (p.id !== undefined && !isNonNegInt(p.id)) ||
      !isStr(p.name) ||
      !p.name.trim() ||
      !isStr(p.category) ||
      !isNonNegInt(p.costKobo) ||
      !isNonNegInt(p.priceKobo) ||
      !isNonNegInt(p.stock) ||
      !isNonNegInt(p.lowStockLevel) ||
      !isBool(p.archived) ||
      (p.createdAt !== undefined && !isNonNegInt(p.createdAt))
    ) {
      return { ok: false, error: `Invalid product record at row ${i + 1}.` };
    }
    if (p.id !== undefined) {
      if (productIds.has(p.id as number)) {
        return { ok: false, error: `Duplicate product ID ${p.id} found in backup.` };
      }
      productIds.add(p.id as number);
    }
  }

  const sales = tables.sales as unknown[];
  const saleIds = new Set<number>();
  for (let i = 0; i < sales.length; i++) {
    const s = sales[i] as Record<string, unknown>;
    if (
      !s ||
      typeof s !== 'object' ||
      (s.id !== undefined && !isNonNegInt(s.id)) ||
      !isNonNegInt(s.createdAt) ||
      !isNonNegInt(s.subtotalKobo) ||
      !isNonNegInt(s.discountKobo) ||
      !isNonNegInt(s.totalKobo) ||
      !isStr(s.paymentMethod) ||
      !VALID_PAYMENTS.has(s.paymentMethod as PaymentMethod) ||
      !isBool(s.voided)
    ) {
      return { ok: false, error: `Invalid sale record at row ${i + 1}.` };
    }
    if ((s.discountKobo as number) > (s.subtotalKobo as number)) {
      return { ok: false, error: `Sale record at row ${i + 1} has discount above subtotal.` };
    }
    if (s.id !== undefined) {
      if (saleIds.has(s.id as number)) {
        return { ok: false, error: `Duplicate sale ID ${s.id} found in backup.` };
      }
      saleIds.add(s.id as number);
    }
  }

  const saleItems = tables.saleItems as unknown[];
  for (let i = 0; i < saleItems.length; i++) {
    const it = saleItems[i] as Record<string, unknown>;
    if (
      !it ||
      typeof it !== 'object' ||
      (it.id !== undefined && !isNonNegInt(it.id)) ||
      !isNonNegInt(it.saleId) ||
      !isNonNegInt(it.productId) ||
      !isStr(it.name) ||
      !isNonNegInt(it.qty) ||
      (it.qty as number) <= 0 ||
      !isNonNegInt(it.costKobo) ||
      !isNonNegInt(it.priceKobo)
    ) {
      return { ok: false, error: `Invalid sale item record at row ${i + 1}.` };
    }
  }

  const stockMovements = tables.stockMovements as unknown[];
  for (let i = 0; i < stockMovements.length; i++) {
    const m = stockMovements[i] as Record<string, unknown>;
    if (
      !m ||
      typeof m !== 'object' ||
      (m.id !== undefined && !isNonNegInt(m.id)) ||
      !isNonNegInt(m.productId) ||
      !isInt(m.change) ||
      !isStr(m.reason) ||
      !isNonNegInt(m.createdAt)
    ) {
      return { ok: false, error: `Invalid stock movement record at row ${i + 1}.` };
    }
  }

  const settings = tables.settings as unknown[];
  for (let i = 0; i < settings.length; i++) {
    const st = settings[i] as Record<string, unknown>;
    if (!st || typeof st !== 'object' || !isStr(st.key) || !isStr(st.value)) {
      return { ok: false, error: `Invalid setting record at row ${i + 1}.` };
    }
  }

  let dailyClosingsCount = 0;
  if (tables.dailyClosings !== undefined) {
    if (!Array.isArray(tables.dailyClosings)) {
      return { ok: false, error: 'Backup file has an invalid "dailyClosings" table.' };
    }
    const closings = tables.dailyClosings as unknown[];
    const seenDates = new Set<string>();
    for (let i = 0; i < closings.length; i++) {
      const c = closings[i] as Record<string, unknown>;
      if (
        !c ||
        typeof c !== 'object' ||
        (c.id !== undefined && !isNonNegInt(c.id)) ||
        !isStr(c.dateKey) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(c.dateKey) ||
        !isNonNegInt(c.openingFloatKobo) ||
        !isNonNegInt(c.expectedCashKobo) ||
        !isNonNegInt(c.countedCashKobo) ||
        !isInt(c.differenceKobo) ||
        !isNonNegInt(c.cashSalesKobo) ||
        !isNonNegInt(c.transferSalesKobo) ||
        !isNonNegInt(c.posSalesKobo) ||
        !isNonNegInt(c.saleCount) ||
        !isStr(c.note) ||
        !isNonNegInt(c.closedAt)
      ) {
        return { ok: false, error: `Invalid daily closing record at row ${i + 1}.` };
      }
      if (seenDates.has(c.dateKey)) {
        return { ok: false, error: `Duplicate daily closing for ${c.dateKey}.` };
      }
      seenDates.add(c.dateKey);
    }
    dailyClosingsCount = closings.length;
  }

  let expensesCount = 0;
  if (tables.expenses !== undefined) {
    if (!Array.isArray(tables.expenses)) {
      return { ok: false, error: 'Backup file has an invalid "expenses" table.' };
    }
    const expenses = tables.expenses as unknown[];
    for (let i = 0; i < expenses.length; i++) {
      const ex = expenses[i] as Record<string, unknown>;
      if (
        !ex ||
        typeof ex !== 'object' ||
        (ex.id !== undefined && !isNonNegInt(ex.id)) ||
        !isStr(ex.dateKey) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(ex.dateKey) ||
        !isStr(ex.category) ||
        !isStr(ex.description) ||
        !isNonNegInt(ex.amountKobo) ||
        !isNonNegInt(ex.createdAt)
      ) {
        return { ok: false, error: `Invalid expense record at row ${i + 1}.` };
      }
    }
    expensesCount = expenses.length;
  }

  const payload = obj as unknown as BackupPayload;
  return {
    ok: true,
    payload,
    summary: {
      schemaVersion: payload.schemaVersion,
      exportedAt: payload.exportedAt,
      productsCount: payload.tables.products.length,
      salesCount: payload.tables.sales.length,
      saleItemsCount: payload.tables.saleItems.length,
      stockMovementsCount: payload.tables.stockMovements.length,
      settingsCount: payload.tables.settings.length,
      dailyClosingsCount,
      expensesCount,
    },
  };
}

/**
 * Replaces every table atomically inside a single Dexie read-write transaction.
 * Supports restoring v1 backups (without dailyClosings or product.createdAt).
 */
export async function importBackup(
  payload: BackupPayload,
  database: KoboLedgerDB = db
): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.products,
      database.sales,
      database.saleItems,
      database.stockMovements,
      database.settings,
      database.dailyClosings,
      database.expenses,
    ],
    async () => {
      await Promise.all([
        database.products.clear(),
        database.sales.clear(),
        database.saleItems.clear(),
        database.stockMovements.clear(),
        database.settings.clear(),
        database.dailyClosings.clear(),
        database.expenses.clear(),
      ]);

      const earliestByProduct = new Map<number, number>();
      for (const m of payload.tables.stockMovements) {
        const prev = earliestByProduct.get(m.productId);
        if (prev === undefined || m.createdAt < prev) {
          earliestByProduct.set(m.productId, m.createdAt);
        }
      }
      const fallbackNow = Date.now();
      const hydratedProducts = payload.tables.products.map((p) => ({
        ...p,
        createdAt:
          p.createdAt ??
          (p.id !== undefined ? earliestByProduct.get(p.id) : undefined) ??
          fallbackNow,
      }));

      if (hydratedProducts.length > 0) {
        await database.products.bulkPut(hydratedProducts);
      }
      if (payload.tables.sales.length > 0) {
        await database.sales.bulkPut(payload.tables.sales);
      }
      if (payload.tables.saleItems.length > 0) {
        await database.saleItems.bulkPut(payload.tables.saleItems);
      }
      if (payload.tables.stockMovements.length > 0) {
        await database.stockMovements.bulkPut(payload.tables.stockMovements);
      }
      if (payload.tables.settings.length > 0) {
        await database.settings.bulkPut(payload.tables.settings);
      }
      if (payload.tables.dailyClosings && payload.tables.dailyClosings.length > 0) {
        await database.dailyClosings.bulkPut(payload.tables.dailyClosings);
      }
      if (payload.tables.expenses && payload.tables.expenses.length > 0) {
        await database.expenses.bulkPut(payload.tables.expenses);
      }
    }
  );
}

export async function eraseAllData(database: KoboLedgerDB = db): Promise<void> {
  await database.transaction(
    'rw',
    [
      database.products,
      database.sales,
      database.saleItems,
      database.stockMovements,
      database.settings,
      database.dailyClosings,
      database.expenses,
    ],
    async () => {
      await Promise.all([
        database.products.clear(),
        database.sales.clear(),
        database.saleItems.clear(),
        database.stockMovements.clear(),
        database.settings.clear(),
        database.dailyClosings.clear(),
        database.expenses.clear(),
      ]);
    }
  );
}
