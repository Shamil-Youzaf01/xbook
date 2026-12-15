# Xbook product rebuild

## Existing system and baseline
React 19 + TypeScript + Vite; Express modular monolith; SQLite locally and Neon PostgreSQL when configured. Docker/Render serves the same origin for frontend, API, and Chromium exports. Single owner account, scrypt password hashes, hashed session tokens, HTTP-only cookies. No additional roles exist. App state is keyed per user with atomic revision checks. Preserve this model: a multi-tenant migration is not justified by current requirements.

```mermaid
flowchart LR
 Browser[React workspace] --> API[Express auth / state / exports]
 API --> Auth[Session and account service]
 API --> State[Validated state and revision checks]
 State --> DB[(SQLite or PostgreSQL)]
 Auth --> DB
 API --> Renderer[Chromium PDF / editable PPTX]
 Browser --> OCR[Local Tesseract RC scanning]
```

Modules: invoice register, invoice lines/details/document studio, saved vehicles/spares, consignees, company/bank/letterhead, settings/password/activity/backups. Main journey: create proforma, add catalog items or scan RC, verify identifiers, approve and create customs snapshot, add shipment details and create final snapshot. HS is for export documents; Indian HSN is for customs. Catalog defaults are copied, never silently pushed into issued documents. Corrections create a separate draft. Export formats, numbering and validation must remain intact.

Baseline: 34 domain tests and 2 database tests passed before changes. Existing browser suites cover documents, mobile lists, cloud retry, OCR, installation and corrections. Unrelated pre-existing server/Neon working-tree changes are not part of this redesign.

## Audit and decisions
| Issue | User impact | Implemented direction |
| --- | --- | --- |
| Repeated CSS overrides and hardcoded palettes | Inconsistent controls and unpredictable styling | Central five-color foundation, derived shades, spacing and type tokens |
| Hidden correction path on a line-items tab | Users cannot find how to fix issued invoices | Persistent correction action above workflow tabs |
| Register/catalog/directory render every match without sorting | Slow scanning and long pages | Shared pagination, explicit sort controls and result counts |
| Modals lack consistent focus containment/restoration | Keyboard users escape dialogs or lose context | Shared dialog lifecycle behavior for existing dialogs |
| Mixed oversized summaries and dense metadata | Weak hierarchy and visual noise | Compact actionable shipment summary, restrained surfaces and typography |
| Heavy components imported at startup | Unnecessary initial JavaScript | Lazy feature boundaries and loading skeleton |
| Settings forms can lose edits on navigation | Re-entry and potential mistakes | Shared dirty-form guard using existing navigation protection |

## Information architecture
Keep existing navigation identifiers and entry URL. Group Invoices under Workspace; Items and Consignees under Directory; Company Info and General under Administration. Keep their established labels for recognition. Header exposes current module, cloud state, installation, and account sign-out. Register is the actionable dashboard; do not add redundant metrics or a new dashboard route. Existing stage and tab navigation remain functional.

## Foundation and implementation boundaries
Design tokens live in src/styles/tokens.css; workspace presentation in src/styles/product.css; print stationery remains isolated. Shared pagination and loading controls live under components/ui; reusable hooks under hooks. Existing domain utilities and backend services remain their single sources of truth. No schema migration or API contract change is necessary. Native date text fields retain DD-MM-YYYY validation; replacing them with browser date inputs would change their contract.

## Security, reliability and deployment
Retain same-origin writes, session checks, per-user keys, upload limits, rate limiting and revisions. Preserve document rendering CSP. Do not cache API or RC data. Current database tests exercise account uniqueness, revoked sessions and concurrency. Back up through existing General JSON export and provider database snapshots before production changes. Roll back frontend changes through a previous Render Git deployment; no database migration is involved. Test against an isolated SQLite database, never production records.

## Scope of verification
Record actual results below after execution. Responsive checks target 360, 390, 768, 1024, 1280, 1440, 1920 pixels. Automated checks cannot certify full WCAG compliance; manual screen-reader testing and production PostgreSQL integration remain separate work. No speculative permissions, subscriptions or AI services are introduced.


## Implemented components and file map
- `styles/tokens.css`, `styles/product.css`: central color, type and spacing foundation; responsive shell, authentication, forms, tables, scanner and document controls.
- `components/ui`: reusable SearchField (clear action, searchbox semantics), SortSelect, Pagination, LoadingState and DialogLifecycle (focus containment, Escape and restoration).
- `hooks`: bounded pagination with query reset and dirty-form reporting through the existing save state system.
- `App`, `Sidebar`, `Navbar`: grouped navigation, skip link, contextual correction, guarded sign-out and lazy feature loading.
- Register, catalog and consignee directory: actual-data summaries, search, ordering and paginated results. Existing duplicate/delete/import/export controls remain.
- Company and General: consistent section layouts and unsaved-edit protection, including uploaded images. FormField supports accessible hints and errors. Invoice code hints distinguish HS from Indian HSN.
- `scripts/run-browser-check.mjs`: disposable local database/server wrapper for browser tests that previously needed a manually started server.
- `.github/workflows/checks.yml`: Node 22 install, type checks, domain/database tests and production build. Browser suites remain local checks requiring Chromium.

## Verified results
- Before changes: 34 domain tests and 2 database tests passed.
- TypeScript check and production build passed after implementation.
- Dedicated redesign browser checks: all seven requested widths, pagination, query reset, keyboard dialog focus, Escape, module navigation and no console exceptions.
- Workspace browser suite passed: failed-save retry, serial edits, bulk prices, incomplete drafts, repeat shipments, inline customer creation, issued-document correction, mobile and offline privacy.
- Real Tesseract OCR suite passed: images, multi-page PDFs, 20-page processing, oversized preview, mobile source, multi-vehicle grouping and no external document upload.
- Document suite passed: all stages, letterhead pagination, real PDF/ZIP and editable PPTX output, custom fields, version preservation and all responsive export controls.
- Initial JS before: 421.00 KB (127.01 KB gzip). Current initial JS: approximately 352 KB (105.76 KB gzip). This measures emitted assets, not an end-user latency benchmark. OCR/PDF/document modules are separate chunks; total functionality is preserved.

## Remaining limitations
No new backend schema or API architecture was needed: existing auth/data/export services already provide useful boundaries and tests. State is still stored as per-user JSON aggregates; pagination is client-side, so very large datasets would need a separately designed server query API. Legacy structural CSS remains underneath the new product layer; stationery is deliberately unchanged. Native browser confirmations are retained for destructive operations. The application remains single-owner, with no invented roles or tenant model. Full WCAG certification requires manual screen-reader review; production PostgreSQL and production provider deployment are not exercised by the isolated SQLite tests. Do not treat the redesign as proof of enterprise scale or compliance.

Screenshots are under `artifacts/redesign/`: before/after authentication and register at every requested width, plus after module screenshots. All screenshots use synthetic test records in a disposable local database.


## Reproducing checks
Run `npm run lint`, `npm test`, `npm run test:database`, and `npm run build`.
Then `node --import tsx tests/redesign.browser.mjs` captures the after state and checks all modules.
Use `node scripts/run-browser-check.mjs tests/documents.browser.mjs` and the same wrapper for `tests/lists.browser.mjs` to avoid touching local saved records. Existing `npm run test:workspace` and `node --import tsx tests/ocr.browser.mjs` start their own isolated servers.


Final list regression: passed consignee CRUD/search, desktop/tablet/mobile action alignment, actual touchscreen swipes, keyboard dismissal, deletion cancellation/confirmation and zero-transition reduced-motion support at 1440, 768, 390 and 320px. Synthetic pointer tests now scroll their targets into view before measuring/dragging, so viewport scrolling is not mistaken for a row-layout regression. Final workspace rerun and production rebuild also passed. CI configuration has been added locally; no hosted CI run or Render deployment is claimed.
