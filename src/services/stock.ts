import { db, type Product, type StockMovement, type KoboLedgerDB } from '../db/schema';

export interface ProductInput {
  name: string;
  category: string;
  costKobo: number;
  priceKobo: number;
  stock: number;
  lowStockLevel: number;
  createdAt?: number;
}

function validateProductFields(input: ProductInput) {
  const name = input.name.trim();
  const category = input.category.trim() || 'General';
  if (!name) throw new Error('Product name is required.');
  if (!Number.isInteger(input.costKobo) || input.costKobo < 0) {
    throw new Error('Cost price must be zero or a positive amount.');
  }
  if (!Number.isInteger(input.priceKobo) || input.priceKobo < 0) {
    throw new Error('Selling price must be zero or a positive amount.');
  }
  if (!Number.isInteger(input.stock) || input.stock < 0) {
    throw new Error('Stock quantity must be a whole number (0 or more).');
  }
  if (!Number.isInteger(input.lowStockLevel) || input.lowStockLevel < 0) {
    throw new Error('Low-stock level must be a whole number (0 or more).');
  }
  return { ...input, name, category };
}

export async function createProduct(
  input: ProductInput,
  database: KoboLedgerDB = db
): Promise<number> {
  const clean = validateProductFields(input);
  const createdAt = clean.createdAt ?? Date.now();
  return database.transaction(
    'rw',
    database.products,
    database.stockMovements,
    async () => {
      const productId = await database.products.add({
        name: clean.name,
        category: clean.category,
        costKobo: clean.costKobo,
        priceKobo: clean.priceKobo,
        stock: clean.stock,
        lowStockLevel: clean.lowStockLevel,
        archived: false,
        createdAt,
      });

      if (clean.stock > 0) {
        await database.stockMovements.add({
          productId,
          change: clean.stock,
          reason: 'Opening stock',
          createdAt,
        });
      }

      return productId;
    }
  );
}

export async function updateProduct(
  id: number,
  input: Omit<ProductInput, 'stock'>,
  database: KoboLedgerDB = db
): Promise<void> {
  const name = input.name.trim();
  const category = input.category.trim() || 'General';
  if (!name) throw new Error('Product name is required.');
  if (!Number.isInteger(input.costKobo) || input.costKobo < 0) {
    throw new Error('Cost price must be zero or a positive amount.');
  }
  if (!Number.isInteger(input.priceKobo) || input.priceKobo < 0) {
    throw new Error('Selling price must be zero or a positive amount.');
  }
  if (!Number.isInteger(input.lowStockLevel) || input.lowStockLevel < 0) {
    throw new Error('Low-stock level must be a whole number (0 or more).');
  }

  const existing = await database.products.get(id);
  if (!existing) throw new Error('Product not found.');

  await database.products.update(id, {
    name,
    category,
    costKobo: input.costKobo,
    priceKobo: input.priceKobo,
    lowStockLevel: input.lowStockLevel,
  });
}

export async function setProductArchived(
  id: number,
  archived: boolean,
  database: KoboLedgerDB = db
): Promise<void> {
  const existing = await database.products.get(id);
  if (!existing) throw new Error('Product not found.');
  await database.products.update(id, { archived });
}

export function computeWeightedAverageCostKobo(
  currentStock: number,
  currentCostKobo: number,
  addedQty: number,
  newUnitCostKobo: number
): number {
  const totalUnits = currentStock + addedQty;
  if (totalUnits <= 0) return newUnitCostKobo;
  if (currentStock <= 0) return newUnitCostKobo;
  return Math.round(
    (currentStock * currentCostKobo + addedQty * newUnitCostKobo) / totalUnits
  );
}

export async function restockProduct(
  productId: number,
  qtyToAdd: number,
  note?: string,
  database: KoboLedgerDB = db,
  unitCostKobo?: number,
  resellPriceKobo?: number
): Promise<number> {
  if (!Number.isInteger(qtyToAdd) || qtyToAdd <= 0) {
    throw new Error('Restock quantity must be a whole number greater than 0.');
  }
  if (
    unitCostKobo !== undefined &&
    (!Number.isInteger(unitCostKobo) || unitCostKobo < 0)
  ) {
    throw new Error('Unit cost must be zero or a positive amount.');
  }
  if (
    resellPriceKobo !== undefined &&
    (!Number.isInteger(resellPriceKobo) || resellPriceKobo < 0)
  ) {
    throw new Error('Resell price must be zero or a positive amount.');
  }

  return database.transaction(
    'rw',
    database.products,
    database.stockMovements,
    async () => {
      const product = await database.products.get(productId);
      if (!product) throw new Error('Product not found.');
      const nextStock = product.stock + qtyToAdd;
      const nextCostKobo =
        unitCostKobo !== undefined
          ? computeWeightedAverageCostKobo(
              product.stock,
              product.costKobo,
              qtyToAdd,
              unitCostKobo
            )
          : product.costKobo;

      const costChanged =
        unitCostKobo !== undefined && unitCostKobo !== product.costKobo;
      const costSuffix = costChanged
        ? ` @ ₦${(unitCostKobo / 100).toLocaleString('en-NG', {
            minimumFractionDigits: unitCostKobo % 100 === 0 ? 0 : 2,
            maximumFractionDigits: 2,
          })}/unit`
        : '';
      const reason = note?.trim()
        ? `Restock${costSuffix}: ${note.trim()}`
        : `Restock${costSuffix}`;

      await database.products.update(productId, {
        stock: nextStock,
        costKobo: nextCostKobo,
        ...(resellPriceKobo !== undefined ? { priceKobo: resellPriceKobo } : {}),
      });
      await database.stockMovements.add({
        productId,
        change: qtyToAdd,
        reason,
        createdAt: Date.now(),
      });
      return nextStock;
    }
  );
}

export async function adjustStock(
  productId: number,
  newStockCount: number,
  reason: string,
  database: KoboLedgerDB = db
): Promise<number> {
  if (!Number.isInteger(newStockCount) || newStockCount < 0) {
    throw new Error('New stock count must be a whole number (0 or more).');
  }
  const cleanReason = reason.trim();
  if (!cleanReason) {
    throw new Error('Please enter a reason for this stock correction.');
  }

  return database.transaction(
    'rw',
    database.products,
    database.stockMovements,
    async () => {
      const product = await database.products.get(productId);
      if (!product) throw new Error('Product not found.');
      const diff = newStockCount - product.stock;
      if (diff === 0) {
        throw new Error('Stock count is already at that number.');
      }
      await database.products.update(productId, { stock: newStockCount });
      await database.stockMovements.add({
        productId,
        change: diff,
        reason: `Correction: ${cleanReason}`,
        createdAt: Date.now(),
      });
      return newStockCount;
    }
  );
}

export async function getProductMovements(
  productId: number,
  database: KoboLedgerDB = db
): Promise<StockMovement[]> {
  const rows = await database.stockMovements
    .where('productId')
    .equals(productId)
    .toArray();
  return rows.sort((a, b) => b.createdAt - a.createdAt || (b.id ?? 0) - (a.id ?? 0));
}

export async function listCategories(database: KoboLedgerDB = db): Promise<string[]> {
  const products: Product[] = await database.products.toArray();
  const set = new Set<string>();
  for (const p of products) {
    if (p.category.trim()) set.add(p.category.trim());
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}
