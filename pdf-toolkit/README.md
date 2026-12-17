# PDF Swift

A self-hosted React and Express PDF toolkit with a browser editor, native document conversion, English OCR, temporary downloads and authenticated MongoDB GridFS storage.

## Admin workspace

The separate [`admin`](admin/README.md) frontend deploys independently and uses this same backend at `/api/admin`. It includes role-based user management, file metadata and deletion, verified payments, support messages, queue monitoring, availability controls, and an audit trail. See its README for local setup, first-owner bootstrap, permissions, operational limits, and Vercel deployment.

## Editor behavior

Double-click extracted text to edit it; select text to apply bold, italic, underline, color or size. Move and resize text, images and shapes. Undo/redo and page navigation preserve changes. Device drafts recover edits after refresh for up to 24 hours and are separated by signed-in account. Preview the exported PDF before sharing it.

Exports remove only changed text runs using PyMuPDF, retaining untouched PDF content. Existing text retains its source font, size, color and emphasis: reusable embedded TrueType/OpenType fonts are extracted from the uploaded PDF and reused in the browser and export; standard PDF faces export as their original standard face. Page editing keeps independently styled runs separate. Noto Sans is available for new text or an explicitly selected replacement. Unavailable fonts and missing glyphs produce an error rather than silent substitution. PDF.js workers, fonts, CMaps and WASM assets are served locally and copied from installed dependencies during `prestart` and `prebuild`.

Choose **Document Flow** in the editing-mode selector before starting to edit a body-text PDF. Paragraphs wrap onto later pages as you type; deletion pulls text back and unused generated pages disappear. Enter splits a paragraph, Backspace at its start joins it to the previous paragraph, and undo/redo covers document-wide layout changes. Use **Edit whole paragraph** to replace or select a paragraph that spans pages. Draft recovery remembers the editing mode. Export creates real searchable PDF pages and removes the original imported body text.

Document Flow supports up to 100 source pages, 200 output pages and 500,000 characters. It retains each paragraph's source font, size, color and emphasis. Mixed formatting within a paragraph requires the page editor rather than being silently flattened. Text in the outer 36-point margins stays anchored as headers/footers; images and drawings reserve full-width vertical bands, so body text flows above/below them. Empty trailing body-only pages disappear; source pages with anchored content remain in place. Added pages are blank sheets of the last source page's size; headers/footers are not repeated onto them. Detected tables, columns, rotated pages/text, scans, pending redactions and full-page image backgrounds require the page editor instead. PDF structure is inferred, so inspect the preview before sharing.

PDFs contain positioned drawing instructions rather than Word paragraphs. The page editor preserves positioned layouts; Document Flow reconstructs a body-text document and is not full Microsoft Word compatibility. Subset fonts may lack newly typed characters; fonts stored as raw Type1/CFF or Type3 cannot currently be reused for editing. These require explicitly selecting a replacement font. Standard-font browser previews use metric-compatible/local faces; arbitrary PDFs cannot be guaranteed pixel-identical after changing text. Exporting changes can invalidate existing digital signatures. Text replacement is not a secure document-redaction workflow.

Hosted deployments must update the frontend and backend together: both `/api/convert/editor-source` and `/api/convert/flow-import` must reach the Express server, with the pinned Python requirements installed. Set `REACT_APP_API_URL` to the backend HTTPS API URL before building the frontend. A frontend SPA fallback returning HTML for these requests is now reported as an unavailable editor service. Optional draft storage cannot prevent import or export.

## Tools and limits

PDF to DOCX uses pdf2docx. PDF to XLSX extracts detected tables with PyMuPDF. PDF to JPG renders every page. DOCX/XLSX to PDF require LibreOffice. Strong compression requires Ghostscript and retains text/vector content. Other tools include merge, split, image to PDF, watermark, password protect/unlock and English OCR. Queued conversions run the same real controllers as direct requests.

Defaults are 5 conversions/hour, 10 MB combined upload and 10 files for free users; premium allows 50 MB and 20 files without the hourly conversion cap. The document limit is 500 pages. Independent request and OCR limits still apply. Premium priority applies to background queues. Temporary outputs expire after one hour; authenticated cloud outputs expire after 30 days on both plans. Cleanup runs periodically, so physical deletion can follow expiry by several minutes. Cloud downloads require the owning account; guest downloads use expiring resource-specific capabilities.

## Local setup

Use Node.js 22, Python 3.10+, MongoDB, and LibreOffice. Install Ghostscript for strong compression. Redis and a separate worker are needed only for background jobs; direct tools work with `REDIS_ENABLED=false`.

From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r pdf-toolkit/server/requirements.txt
cd pdf-toolkit/server
npm ci --legacy-peer-deps
npm start
```

Configure `server/.env` with `MONGO_URI`, a strong `JWT_SECRET`, `CLIENT_URL` (default local frontend http://localhost:3000), `PORT` (5000) and `REDIS_ENABLED=false` for local direct processing. The repository-root virtual environment is detected automatically. Else set `PYTHON_EXECUTABLE`; set `LIBREOFFICE_PATH` and `GHOSTSCRIPT_PATH` when executables are not on the expected paths. See `.env.example` for existing integration configuration; never commit credentials.

In another terminal:

```powershell
cd pdf-toolkit/client
npm ci --legacy-peer-deps
npm start
```

Set `REACT_APP_API_URL=http://localhost:5000/api` in the client environment before building. For queues, configure Redis on both server and worker and run `npm run worker` in the server directory. Run both processes against the same uploads volume. Only one worker process should own the configured queue concurrency unless capacity has been planned.

Billing requires Flutterwave API credentials and a webhook signing secret; webhooks fail closed without it. Email and advertising integrations are optional. Analytics and ad scripts load only after consent. Do not configure payment or email tests against live customer accounts.

## Verification

```powershell
cd pdf-toolkit/server
npm test
cd ../client
npm run test:ci
npm run build
npm run test:browser
npm run test:ui
cd ../..
.\.venv\Scripts\python.exe -m unittest discover -s pdf-toolkit/server/tests -p test_*.py
```

UI tests cover responsive routes at 320px, 390px and desktop widths, upload validation and ordering, account workflows, keyboard focus and an axe accessibility audit. Screenshots and the audit report are saved in the repository-root `test-results` folder.

Browser tests require installed Chrome (or `PDFSWIFT_BROWSER` pointing to Chromium). The harness verifies native source inspection over HTTP before launching Chrome and caches the fixture model by SHA-256 to avoid Windows resource contention during browser startup. It uses a local production build, a separate native API process, real PDF editing/export and stub storage metadata; no live database, payment or ad services. Backend tests exercise native conversion/OCR, storage rollback, access controls, session revocation, signed webhooks, payment replay and actual multipart validation. Live MongoDB, Redis, Flutterwave and office/strong-compression deployment checks remain separate operational checks.

Deployment details: [DEPLOYMENT.md](DEPLOYMENT.md). Bundled font license files are kept with the font assets. Review the licensing of native PDF dependencies, including PyMuPDF/pdf2docx, for your distribution model.
