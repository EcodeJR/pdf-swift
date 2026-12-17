# PDF Swift Admin

Independent React/Vite frontend in `pdf-toolkit/admin`. It talks to the existing Express backend at `/api/admin`; it needs no separate database or API deployment. It does not import files or dependencies from the public frontend.

## Run locally

Use Node 22.12 or newer (the same Node version should be selected on the build host).

```sh
cd pdf-toolkit/admin
npm ci
```

Copy `.env.example` to `.env.local`, set `VITE_API_URL=http://localhost:5000/api`, then run `npm run dev`. Admin runs at `http://localhost:3001`. Keep `CLIENT_URL` pointing to the public app and set `ADMIN_URL=http://localhost:3001` in the backend environment. Restart the backend after changing environment variables.

## Set up the first owner

Register your email in the public app first. From `pdf-toolkit/server`, with the intended database configured in `.env`, run:

```sh
npm run admin:bootstrap -- --email you@example.com
```

This promotes an existing account, revokes its older tokens, and refuses to run when an owner already exists. It does not create a password or expose a public setup endpoint. Sign into the admin frontend with that account's existing password. The owner can assign `support` or `admin` to other existing users. Owner reassignment/recovery is an offline database operation; the UI cannot demote, suspend, or delete the owner. Do not run bootstrap against an unintended database.

## Deploy independently on Vercel

1. Create a **separate Vercel project** from this repository, with root directory **`pdf-toolkit/admin`**.
2. Framework: Vite. Build: `npm run build`. Output: `dist`. Install: `npm ci`.
3. Set `VITE_API_URL=https://your-backend.example/api` in the admin project's build environment. This is a public API URL, never a secret. Rebuild when it changes.
4. Set `ADMIN_URL=https://your-admin-project.vercel.app` on the existing backend. Use an exact origin without a path. Keep `CLIENT_URL` unchanged. Redeploy the backend.
5. Redeploy the public frontend to display announcements and tool availability. Backend enforcement works independently of public UI updates.
6. Run the bootstrap command once using the production backend environment, then sign in at the admin URL.

The app uses hash-based routing, so deep links work without SPA rewrite rules. `vercel.json` adds no-index, framing restrictions, and a content security policy. `npm run preview` is for local inspection, not a production API server. See the [Vite deployment guide](https://vite.dev/guide/static-deploy.html).

## Current modules

| Module | Available operations |
| --- | --- |
| Overview | Users, active premium accounts, retained file activity, storage totals, verified payment totals separated by currency |
| Users | Search and filter, inspect account metadata, suspend/restore, revoke sessions, grant dated premium access, revoke non-recurring premium, owner-only staff role assignment |
| Files and conversions | Paginated metadata and user/storage filters; delete all stored artifacts with their conversion record |
| Payments | Search verified payment events; read-only ledger |
| Support inbox | Read contact messages, update new/read/replied status, store internal notes; no outgoing email |
| Background jobs | Conversion/OCR counts and paginated history; cancel waiting/delayed/paused jobs and remove their queued uploads |
| Software controls | Maintenance, registration availability, announcements, per-tool switches, read-only deployment limits and integration configuration indicators |
| Audit trail | Actor, target, reason, requested before/after values, and pending/completed/failed outcomes |
| What comes next | Explicitly labeled roadmap, not placeholder buttons pretending to be active features |

Support can view accounts and overview data and manage messages. Admin can manage operations, normal accounts, files, jobs and messages, and view payments/audits. Owner can additionally manage staff accounts and roles. Staff accounts cannot be changed by other admins, and nobody can change their own role/access from this panel. Authorization is checked server-side on each request, following [OWASP's authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

## Sessions, audit, and operating limits

- Admin tokens have a dedicated audience/issuer, a 30-minute expiry, and a database-backed revocation record. Tokens live only in browser memory; reload/new tab requires sign-in. Regular 30-day member tokens cannot authorize admin endpoints, and admin tokens cannot authorize member routes.
- Mutations require the administrator's password and a 5–500 character reason. Passwords, session tokens, password reset tokens, raw job payloads, worker paths and document download tokens are excluded from admin responses and audit payloads. Admin responses are `no-store`.
- Audit intent is persisted before mutation; audit database failure prevents starting the change. These operations span MongoDB, Redis and filesystem storage and are **not globally transactional**. Pending/failed entries can require inspection for partial completion. File deletions are permanent.
- Suspension revokes account sessions and disconnects authenticated sockets. It does not cancel provider billing or prevent someone from using anonymous tools. Recurring premium cannot be revoked until provider-side cancellation is handled.
- Maintenance/per-tool changes stop new processing and apply to queued work. Workers wait for availability, bounded by the original one-hour upload lifetime; held jobs occupy an active worker slot. Work that already started can finish. Downloads, admin, sign-in and support remain available. Redis-off operation is reported explicitly.
- Operational settings are cached for five seconds per backend/worker process. Settings use revision checks to reject conflicting saves. The public app refreshes notices every minute and on window focus.
- Conversion records expire with files. Overview counts/graphs describe **retained records**, not lifetime conversion/failure analytics. Payment totals describe verified events, not settlement/refund-adjusted accounting. Integration indicators report configuration presence, not live health.
- Prices, upload quotas, OCR quotas and retention remain deployment settings until all their consumers can adopt one versioned policy. This panel does not imply these existing hardcoded paths are editable.
- MFA/passkeys, refunds, recurring subscription controls, durable failure analytics, support replies, team accounts and targeted feature rollouts are future modules. Add them behind explicit permissions and audited server actions; do not rely on hidden frontend controls.

## Verification

Backend: from `pdf-toolkit/server`, run `node --test --experimental-test-isolation=none tests/admin.test.js tests/security-routes.test.js`.

Admin build: `npm run build`. Browser smoke/accessibility checks: `npm run test:browser` (uses the existing public client's Playwright/axe tooling and Chrome; test tooling is not required to build/deploy this frontend). Browser fixtures mock API data and do not contact a live database. Backend HTTP tests use in-memory model doubles to exercise the real routes/auth/controller boundary; production MongoDB and Redis integration still need deployment smoke checks.
