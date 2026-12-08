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
- Invoice viewing, printer selection, configurable copies/paper, editing of notes/discount/delivery details, and partial returns.
- Expenses, employee login, roles with active screen permissions, attendance, payroll, and captain accounts with shift/date reports.
- Sales reports, payment summaries, CSV export, recoverable deleted records, and local backups.
- Optional restaurant Wi-Fi access from a phone for order/kitchen tracking, using the same employee credentials; this mobile page currently covers the order and kitchen workflow, not every desktop screen.

## Offline and independent operation

- Starts directly in the application; no activation page, machine code, license server, WhatsApp service, or internet connection is required at runtime.
- Data is stored locally in a JSON file. Portable backups use AES-256-GCM encryption with a password and restore saves a safety copy first; older JSON backups from this independent edition can still be restored.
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


## Employee access and mobile LAN

- The desktop application requests an employee code and password before loading store data.
- Employee passwords are stored as salted scrypt hashes. Existing PIN-based employee records are upgraded to hashes when saved.
- Role permissions control navigation and are checked again when the local data service receives edits.
- The manager can enable the mobile order/kitchen page from Settings. Phones must be on the same private restaurant Wi-Fi network and sign in with an active employee account.
- The first-run manager account is `admin` / `1001`. Change it before using the system with real business data.
- The mobile server is LAN-only; it is not a cloud service or an internet-facing hosting feature. Windows Firewall may ask to allow access on private networks.

## Optional remote manager control

The POS remains offline-first. When a customer-specific `remote-control.json` file is placed in the `Sufra POS Data` folder, the app optionally checks a separate HTTPS control service at startup, after saves, and every 60 seconds.

The remote service synchronizes only the primary manager account and the small manager activity log (adding a manager, manager password changes, product add/edit/delete, and order edit/cancel). Sales, customers, stock, payment details, and order contents remain local. See [remote-control/README.md](remote-control/README.md) for server setup and per-customer linking.

Remote control is optional and is not active in a normal build until a public HTTPS service and a unique client token are configured. Offline POS workflows are unchanged.
