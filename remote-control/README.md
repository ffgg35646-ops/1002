# Sufra Remote Manager Control

This is a small remote bridge for the offline-first Sufra POS. It synchronizes only the primary manager account and the manager-only activity events listed below. It does not upload sales, order contents, customers, stock, payments, or the restaurant's database.

## What is synchronized

- The primary manager account (the local employee with id `e-admin`): display name, login code, active/disabled state, and salted scrypt password hash.
- Small manager-only activity records: adding another manager, changing the primary manager password, adding/editing/deleting a product, and editing/cancelling an order.

The POS continues to store products, orders, sales, stock, and all other working data locally. If there is no `remote-control.json` file, remote sync is not used and the POS remains fully offline.

## 1. Run the control service

Host this folder on a small server that is reachable from the internet. Put it behind an HTTPS reverse proxy (for example Caddy or Nginx); POS clients reject plain HTTP.

The service uses only Node.js built-in modules. Node.js 20 or newer is recommended.

Linux example:

```bash
export PORT=8787
export CONTROL_ADMIN_KEY="$(openssl rand -hex 32)"
export CONTROL_DATA_DIR="/var/lib/sufra-control"
node remote-control/server.js
```

Keep the value of `CONTROL_ADMIN_KEY` private. Keep `CONTROL_DATA_DIR` on persistent storage and back it up. Do not expose the service directly over plain HTTP; terminate TLS at the reverse proxy.

The owner panel is available at:

```
https://YOUR-HOST/control
```

Enter the `CONTROL_ADMIN_KEY` in the panel. The key is held in the browser tab only and is not saved to local storage.

## 2. Create a separate client entry

In the owner panel, add a client (restaurant). The panel generates a one-time client token. Copy the JSON configuration shown after creation.

It has this format:

```json
{
  "serverUrl": "https://YOUR-HOST",
  "clientToken": "ONE-CLIENT-SPECIFIC-TOKEN"
}
```

Create a file named `remote-control.json` in the customer's `Sufra POS Data` folder, beside `sufra-data.json`. For a portable Windows build, that data folder is beside the portable EXE.

Use a different token for every restaurant. Do not reuse or publish client tokens. The owner panel can rotate a client's token; after rotation, replace the file on that client with the newly displayed configuration.

## 3. Sync and conflict rule

The POS tries to synchronize at startup, after a save, and every 60 seconds while running. When the internet is unavailable, it keeps working locally and retries later.

- A local manager password change is uploaded when the client is online and no newer owner change exists.
- If the owner changes the manager account while the client is offline, the owner's newer revision wins when the client reconnects. The client's older local manager credentials are replaced.
- If the client has changed the password and synchronized it first, that becomes the current server version; the owner can still replace it afterward from the panel.
- Disabling the primary manager remotely removes that manager's active local session after the update is received. Other employee accounts are not removed.
- Any owner-side change to the primary manager account forces that manager to sign in again with the updated credentials. Cashier sessions are not affected.

The server never stores a plain-text manager password. The owner panel sends the password over HTTPS; the server creates a random salt and a scrypt hash before storing the account update.

## 4. Current scope and limitations

- This first version controls only the primary manager account (`e-admin`). Additional manager users can still be created locally, and the event “manager added” is logged.
- The activity log is deliberately limited to manager-added, manager-password, product add/edit/delete, and order edit/cancel events.
- The service does not remotely update product or order records; it only records those manager actions. The business data remains local on the POS.
- This source branch is not deployed. A public HTTPS host and one unique client token per restaurant are required before remote control can operate.

## Standalone Windows Owner Control application

The repository also builds a separate `Sufra-Owner-Control-1.1.0-Windows-x64.exe` portable application. Run it on the owner's Windows computer, enter the public HTTPS address of the control service, and it opens the owner panel in its own application window. The address is remembered on that computer. The owner enters the control admin key in the panel.

This desktop app is only the owner interface. The remote-control Node.js service must still be running on a public HTTPS host with the `CONTROL_ADMIN_KEY` and persistent data directory configured. The customer POS remains a different EXE and continues to work offline.

## Hosting on Vercel (recommended for this repository)

The Vercel-ready adapter is in remote-control-vercel/. When creating the Vercel project, connect this repository and set its Root Directory to remote-control-vercel (Framework Preset: Other). This folder uses Vercel Functions and MongoDB Atlas; it does not run the file-based server.js process above.

Set these encrypted Production environment variables in the Vercel project:

- MONGODB_URI: a dedicated MongoDB Atlas connection string for the sufra_pos_control database.
- MONGODB_DB: sufra_pos_control.
- CONTROL_ADMIN_KEY: a random secret of at least 32 characters.

The Atlas database user should have only readWrite on sufra_pos_control, not atlasAdmin. Never commit these values, a client token, or a manager password to the repository.

The owner panel is https://YOUR-PROJECT.vercel.app/control; the POS config uses the root origin, for example https://YOUR-PROJECT.vercel.app, with a unique client token for every restaurant. The /health endpoint verifies the Vercel Function can connect to Atlas.

For Vercel, the old JSON file store is not used. Client records and manager activity logs are stored in MongoDB so they survive function restarts and deployments.
