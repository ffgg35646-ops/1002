# Sufra Remote Control on Vercel

This project is the serverless hosting adapter for Sufra POS remote manager control.

## Vercel project settings

- Repository: `ffgg35646-ops/1002`
- Root Directory: `.` (repository root; root `api/index.js`, `control.html` and `vercel.json` expose the service on the existing project URL)
- Framework Preset: Other
- Node.js runtime: 20.x or newer
- Production branch: `main`

## Environment variables

Add these as encrypted/sensitive Production (and Preview only when testing):

- `MONGODB_URI`: MongoDB connection string for the dedicated `sufra_pos_control` database.
- `MONGODB_DB`: `sufra_pos_control`
- `CONTROL_ADMIN_KEY`: random secret with at least 32 characters.

Do not commit environment variables or customer tokens to Git.

## Routes

- `GET /health`: verifies Vercel Function and MongoDB connectivity.
- `GET /control`: owner web panel.
- `GET /api/admin/clients`: list clients (owner key required).
- `POST /api/admin/clients`: create a client (owner key required).
- `POST /api/admin/clients/:id/token`: rotate a client token (owner key required).
- `PUT /api/admin/clients/:id/manager`: update the primary manager (owner key required).
- `GET /api/admin/clients/:id/logs`: read allowed activity logs (owner key required).
- `POST /api/client/sync`: POS client sync (unique Bearer token required).

The API stores only manager credentials (bcrypt for the Staff-backed SQLite POS and scrypt for the earlier JSON POS; never a plaintext password), client token hashes, a manager storage version, a manager revision, and the allow-listed manager activity log. The first sync from the Staff-backed POS explicitly replaces any legacy manager snapshot that may have been copied from the separate SQL users table. Sales, products, orders, customers, stock, and payments are not stored here.
