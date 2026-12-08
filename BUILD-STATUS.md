# Build status — Sufra POS Independent Edition

## Implemented in the current source

- [x] Standalone Electron startup with no product-activation screen, license-server calls, or WhatsApp module.
- [x] Local JSON persistence with backup and restore.
- [x] POS for takeaway, dine-in, and delivery.
- [x] Kitchen queue and order status transitions.
- [x] Product catalog, categories, stock movements, halls, tables, and reservations.
- [x] Combo offers with component stock consumption.
- [x] Raw materials, recipes, recipe-based stock consumption, and cost estimates.
- [x] Suppliers, purchase entries, supplier settlement records, wallets, and payment methods.
- [x] Customer credit invoices and invoice-linked collection.
- [x] Courier records, delivery assignment, and delivery tracking.
- [x] Discount codes, shifts, cash reconciliation, returns, and invoice editing.
- [x] Staff records, attendance, payroll entries, and role records.
- [x] Sales report, costing report, recoverable deleted records, and CSV export.

## Not yet verified

- [ ] Latest source commit has completed the GitHub Actions Windows portable build.
- [ ] End-to-end operation on a physical Windows 7 computer.
- [ ] Printer, cash drawer, barcode scanner, and LAN/mobile-device compatibility tests.
- [ ] Screen-by-screen parity against every workflow of the recovered original package.

## Architecture note

This is a new independent implementation. It stores data in a local JSON file rather than reusing the original application's SQLite database or protected executable. The feature list above describes implemented areas, not proof of exact one-to-one parity with the original commercial program.
