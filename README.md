# Xbook

React and TypeScript invoicing workspace with an Express server for Gemini document extraction.

## Run locally

1. Install dependencies with `npm install`.
2. Create `.env` beside `package.json`, using `.env.example` as a template. Set `GEMINI_API_KEY` for real document extraction. The server loads `.env`, rather than `.env.local`.
3. Run `npm run dev`.
4. Open http://localhost:3000.

Without a configured Gemini key, automatic extraction is disabled. Xbook never inserts simulated vehicle data. Review every extracted field before adding it to an invoice.

## Workflow

- **Invoices:** Create an invoice using a saved consignee. Add saved items, enter shipment-specific chassis and engine numbers, edit invoice details, then preview and print.
- **Items:** Create, edit, duplicate, and save reusable vehicle models and spare parts. These records do not contain unique chassis or engine numbers.
- **Consignees:** Save customer names, addresses, and optional buyer details for use in invoices.
- **Company Info:** Edit exporter details, banking information, and the document signatory. Exporter and banking defaults are copied into new invoices; existing invoices retain their saved details.
- **General:** Edit application and invoice defaults, upload header/footer images, adjust print sizes and supporting document wording, download a JSON backup, and review invoice activity.

Document sets follow this workflow. Each new stage is saved as a separate snapshot linked to its earlier stage:

1. **Proforma:** A document titled **PROFORMA INVOICE**, plus an automatically generated individual **Letter of Undertaking** for each vehicle line. Undertakings use the proforma date and vehicle identity; spare parts do not generate vehicle contracts.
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

`npm run lint` performs TypeScript checks. The production server serves `dist` and retains the document extraction and PDF export endpoints. Restart the Express server after server-side changes.

## Fast deployment with Railway

Xbook includes a production `Dockerfile`, `/health` endpoint, Chromium PDF renderer, and `railway.json`. Push this directory to a private GitHub repository, create a Railway project from that repository, and Railway will detect the Dockerfile automatically.

Configure these service variables:

| Variable | Value |
| --- | --- |
| `HOST` | `0.0.0.0` |
| `DATABASE_PATH` | `/app/data/xbook.db` |
| `SETUP_TOKEN` | A new long random secret used only for first-account setup |
| `GEMINI_API_KEY` | Your Gemini key, if extraction is required |
| `GEMINI_MODEL` | `gemini-2.5-flash` |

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
