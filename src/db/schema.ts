import Dexie, { type Table } from 'dexie';

export type PaymentMethod = 'cash' | 'transfer' | 'pos';

export interface Product {
  id?: number;
  name: string;
  category: string;
  costKobo: number;
  priceKobo: number;
  stock: number;
  lowStockLevel: number;
  archived: boolean;
  createdAt?: number; // epoch ms (added in schema v2 for dead-stock age check)
}

export interface Sale {
  id?: number;
  createdAt: number; // epoch ms
  subtotalKobo: number;
  discountKobo: number;
  totalKobo: number;
  paymentMethod: PaymentMethod;
  voided: boolean;
}

export interface SaleItem {
  id?: number;
  saleId: number;
  productId: number;
  name: string;
  qty: number;
  costKobo: number;
  priceKobo: number;
}

export interface StockMovement {
  id?: number;
  productId: number;
  change: number; // positive for restock/void return, negative for sale/loss
  reason: string;
  createdAt: number; // epoch ms
}

export interface SettingRecord {
  key: string;
  value: string;
}

export interface DailyClosing {
  id?: number;
  dateKey: string; // local YYYY-MM-DD
  openingFloatKobo: number;
  expectedCashKobo: number;
  countedCashKobo: number;
  differenceKobo: number; // counted - expected (negative = short, positive = over)
  cashSalesKobo: number;
  transferSalesKobo: number;
  posSalesKobo: number;
  saleCount: number;
  note: string;
  closedAt: number; // epoch ms
}

export interface Expense {
  id?: number;
  dateKey: string; // local YYYY-MM-DD
  category: string;
  description: string;
  amountKobo: number;
  createdAt: number; // epoch ms
}

export class KoboLedgerDB extends Dexie {
  products!: Table<Product, number>;
  sales!: Table<Sale, number>;
  saleItems!: Table<SaleItem, number>;
  stockMovements!: Table<StockMovement, number>;
  settings!: Table<SettingRecord, string>;
  dailyClosings!: Table<DailyClosing, number>;
  expenses!: Table<Expense, number>;

  constructor(name = 'KoboLedgerDB') {
    super(name);

    this.version(1).stores({
      products: '++id, name, category, archived',
      sales: '++id, createdAt, paymentMethod, voided',
      saleItems: '++id, saleId, productId',
      stockMovements: '++id, productId, createdAt',
      settings: 'key',
    });

    // Version 2: adds dailyClosings table and backfills products.createdAt
    // from each product's earliest stock movement (never destroys existing data).
    this.version(2)
      .stores({
        products: '++id, name, category, archived, createdAt',
        sales: '++id, createdAt, paymentMethod, voided',
        saleItems: '++id, saleId, productId',
        stockMovements: '++id, productId, createdAt',
        settings: 'key',
        dailyClosings: '++id, &dateKey, closedAt',
      })
      .upgrade(async (tx) => {
        const movements = await tx.table('stockMovements').toArray();
        const earliestByProduct = new Map<number, number>();
        for (const m of movements as StockMovement[]) {
          const prev = earliestByProduct.get(m.productId);
          if (prev === undefined || m.createdAt < prev) {
            earliestByProduct.set(m.productId, m.createdAt);
          }
        }
        const now = Date.now();
        await tx
          .table('products')
          .toCollection()
          .modify((p: Product) => {
            if (p.createdAt === undefined) {
              p.createdAt =
                (p.id !== undefined ? earliestByProduct.get(p.id) : undefined) ?? now;
            }
          });
      });

    // Version 3: adds expenses table so Excel exports and future expense tracking
    // share the real local database without breaking v1 or v2 records.
    this.version(3).stores({
      products: '++id, name, category, archived, createdAt',
      sales: '++id, createdAt, paymentMethod, voided',
      saleItems: '++id, saleId, productId',
      stockMovements: '++id, productId, createdAt',
      settings: 'key',
      dailyClosings: '++id, &dateKey, closedAt',
      expenses: '++id, dateKey, category, createdAt',
    });
  }
}

export const DB_VERSION = 3;
export const db = new KoboLedgerDB();

export const SETTING_KEYS = {
  SHOP_NAME: 'shopName',
  LAST_BACKUP_AT: 'lastBackupAt',
} as const;

export async function getSetting(key: string): Promise<string | undefined> {
  const rec = await db.settings.get(key);
  return rec?.value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value });
}

export async function requestPersistentStorage(): Promise<{
  supported: boolean;
  persisted: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false };
  }
  try {
    const already = navigator.storage.persisted
      ? await navigator.storage.persisted()
      : false;
    if (already) return { supported: true, persisted: true };
    const granted = await navigator.storage.persist();
    return { supported: true, persisted: granted };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function getStorageStatus(): Promise<{
  supported: boolean;
  persisted: boolean;
  usageBytes?: number;
  quotaBytes?: number;
}> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  try {
    const persisted = navigator.storage.persisted
      ? await navigator.storage.persisted()
      : false;
    const estimate = navigator.storage.estimate
      ? await navigator.storage.estimate()
      : undefined;
    return {
      supported: !!navigator.storage.persist,
      persisted,
      usageBytes: estimate?.usage,
      quotaBytes: estimate?.quota,
    };
  } catch {
    return { supported: false, persisted: false };
  }
}
