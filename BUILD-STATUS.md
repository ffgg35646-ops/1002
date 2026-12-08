# Build status — Sufra POS Independent Edition

## Implemented in the current source

- [x] Standalone Electron startup with no product-activation screen, license-server calls, or WhatsApp module.
- [x] Local JSON persistence with password-encrypted AES-256-GCM portable backups, legacy JSON restore, and safety copy before restore.
- [x] POS for takeaway, dine-in, and delivery.
- [x] Kitchen queue and order status transitions.
- [x] Product catalog, categories, stock movements, halls, tables, and reservations.
- [x] Combo offers with component stock consumption.
- [x] Raw materials, recipes, recipe-based stock consumption, and cost estimates.
- [x] Suppliers, purchase entries, supplier settlement records, wallets, and payment methods.
- [x] Customer credit invoices and invoice-linked collection.
- [x] Courier records, delivery assignment, and delivery tracking.
- [x] Discount codes, shifts, cash reconciliation, returns, and invoice editing.
- [x] Employee code/password login, salted password hashes, active role-based navigation, and main-process checks for protected data edits.
- [x] Captain coding with exclusive fixed-table assignment, dine-in order attribution, date/shift reports, service totals, averages, detail view, and printing.
- [x] Optional same-Wi-Fi mobile order/kitchen page with employee authentication, short-lived tokens, login throttling, and live order-state updates to desktop.
- [x] Printer discovery and invoice print settings for selected printer, copies, paper size, and optional silent printing.
- [x] Staff records, attendance, payroll entries, and role records.
- [x] Sales report, costing report, recoverable deleted records, and CSV export.
- [x] Manager-only activity log for adding managers, manager password changes, product add/edit/delete, and order edit/cancel.
- [x] Optional remote manager account synchronization using a separate HTTPS control service; POS retries in the background and continues working offline.
- [x] Owner control panel and per-customer token issuance/rotation in `remote-control/`.
- [ ] Remote control service is not hosted or configured yet; create a persistent HTTPS host and add one client token per customer before remote synchronization can run.

## Not yet verified

- [ ] Latest source commit has completed the GitHub Actions Windows portable build.
- [ ] End-to-end operation on a physical Windows 7 computer.
- [ ] Physical tests for receipt/thermal printers, cash drawer, barcode scanner, and phone access on the target restaurant router.
- [ ] Mobile currently includes order/kitchen monitoring only; remaining mobile screens from the original package are not ported.
- [ ] Screen-by-screen parity against every workflow of the recovered original package.

## Architecture note

This is a new independent implementation. It stores data in a local JSON file rather than reusing the original application's SQLite database or protected executable. The feature list above describes implemented areas, not proof of exact one-to-one parity with the original commercial program.
