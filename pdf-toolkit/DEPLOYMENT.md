# Deploying PDF Swift

Build the server image from `pdf-toolkit/server`:

```sh
docker build -t pdf-swift-server .
```

The image includes Node 22, Python PDF requirements, LibreOffice and Ghostscript. Install dependencies from the committed lockfiles. Supply environment secrets at runtime. Required configuration is `MONGO_URI`, `JWT_SECRET`, `CLIENT_URL`, `PORT` and the client build's `REACT_APP_API_URL`. Restrict MongoDB network access to your deployment and require verified TLS for MongoDB, Redis and SMTP.

Run the API with `node server.js`. Background processing additionally needs Redis and a worker running `node worker.js`. Both processes must share `/usr/src/app/uploads`, since queued inputs and temporary outputs are filesystem-backed. Configure `REDIS_HOST`, `REDIS_PORT`, optional `REDIS_USERNAME`/`REDIS_PASSWORD` and `REDIS_TLS=true` for TLS. Set `REDIS_ENABLED=false` when deploying direct tools without queues. Do not serve uploads as static files; downloads pass through ownership or capability checks.

Cloud bytes live in GridFS and expire after 30 days. Temporary outputs expire after one hour. The API performs scheduled cleanup; it must remain running for cleanup to occur. Use backups according to your retention policy. Test deletion against a disposable deployment database before release. Existing metadata-only cloud records cannot recover bytes that were never stored.

Build the frontend with `npm ci --legacy-peer-deps` and `npm run build` from `client`. Publish the entire build directory, including `pdf.worker.min.mjs` and `pdfjs-assets`. Configure an SPA fallback to `index.html` only for application routes; static PDF worker/font/WASM requests must return the actual files. Set the API origin before building and permit it in server CORS. Use HTTPS on both origins.

Configure Flutterwave credentials, `FLW_WEBHOOK_HASH`, premium amount/currency and optional recurring payment plan only after sandbox verification. Verify a checkout, a duplicate webhook, a renewal, cancellation and paid-through expiry before accepting live payments. Keep verification API calls enabled; browser redirects alone do not activate premium. Existing premium accounts without an expiry need a deliberate billing-data migration, not an invented date.

Run the documented tests before deployment, then smoke-test Word/Excel to PDF, strong compression, authenticated cloud downloads, guest expiry, account deletion and queued jobs in the target environment. Those integrations depend on installed native programs, shared storage and external services. Conversion memory use varies with page complexity; enforce request/body limits at the reverse proxy and choose process concurrency for available memory.
