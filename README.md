# Sufra POS — Independent Full-Workflow Edition

An independent offline-first restaurant POS desktop application for Windows. It is a separate implementation, not a patch or unlock of a previous commercial executable.

## Included workflows

- POS for takeaway, dine-in, and delivery orders.
- Kitchen queue and order-state flow.
- Product catalog, categories, combos, tables, halls, and reservations.
- Product stock, recipe-based raw-material stock, purchases, suppliers, and costing.
- Cashier discounts by code, custom payment methods, wallets, shifts, and cash reconciliation.
- Customer credit invoices, account collection, supplier balances, and supplier settlement.
- Delivery orders, courier assignment, and delivery tracking.
- Invoice viewing, printing, editing of notes/discount/delivery details, and partial returns.
- Expenses, staff records, attendance, payroll, roles, and permissions records.
- Sales reports, payment summaries, CSV export, recoverable deleted records, and local backups.

## Offline and independent operation

- Starts directly in the application; no activation page, machine code, license server, WhatsApp service, or internet connection is required at runtime.
- Data is stored locally in a JSON file, with backup and restore from Settings.
- The initial data file contains sample menu records and a local manager account.

## Windows build

Requires Windows x64, Node.js 20 or later, and npm. Run:

```powershell
npm install --no-audit --no-fund
npm run check
npm run dist:win
```

The portable executable is generated under `release/`. GitHub Actions also builds the Windows x64 portable package after a push to `main`, then uploads it as an artifact.

## Data location

When launched from the portable executable, data is saved in `Sufra POS Data` beside the executable. During development, it is saved under the current user's Documents folder.

## Known scope differences

This implementation is independent and does not reuse or unlock the previous program's protected executable. Its storage engine is local JSON rather than SQLite. The listed workflows have been implemented in this edition, but full screen-by-screen parity, hardware/printer combinations, and end-to-end acceptance on the target Windows machine still require testing.
