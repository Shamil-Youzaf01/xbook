# Xbook

React and TypeScript invoicing workspace with private, browser-based Tesseract RC scanning and an Express server for document exports.

## Run locally

1. Install dependencies with `npm install`.
2. Create `.env` beside `package.json`, using `.env.example` as a template. No OCR API key is required. The server loads `.env`, rather than `.env.local`.
3. Run `npm run dev`.
4. Open http://localhost:3000.

RC scanning runs locally in the browser with Tesseract. Worker, WASM, and English recognition data are bundled and served by Xbook; documents are not uploaded for OCR. PNG, JPEG, WebP, and PDFs up to 25 MB are supported. PDFs are rendered locally and limited to 25 pages per scan. The source viewer supports multi-page navigation, zoom, and fit-to-width independently of OCR; PDFs longer than the scan limit can still be previewed. OCR fills recognizable labelled fields; missing fields remain blank. Review chassis and engine numbers against the original and enter prices, freight, weights, and HSN codes manually. English OCR may miss regional-language or handwritten text.

`npm run dev` and `npm run build` prepare the local OCR assets automatically. The initial scan downloads these assets from your Xbook host. Browser processing needs sufficient device memory and a clear, upright scan. `npm run test:ocr` checks real image/PDF scanning and that no document upload or third-party OCR request occurs.

## Everyday workflow and mobile app

Xbook can be installed directly from its HTTPS address, without Google Play or the App Store. Click **Install app** for device-specific instructions. On Android Chrome, use the browser menu > Install app / Add to Home screen. On iPhone Safari, use Share > Add to Home Screen, enabling Open as Web App when offered. Both use the same cloud account and database. This is an installable web app, not a separate APK.

An internet connection is needed to open and save cloud records. The service worker provides a reconnect screen; it never caches API responses, RC documents or invoice records. Pending edits stay in memory in the open tab, with Retry and online reconnection support. Do not close a tab that reports unsaved changes. This is not offline invoice storage.

1. Create an invoice and choose a saved consignee, or add a new consignee without leaving the form.
2. Add saved products or upload an RC/PDF. The scanner suggests vehicle groups by chassis number; review these suggestions and split pages or combine adjacent groups when necessary.
3. Verify the RC identity fields against the source preview. Select a saved product to fill HSN, rate and freight; RC identifiers and recognized weights are preserved. Financial values are never guessed from an RC.
4. **Save draft(s)** at any time, even if identifiers, HSN, prices or weights are missing. Missing values have explicit draft metadata instead of being treated as confirmed zero values. You can finish the line items later.
5. Resolve the readiness checklist before downloading a document pack or creating the next stage. Incomplete previews carry a draft watermark. New scanned and catalogue vehicles require identity confirmation in review/edit before they are ready.
6. Select invoice lines to apply a common unit rate or line freight. Repeating a shipment clears its unique vehicle identifiers. A corrected draft starts a separate workflow, keeping previous document sets intact.

The mobile scanner has Review and Source tabs, PDF paging/zoom, and fixed save actions. The invoice register shows attention/complete filters and the next missing detail. Cloud status distinguishes pending saves, successful synchronization, failures and unsaved invoice-detail forms.

`npm run test:workspace` checks failed-save recovery, serialized edits, draft readiness, repeat shipments, inline customer creation, mobile layout and the offline cache. Build before running browser checks. `npm run test:ocr` exercises real local OCR for images/PDFs and multi-vehicle review.

## Workflow

- **Invoices:** Create an invoice using a saved consignee. Add saved items, enter shipment-specific chassis and engine numbers, edit invoice details, then preview and print.
- **Items:** Create, edit, duplicate, and save reusable vehicle models and spare parts. These records do not contain unique chassis or engine numbers.
- **Consignees:** Save customer names, addresses, and optional buyer details for use in invoices.
- **Company Info:** Edit exporter details, banking information, and the document signatory. Exporter and banking defaults are copied into new invoices; existing invoices retain their saved details.
- **General:** Edit application and invoice defaults, upload header/footer images, adjust print sizes and supporting document wording, download a JSON backup, and review invoice activity.

Document sets follow this workflow. Each new stage is saved as a separate snapshot linked to its earlier stage:

1. **Proforma:** A document titled **PROFORMA INVOICE**, plus one combined **Letters of Undertaking** document when the invoice contains vehicles. Each vehicle starts on a new page and uses the proforma date and its own identity. Spare parts have no undertaking.
2. **Customs:** After proforma approval and LC receipt, use **Create customs documents** and enter the LC number/date. This creates a **COMMERCIAL INVOICE & PACKAGING LIST**, with vessel, container, and BL details left blank. The proforma remains saved.
3. **Final:** After customs clearance and shipment, use **Create final documents** and enter the vessel, container, BL number/date, and shipment date. This creates the complete **COMMERCIAL INVOICE & PACKAGING LIST**, **NOC**, and **Beneficiary Certificate**. The earlier customs and proforma copies remain saved.

Use the stage buttons above the invoice to revisit earlier versions. Invoice numbering is generated from the register and current April–March financial year. In Invoice details, you can show/hide the printed details block or individual fields and add custom label/value fields limited to that section.

## Printing

Open an invoice, select **Preview & print**, and choose one of the documents available at its stage. **Print / Save PDF** prints the selected document. **Download this PDF** downloads it directly. **Download all PDFs** and **Download all PPTX** download the complete document set in the chosen format.

PDF and PowerPoint downloads have separate buttons for the selected document and the complete document set. Multiple documents are packed into a ZIP in the chosen format. PowerPoint exports each A4 printed page as native, editable text boxes, borders, and background shapes, preserving the print layout and pagination. Uploaded letterheads, logos, signatures, and seals remain images. Text is editable by line; changing prices or quantities in PowerPoint does not recalculate totals. Generate updated totals in Xbook before exporting.

Documents use Times New Roman on A4 portrait pages with 8 mm margins. Invoice text defaults to **7 pt**, and letters default to 12 pt. These sizes are adjustable in General. Invoice stationery follows the supplied customs invoice, and totals and amount in words are calculated from saved invoice data. Supporting document wording is editable in General.

The same header and footer repeat on every page of invoices, undertakings, NOCs, and beneficiary certificates. Upload PNG, JPEG, or WebP images in General, up to 1 MB each. Images fit without stretching or cropping. Recommended sizes at 300 DPI:

| Image | Printed size | Image dimensions |
| --- | --- | --- |
| Header | 194 × 40 mm | 2291 × 472 px |
| Footer | 194 × 10 mm | 2291 × 118 px |

Direct PDF and PPTX downloads use a local headless Chrome/Edge renderer on the Express server. Chrome and Edge are detected in standard Windows locations; Linux Chrome/Chromium paths are also supported. If needed, set `PDF_BROWSER_PATH` to an installed browser executable. No additional API key is required. For hosted deployments, install a compatible Chromium browser and Times New Roman fonts on the server. The browser print option remains available if a server browser is unavailable.

## Storage

The first visit asks you to create the single owner account (user ID and a password of at least 10 characters). Passwords are hashed with scrypt and sessions use an HTTP-only cookie. Invoices, reusable items, consignees, company details, and settings are stored in SQLite at `data/autoexport.db` by default. Set `DATABASE_PATH` to change the database location. Existing browser data is imported automatically after the first login and removed from localStorage. General provides a downloadable JSON backup.

## Checks and production

```powershell
npm run lint
npm test
npm run build
$env:NODE_ENV = "production"
npm start
```

`npm run lint` performs TypeScript checks. The production server serves `dist` and retains the authentication, saved-state, and document export endpoints. Restart the Express server after server-side changes.

## Free deployment with Render + Neon

Use the repository's `render.yaml` Blueprint to run the full app on Render Free, with accounts and saved data in Neon PostgreSQL. The Docker image includes Chromium for PDF/PPTX export. Local development still uses SQLite unless `DATABASE_URL` is set. Render refuses to start without `DATABASE_URL` to prevent saving data to ephemeral disk.

1. Create a free project at https://console.neon.tech. Choose a region near your Render service. In **Connect**, enable connection pooling and copy the PostgreSQL connection string, keeping its SSL parameters (`sslmode=require` and `channel_binding=require`). Treat it as a password.
2. Push these changes to your GitHub repository. In https://dashboard.render.com, select **New > Blueprint**, connect the repository, and select its `render.yaml`. Confirm the service plan is **Free**.
3. When Render asks for `DATABASE_URL`, paste the Neon connection string. No Render database or persistent disk is needed. The Blueprint configures production mode, public binding, port 10000, `/health`, and generates a random `SETUP_TOKEN`.
4. Wait for the deployment to become healthy. Open `https://YOUR-SERVICE.onrender.com/health`; it should return `{"status":"ok"}`. Then open the main URL. Find `SETUP_TOKEN` under the Render service's **Environment** settings and use it to create your owner account. Keep this token private.
5. Scanning requires no API key or paid OCR service. Any old `GEMINI_API_KEY` and `GEMINI_MODEL` variables can be removed from Render. Never put database credentials or other secrets in GitHub or `render.yaml`.
6. Create a sample invoice, sign out/in, and confirm it remains saved. Check PDF and PPTX downloads. Render Free has limited RAM; if a large export exceeds it, use the browser's **Print / Save PDF** option.

Render Free sleeps after 15 minutes without inbound traffic, and waking takes about a minute. Its local disk is temporary; Neon stores the application data independently. Both providers have free-tier usage limits. See https://render.com/docs/free and https://neon.com/pricing. PDF/PPTX files are generated on demand rather than stored on Render's disk.

### Preserve existing Railway data

Do not delete the Railway service or volume until you verify the migrated records. If you have existing accounts or invoices, migrate **before** creating an owner account on the new deployment:

1. Obtain a consistent SQLite backup from the old host. Use SQLite's backup command/API, or stop writes and checkpoint/stop the old server before copying the database. Copying only a live `.db` file can omit recent WAL writes. The Railway Docker default was `/app/data/xbook.db`.
2. On a trusted local machine, set `DATABASE_URL` to the new Neon connection string using an ignored `.env` file or your shell. Run `npm run migrate:sqlite -- "C:/path/to/xbook-backup.db"`.
3. The script creates the schema, requires an empty destination, and copies accounts, password hashes, and all saved application state in one transaction. It does not copy sessions. Sign in to Render with your existing user ID and password.
4. Verify your invoice count, company information, settings, and exports before retiring Railway. Keep the backup private and outside the repository. If the expired Railway account prevents access, recover the volume through Railway before removing the service.

### Database checks

`npm run test:database` tests an isolated temporary SQLite database. To run the same account/session/concurrent-save checks on PostgreSQL, set `TEST_DATABASE_URL` to an **empty disposable test database**, then run that command. Do not use a production connection string: the tests create an owner and records. The tests do not read your normal `DATABASE_URL`.

## Fast deployment with Railway

Xbook includes a production `Dockerfile`, `/health` endpoint, Chromium PDF renderer, and `railway.json`. Push this directory to a private GitHub repository, create a Railway project from that repository, and Railway will detect the Dockerfile automatically.

Configure these service variables:

| Variable | Value |
| --- | --- |
| `HOST` | `0.0.0.0` |
| `DATABASE_PATH` | `/app/data/xbook.db` |
| `SETUP_TOKEN` | A new long random secret used only for first-account setup |

Attach a Railway volume to the service and mount it at `/app/data`. Do this before creating the owner account; without the volume, SQLite data disappears on redeployment. Generate a public domain and set the health-check path to `/health`. Railway supplies `PORT` automatically.

For a local production-equivalent deployment, set `SETUP_TOKEN` in `.env`, then run:

```powershell
docker compose up --build -d
```

Open http://localhost:3000 and use the setup token when creating the owner account. The named Docker volume `xbook_data` preserves the SQLite database across container replacements.

For the isolated browser workflow tests, build the app and start the production server on port 3100 in a separate terminal:

```powershell
npm run build
$env:PORT = "3100"
$env:NODE_ENV = "production"
npm start
```

Then run `npm run test:browser`. Set `APP_TEST_URL` to test another local URL. These tests use a fresh browser context, create their own records, and leave your browser's saved invoices untouched.


## Product design and regression checks
The implemented design foundation, navigation audit, architecture decisions and verification results are documented in [docs/REDESIGN.md](docs/REDESIGN.md). Workspace styles use five foundational tokens in `src/styles/tokens.css`; document stationery remains independent.

After `npm run build`, run `node --import tsx tests/redesign.browser.mjs` for module screenshots and responsive/keyboard checks against a temporary database. Run `node scripts/run-browser-check.mjs tests/documents.browser.mjs` or `tests/lists.browser.mjs` for isolated export and list checks. These commands require a supported local Chromium/Chrome/Edge executable. Screenshots are written to `artifacts/redesign/` using synthetic records.
