# Xbook workspace foundation

- [x] Audit the previous rebuild. Navigation was ephemeral, shell markup lived in the invoice coordinator, and searches were confined to individual modules.
- [x] Implement URL navigation and reusable page layouts.
- [x] Connect global search, quick creation, account access and view preferences.
- [x] Verify workflow, keyboard, responsive and production regressions.

The workspace owns navigation and page-level failure handling. Feature modules continue to own record workflows. URLs identify the active module, invoice and tab and preserve table state. Browser storage holds only layout preferences. Stripe's resource search and Linear's URL filters informed this structure. [Stripe Dashboard search](https://docs.stripe.com/dashboard/search) ? [Linear filters](https://linear.app/docs/filters)

The Express process serves authentication, versioned owner-scoped state and document rendering. SQLite and PostgreSQL share a repository contract. Invoice transitions create snapshots and retain issued records. Catalog codes remain independent from those snapshots. The settings and account modules manage the single owner, company identity and data backups. Existing state endpoints remain compatible. Server paging would still require transferring the full aggregates used by the current editor and revision protocol, so this release uses the paginated client register. Migration to row-oriented storage should be designed with revision and backup compatibility before changing that contract.

## Module responsibilities

| Module | Owner workflow and dependencies |
| --- | --- |
| Invoices | The register shows real shipment readiness. The owner creates a proforma, verifies lines, produces a customs snapshot with LC details and produces final documents with shipping details. A correction starts a new draft. Drafts and issued documents have separate audit histories. |
| Items | The owner keeps reusable vehicle and spare defaults. Adding to an invoice copies defaults, while refreshing draft codes is an explicit action. Catalog search includes both HS and HSN. |
| Consignees | The owner keeps delivery and buyer details, which are copied into invoices at creation. Existing invoices keep their own details. |
| Company Info and General | Company, bank and signatory defaults feed invoice setup and document rendering. Settings cover printing, security and backups. Account management uses the existing authenticated owner session. |

## Workspace architecture before simplification

The shell stays mounted while records change. Desktop collapse and module group preferences persist locally. Mobile opens a drawer and Escape closes it. The header includes a record breadcrumb, cloud save status, quick invoice creation, installation help and account controls. Ctrl/Cmd+K opens search across the loaded invoice, catalog and consignee records. Invoice results open the exact document stage. Directory results open their matching list filters. The page header is shared across modules and page rendering failures stay within the shell.

Search, sorting, stage, readiness, item type and list page are stored in query parameters. Editing a filter resets its list page. Register search indexes stage invoice numbers by workflow in one pass instead of scanning every document for each row. The invoice Activity tab reads that document's recorded audit entries. Session expiry keeps unsent edits in memory and explains how to re-authenticate in a second tab before retrying.

## Verification and limits

Type checks, production build, 34 domain tests and two isolated database tests passed. Chromium verified all seven requested screen widths, global search, invoice/tab restore on reload, register filter preservation, dialog keyboard interaction, unsaved settings and module navigation. The existing workspace and list suites passed. Emitted entry JavaScript is 361.48 KB (108.41 KB gzip), compared with 352.19 KB (105.81 KB gzip) in the previous local build. This is about 2.6 KB additional compressed JavaScript for the new shell and routing. It is an asset-size comparison; field latency has not been measured.

Server pagination, named saved views and fine-grained roles remain future work. The existing JSON storage and single-owner scope set the current limits. The shell and table components still use the existing design tokens and primitives. The tests do not certify WCAG 2.2 AA, validate a production PostgreSQL instance or publish to Render.

The full document browser suite passed across proforma, customs and final PDFs, ZIPs and editable PowerPoint exports. The OCR suite passed for images, multi-page PDFs, draft capture, batch review and no external document upload. The authenticated API header check passed after adding no-store to API responses.


## Simplified workspace

The register starts with a single create action, local search and a status filter. The sidebar links directly to the five modules. Invoices use Line items, Invoice details and Preview & print. Incomplete details are grouped in a collapsed summary. After a later stage exists, its stage button opens the document. Global search, the duplicate create action, expandable sidebar groups, optional sort controls and the dedicated Activity tab were removed. The General page still displays recent activity, and record links and search state still survive reloads.
