# KoboLedger — Offline Sales & Stock Tracker

An installable web app (PWA) that helps a small shop record sales, track stock levels, and view daily profit without an internet connection. Designed for a single owner or attendant on a phone or laptop, with free static hosting on GitHub Pages.

## Key Features

- **Products**: Add, edit, search, filter by category, and archive products with cost price, selling price, stock quantity, and low-stock threshold.
- **Sell (POS)**: Fast search and category filter, cart quantity controls, discount validation, payment method selection (Cash, Transfer, POS), and instant checkout.
- **Stock control**: Restock deliveries, correct physical counts with a required reason, and view a full movement ledger per product.
- **Sales history & receipts**: Filter by local calendar date and payment method, view snapshot receipts, print via the browser print dialog, and void sales to return stock once.
- **Dashboard**: Today’s sales and profit (after discounts), low-stock alerts, 7-day sales & profit chart (Chart.js), and top best sellers.
- **Backup & restore**: Export all data as a versioned JSON file, validate imports before replacing, and request persistent browser storage.
- **Offline & installable**: Bundles fonts, icons, JS, CSS, and HTML via `vite-plugin-pwa`, displays an offline banner, and prompts with **Update now** so reloads never interrupt an active sale.

## Design Decisions

### Whole-kobo integer money
All monetary amounts are stored as whole **kobo** integers (`costKobo`, `priceKobo`, `subtotalKobo`, `discountKobo`, `totalKobo`). String-based parsing converts decimal naira input directly into integers, eliminating IEEE-754 floating-point drift across discounts and daily totals.

### Atomic IndexedDB transactions
All writes go through the service layer (`src/services/`) using Dexie read-write transactions:
- `createSale` checks stock for every product (merging duplicate cart lines), verifies `discountKobo <= subtotalKobo`, snapshots `name`, `costKobo`, and `priceKobo` into `saleItems`, creates the `sales` record, decrements `products.stock`, and writes `stockMovements` in one transaction. If any step fails, Dexie rolls back everything.
- `voidSale` marks a sale `voided: true` and restores stock **only if** it was not already voided, preventing double-restoration.
- `importBackup` validates the JSON structure, schema version, integer kobo values, and unique IDs before replacing all five tables inside one transaction.

### Weighted-average cost on restocking
When restocking at a new unit cost, KoboLedger updates the product cost using a weighted average of existing and newly added stock values: `(oldStock × oldCost + addedQty × newCost) ÷ (oldStock + addedQty)`. If no new cost is entered, the current cost stays unchanged. Past sales are unaffected because every `saleItem` stores a cost snapshot.

### Double-tap protection
The **Complete sale** button is disabled while saving and guarded by a synchronous ref lock so rapid double-taps cannot record the same sale twice.

### Whole-sale voiding (partial returns deferred)
Voiding cancels an entire sale and returns all of its items back to stock once. Single-item or partial returns are intentionally left out of version one to keep the ledger simple and auditable.

### Local-timezone date boundaries
“Today” and the 7-day chart always follow the shop device’s local calendar date rather than UTC, so late-night and early-morning sales land on the right business day.

### GitHub Pages & hash routing
React Router uses `HashRouter` (`#/sell`, `#/products`, etc.) so direct refreshes never trigger 404 errors on static hosts. When deploying to a project subpath (`https://<user>.github.io/<repo>/`), set `base: '/<repo>/'` in `vite.config.ts` and adjust the manifest `start_url`/`scope` to match.

## Scripts

```bash
npm run dev      # Start local dev server
npm run test     # Run Vitest rules & transaction suite
npm run lint     # TypeScript check (tsc --noEmit)
npm run build    # Production build with PWA service worker & precache
```
