# Sufra POS — Independent Edition

A fresh, offline-first restaurant POS desktop application. This is an independent implementation; it does not patch, unlock, or remove protections from any previous commercial build.

## What is included

- Opens directly into the manager dashboard.
- No product activation, machine code, license server, WhatsApp, or internet dependency.
- Point of sale for takeaway and dine-in orders.
- Kitchen order queue with preparation, ready, and served states.
- Tables, menu categories, products, prices, and stock counts.
- Reservations and customer records.
- Expenses, staff records, daily/monthly sales summaries, and CSV export.
- Printable receipts.
- Local JSON data store and manual backup/restore.

## Build a Windows portable executable

Requires Windows 10/11 x64, Node.js 20, npm, and internet access for the first dependency installation.

```powershell
npm install --no-audit --no-fund
npm run check
npm run dist:win
```

The portable executable is written to `release/`. The GitHub Actions workflow builds it automatically after a push to `main` and uploads it as a workflow artifact.

## Data location

When started from the portable executable, application data is saved in `Sufra POS Data` beside the executable. When run in development, data is saved in the user's Documents folder under `Sufra POS Data`.

## Important

- This independent edition uses a local JSON data file rather than SQLite. Backups are provided from inside Settings.
- This package is source code, not a prebuilt Windows executable. The Windows build must complete in GitHub Actions or on a connected Windows build PC.
- Windows 7 is not the current build target. This workflow targets Windows 10/11 x64.
