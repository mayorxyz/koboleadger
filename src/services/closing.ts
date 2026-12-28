import { db, type DailyClosing, type KoboLedgerDB } from '../db/schema';
import { getLocalDayBounds } from './dates';

export interface DailyCashPreview {
  dateKey: string;
  saleCount: number;
  cashSaleCount: number;
  cashSalesKobo: number;
  transferSalesKobo: number;
  posSalesKobo: number;
  totalSalesKobo: number;
  voidedCount: number;
  existingClosing: DailyClosing | null;
}

export async function getDailyCashPreview(
  dateKey: string,
  database: KoboLedgerDB = db
): Promise<DailyCashPreview> {
  const { start, end } = getLocalDayBounds(dateKey);
  const [sales, existingClosing] = await Promise.all([
    database.sales.where('createdAt').between(start, end, true, true).toArray(),
    database.dailyClosings.where('dateKey').equals(dateKey).first(),
  ]);

  let saleCount = 0;
  let cashSaleCount = 0;
  let cashSalesKobo = 0;
  let transferSalesKobo = 0;
  let posSalesKobo = 0;
  let voidedCount = 0;

  for (const s of sales) {
    if (s.voided) {
      voidedCount += 1;
      continue;
    }
    saleCount += 1;
    if (s.paymentMethod === 'cash') {
      cashSaleCount += 1;
      cashSalesKobo += s.totalKobo;
    } else if (s.paymentMethod === 'transfer') {
      transferSalesKobo += s.totalKobo;
    } else if (s.paymentMethod === 'pos') {
      posSalesKobo += s.totalKobo;
    }
  }

  return {
    dateKey,
    saleCount,
    cashSaleCount,
    cashSalesKobo,
    transferSalesKobo,
    posSalesKobo,
    totalSalesKobo: cashSalesKobo + transferSalesKobo + posSalesKobo,
    voidedCount,
    existingClosing: existingClosing ?? null,
  };
}

export async function saveDailyClosing(
  input: {
    dateKey: string;
    openingFloatKobo: number;
    countedCashKobo: number;
    note?: string;
  },
  database: KoboLedgerDB = db
): Promise<DailyClosing> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dateKey)) {
    throw new Error('Choose a valid date.');
  }
  if (!Number.isInteger(input.openingFloatKobo) || input.openingFloatKobo < 0) {
    throw new Error('Opening cash float must be zero or a positive amount.');
  }
  if (!Number.isInteger(input.countedCashKobo) || input.countedCashKobo < 0) {
    throw new Error('Counted cash must be zero or a positive amount.');
  }

  return database.transaction(
    'rw',
    database.sales,
    database.dailyClosings,
    async () => {
      const preview = await getDailyCashPreview(input.dateKey, database);
      const expectedCashKobo = input.openingFloatKobo + preview.cashSalesKobo;
      const differenceKobo = input.countedCashKobo - expectedCashKobo;

      const record: DailyClosing = {
        ...(preview.existingClosing?.id !== undefined
          ? { id: preview.existingClosing.id }
          : {}),
        dateKey: input.dateKey,
        openingFloatKobo: input.openingFloatKobo,
        expectedCashKobo,
        countedCashKobo: input.countedCashKobo,
        differenceKobo,
        cashSalesKobo: preview.cashSalesKobo,
        transferSalesKobo: preview.transferSalesKobo,
        posSalesKobo: preview.posSalesKobo,
        saleCount: preview.saleCount,
        note: input.note?.trim() ?? '',
        closedAt: Date.now(),
      };

      const id = await database.dailyClosings.put(record);
      return { ...record, id };
    }
  );
}

export async function listDailyClosings(
  limit = 14,
  database: KoboLedgerDB = db
): Promise<DailyClosing[]> {
  const rows = await database.dailyClosings.toArray();
  rows.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  return rows.slice(0, limit);
}
