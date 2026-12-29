import { applyPackingDetails } from './utils/stageWorkflow';
import type { InvoiceSectionHeading } from './types/exportTypes';
import { SavedItemPicker } from './components/SavedItemPicker';
import { catalogColours, findCatalogItem, uniqueColours } from './utils/catalogItems';
import { LoadingState } from './components/ui/LoadingState';
import { WorkspaceShell } from './app/WorkspaceShell';
import { useWorkspaceRoute, type InvoiceTab } from './app/useWorkspaceRoute';
import { lazy, Suspense, useEffect, useState } from "react";
import {
  LoaderCircle,
  ScanLine,
  Plus,
} from "lucide-react";
import { CasesListView } from "./components/CasesListView";
import { ItemsManager } from "./components/ItemsManager";
import { ItemCatalogManager } from "./components/ItemCatalogManager";
import { CaseDetailsEditor } from "./components/CaseDetailsEditor";
const DocumentStudio = lazy(() => import("./components/DocumentStudio").then(module => ({ default: module.DocumentStudio })));
import { CreateCaseModal } from "./components/CreateCaseModal";
const DocumentExtractorModal = lazy(() => import("./components/DocumentExtractorModal").then(module => ({ default: module.DocumentExtractorModal })));
import { ConsigneesView } from "./components/ConsigneesView";
const GeneralSettings = lazy(() => import("./components/GeneralSettings").then(module => ({ default: module.GeneralSettings })));
import { CustomsPackingModal, StageTransitionModal } from "./components/StageTransitionModal";
import {
  CatalogItemModal,
  EMPTY_CATALOG_ITEM,
} from "./components/CatalogItemModal";
import { useToast } from "./components/ToastProvider";
import {
  AppSettings,
  AppView,
  CatalogItem,
  CompanyInfo,
  Consignee,
  ExportCase,
  ExportItem,
  VehicleItem,
} from "./types/exportTypes";
import { INITIAL_DEFAULT_CASES } from "./data/defaultCases";
import { INITIAL_CATALOG } from "./data/defaultCatalog";
import {
  createInvoice,
  DEFAULT_COMPANY,
  DEFAULT_SETTINGS,
  nextInvoiceNumbers,
  normalizeSettings,
} from "./data/appDefaults";
import { useSavedState, readSaved, localDate, confirmNavigation } from "./utils/storage";
import { exportCaseToCSV } from "./utils/csvExporter";
import { splitEngineDetails } from "./utils/engineDetails";
import { invoiceReadiness } from "./utils/invoiceReadiness";
import { validateStoredValue } from "./utils/stateValidation";
import { displayMonthYear } from "./utils/monthYear";
import { saveScannedModels } from "./utils/scanReview";
import { allocateFreight, isValidFreightTotal } from "./utils/calculations";

const CASES_KEY = "autoexport_multi_cases_registry_v2";
const CATALOG_KEY = "autoexport_master_item_catalog_v1";
const CONSIGNEES_KEY = "autoexport_consignees_v1";
const COMPANY_KEY = "autoexport_company_v1";
const SETTINGS_KEY = "autoexport_settings_v1";

function initialConsignees(): Consignee[] {
  const cases = readSaved<ExportCase[]>(CASES_KEY, INITIAL_DEFAULT_CASES);
  const unique = new Map<string, Consignee>();
  cases.forEach((c) => {
    const party = c.parties.consignee;
    const key = `${party.name.trim().toLowerCase()}|${party.address.trim().toLowerCase()}|${party.country.trim().toLowerCase()}`;
    if (!unique.has(key))
      unique.set(key, { ...party, id: crypto.randomUUID() });
  });
  return [...unique.values()];
}

export default function App() {
  const toast = useToast();
  const [cases, setCases, casesError, casesLoading] = useSavedState<
    ExportCase[]
  >(CASES_KEY, INITIAL_DEFAULT_CASES);
  const [catalog, setCatalog, catalogError, catalogLoading] = useSavedState<
    CatalogItem[]
  >(CATALOG_KEY, INITIAL_CATALOG);
  const [consignees, setConsignees, consigneeError, consigneesLoading] =
    useSavedState<Consignee[]>(CONSIGNEES_KEY, initialConsignees());
  const [company, setCompany, companyError, companyLoading] =
    useSavedState<CompanyInfo>(COMPANY_KEY, DEFAULT_COMPANY);
  const [settings, setSettings, settingsError, settingsLoading] =
    useSavedState<AppSettings>(
      SETTINGS_KEY,
      DEFAULT_SETTINGS,
      normalizeSettings,
    );
  const { view, invoiceId, tab: invoiceTab, settingsTab, go } = useWorkspaceRoute();
  const setInvoiceTab = (tab: InvoiceTab) => go('invoices', invoiceId, tab);
  const [headingDraft, setHeadingDraft] = useState<InvoiceSectionHeading | null>(null);
  const [creating, setCreating] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [itemSelection, setItemSelection] = useState({ invoiceId: "", itemId: "" });
  const selectedCatalogItem = itemSelection.invoiceId === invoiceId
    ? catalog.find(item => item.id === itemSelection.itemId)
    : undefined;
  const [newCatalogItem, setNewCatalogItem] = useState<CatalogItem | null>(
    null,
  );
  const [editingCustomsPacking, setEditingCustomsPacking] = useState(false);
  const [creatingStage, setCreatingStage] = useState(false);
  const currentCase = cases.find((c) => c.id === invoiceId);
  const stageDocuments = currentCase
    ? cases.filter(
        (c) =>
          (c.workflowId || c.id) === (currentCase.workflowId || currentCase.id),
      )
    : [];
  const currentIssues = currentCase ? invoiceReadiness(currentCase) : [];
  const nextStage = currentCase?.stage === "PROFORMA" ? "CUSTOMS" : "FINAL";
  const nextDocument = stageDocuments.find((c) => c.stage === nextStage);
  const canEditCustomsPacking = currentCase?.stage === "CUSTOMS" && !nextDocument;
  const currentWorkflowId = currentCase
    ? currentCase.workflowId || currentCase.id
    : "";
  const itemsLocked =
    stageDocuments.some((c) => c.stage === "CUSTOMS" || c.stage === "FINAL");
  const storageError =
    casesError ||
    catalogError ||
    consigneeError ||
    companyError ||
    settingsError;

  function navigate(next: AppView) {
    if (!confirmNavigation()) return false;
    go(next);
    setExtracting(false);
    setHeadingDraft(null);
    setNewCatalogItem(null);
    setCreatingStage(false);
    setEditingCustomsPacking(false);
    return true;
  }
  function updateInvoice(
    updated: ExportCase,
    action = "Invoice details saved",
    applyUpdate = (_latest: ExportCase) => updated,
  ) {
    setCases((prev) =>
      prev.map((c) =>
        c.id === updated.id
          ? {
              ...applyUpdate(c),
              lastModified: new Date().toISOString(),
              auditLog: [
                ...c.auditLog,
                {
                  id: crypto.randomUUID(),
                  timestamp: new Date().toISOString(),
                  action,
                  user: "App",
                  details: updated.commercialInvoiceNo,
                },
              ],
            }
          : c,
      ),
    );
  }
  function updateItems(items: ExportItem[] | ((previous: ExportItem[]) => ExportItem[])) {
    if (!currentCase || itemsLocked) return;
    updateInvoice(currentCase, "Invoice items updated", latest => {
      const nextItems = typeof items === "function" ? items(latest.items) : items;
      const nextIds = new Set(nextItems.map(item => item.id));
      const previousIds = new Set(latest.items.map(item => item.id));
      const firstNewItem = nextItems.find(item => !previousIds.has(item.id));
      const sectionHeadings = latest.sectionHeadings?.map(heading => {
        if (!heading.beforeItemId) return firstNewItem ? { ...heading, beforeItemId: firstNewItem.id } : heading;
        if (nextIds.has(heading.beforeItemId)) return heading;
        const index = latest.items.findIndex(item => item.id === heading.beforeItemId);
        const next = latest.items.slice(index + 1).find(item => nextIds.has(item.id));
        return { ...heading, beforeItemId: next?.id };
      });
      return { ...latest, sectionHeadings, items: latest.allocatedFreightTotal === undefined ? nextItems : allocateFreight(nextItems, latest.allocatedFreightTotal) };
    });
  }
  function saveSectionHeading(heading: InvoiceSectionHeading, remove = false) {
    if (!currentCase || itemsLocked) return;
    updateInvoice(currentCase, 'Invoice section headings updated', latest => {
      const headings = latest.sectionHeadings ?? [];
      const remaining = headings.filter(item => item.id !== heading.id);
      const updated = { ...heading, title: heading.title.trim() };
      return {
        ...latest,
        sectionHeadings: remove ? remaining : headings.some(item => item.id === heading.id)
          ? headings.map(item => item.id === heading.id ? updated : item)
          : [...headings, updated],
      };
    });
    setHeadingDraft(null);
  }
  function updateFreightTotal(total?: number) {
    if (!currentCase || itemsLocked || (total !== undefined && !isValidFreightTotal(total))) return;
    const rounded = total === undefined ? undefined : Math.round(total * 100) / 100;
    updateInvoice(currentCase, "Invoice freight updated", latest => ({
      ...latest,
      allocatedFreightTotal: rounded,
      items: rounded === undefined ? latest.items : allocateFreight(latest.items, rounded),
    }));
  }
  function createCorrectedDraft(source: ExportCase) {
    if (source.stage === "PROFORMA" || !confirmNavigation()) return;
    const id = crypto.randomUUID();
    const date = localDate();
    const items = source.items.map(item => ({ ...item, id: crypto.randomUUID() }));
    const copiedIds = new Map(source.items.map((item, index) => [item.id, items[index].id]));
    const correction: ExportCase = {
      ...structuredClone(source),
      ...nextInvoiceNumbers(cases, settings.invoicePrefix),
      id,
      workflowId: id,
      sourceInvoiceId: source.id,
      caseTitle: `Correction of ${source.proformaNo}`,
      stage: "PROFORMA",
      proformaDate: date,
      commercialInvoiceDate: date,
      lcDetails: { lcNo: "", lcDate: "" },
      shippingDetails: { vesselName: "", containerNo: "", blNo: "" },
      items,
      sectionHeadings: source.sectionHeadings?.map(heading => ({
        ...heading, beforeItemId: heading.beforeItemId ? copiedIds.get(heading.beforeItemId) : undefined,
      })),
      auditLog: [],
      lastModified: new Date().toISOString(),
    };
    setCases(previous => [correction, ...previous]);
    go("invoices", id);
    toast.info("Corrected draft created.");
  }
  function openInvoice(id: string, tab: InvoiceTab = 'items') {
    if (!confirmNavigation()) return;
    go("invoices", id, tab);
  }
  function saveVehicleColour(vehicle: VehicleItem, colour: string) {
    setCatalog(previous => {
      const product = findCatalogItem(vehicle, previous);
      if (!product) return previous;
      const existing = catalogColours(product);
      const colours = uniqueColours([...existing, colour]);
      if (colours.length === existing.length) return previous;
      return previous.map(item => item.id === product.id ? { ...item, colours } : item);
    });
  }

  function addCatalogItem(item: CatalogItem) {
    if (!currentCase || itemsLocked) return;
    const base = {
      id: crypto.randomUUID(),
      units: 1,
      catalogId: item.id,
      hsCode: item.hsCode || "",
      hsnCode: item.hsnCode,
      netWeight: item.defaultNetWeight,
      grossWeight: item.itemType === "spare" ? item.defaultGrossWeight : item.defaultNetWeight,
      unitRate: item.defaultRate,
      freight: item.defaultFreight,
      amount: item.defaultRate,
    };
    const line: ExportItem =
      item.itemType === "spare"
        ? {
            ...base,
            itemType: "spare",
            description: item.name,
            boxCount: 1,
          }
        : {
            ...base,
            itemType: item.itemType,
            make: item.make,
            modelName: item.name,
            manufacturingMonthYear: displayMonthYear(item.defaultMfgYear),
            registrationMonthYear: "",
            chassisNo: "",
            engineNo: "",
            colour: "",
            ...splitEngineDetails(item.cc, item.engineType),
            isVerified: false,
          };
    updateItems(previous => [...previous, line]);
  }
  function backup() {
    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              version: 1,
              exportedAt: new Date().toISOString(),
              cases,
              catalog,
              consignees,
              company,
              settings,
            },
            null,
            2,
          ),
        ],
        { type: "application/json" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `xbook-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }
  async function restore(file: File) {
    try {
      if (file.size > 20 * 1024 * 1024)
        throw new Error("The backup exceeds the 20 MB restore limit.");
      const data = JSON.parse(await file.text()) as Record<string, unknown>;
      if (
        data.version !== 1 ||
        !Array.isArray(data.cases) ||
        !Array.isArray(data.catalog) ||
        !Array.isArray(data.consignees) ||
        !data.company ||
        !data.settings
      )
        throw new Error("This is not a valid Xbook backup.");
      const backupValues = [
        [CASES_KEY, data.cases],
        [CATALOG_KEY, data.catalog],
        [CONSIGNEES_KEY, data.consignees],
        [COMPANY_KEY, data.company],
        [SETTINGS_KEY, data.settings],
      ] as const;
      for (const [key, value] of backupValues) {
        const error = validateStoredValue(key, value);
        if (error) throw new Error(`Invalid backup: ${error}`);
      }
      if (
        !confirm(
          `Restore ${data.cases.length} invoice records from this backup? Current data will be replaced.`,
        )
      )
        return;
      setCases(data.cases as ExportCase[]);
      setCatalog(data.catalog as CatalogItem[]);
      setConsignees(data.consignees as Consignee[]);
      setCompany(data.company as CompanyInfo);
      setSettings(normalizeSettings(data.settings as AppSettings));
      go("invoices");
      navigate("invoices");
      toast.success(
        "Backup restored. Changes are being saved to the database.",
      );
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "The backup could not be restored.",
      );
    }
  }

  if (
    casesLoading ||
    catalogLoading ||
    consigneesLoading ||
    companyLoading ||
    settingsLoading
  )
    return (
      <div className="auth-screen">
        <div className="auth-loading" role="status">
          <LoaderCircle className="spin" />
          <span>Loading your invoicing database…</span>
        </div>
      </div>
    );

  return (
    <WorkspaceShell
      view={view}
      appName={settings.appName}
      record={currentCase && (currentCase.stage === 'PROFORMA' ? currentCase.proformaNo : currentCase.commercialInvoiceNo)}
      onNavigate={navigate}
      overlays={<>
      {creating && (
        <CreateCaseModal
          onAddConsignee={(party) => setConsignees(previous => [...previous, party])}
          consignees={consignees}
          invoiceNo={
            nextInvoiceNumbers(cases, settings.invoicePrefix)
              .proformaNo
          }
          onClose={() => setCreating(false)}
          onCreate={(party) => {
            const invoice = createInvoice(cases, company, settings, party);
            setCases((prev) => [invoice, ...prev]);
            openInvoice(invoice.id);
            setCreating(false);
            toast.success("Proforma invoice created.");
          }}
        />
      )}
      {editingCustomsPacking && currentCase && canEditCustomsPacking && (
        <CustomsPackingModal key={currentCase.id} invoice={currentCase} onClose={() => setEditingCustomsPacking(false)}
          onSave={packing => {
            updateInvoice(currentCase, "Customs packing details updated", latest => ({
              ...latest, items: applyPackingDetails(latest.items, packing),
            }));
            setEditingCustomsPacking(false);
            toast.success("Packing details saved.");
          }} />
      )}
      {creatingStage && currentCase && (
        <StageTransitionModal
          invoice={currentCase}
          onClose={() => setCreatingStage(false)}
          onCreate={(snapshot) => {
            setCases((prev) => [snapshot, ...prev]);
            openInvoice(snapshot.id, "documents");
            setCreatingStage(false);
            toast.success(
              `${snapshot.stage === "CUSTOMS" ? "Customs" : "Final"} document set created.`,
            );
          }}
        />
      )}
      <Suspense fallback={<LoadingState />}>{extracting && currentCase && !itemsLocked && (
        <DocumentExtractorModal
          isOpen
          onClose={() => setExtracting(false)}
          currentCase={currentCase}
          catalog={catalog}
          onAddExtractedVehicles={(vehicles) => {
            const result = saveScannedModels(vehicles, catalog);
            if (result.catalog !== catalog) setCatalog(result.catalog);
            updateItems(previous => [...previous, ...result.items]);
          }}
        />
      )}
      </Suspense>
      {newCatalogItem && currentCase && !itemsLocked && (
        <CatalogItemModal
          draft={newCatalogItem}
          title="Create and add item"
          submitLabel="Save & add to invoice"
          onChange={setNewCatalogItem}
          onClose={() => setNewCatalogItem(null)}
          onSave={(item) => {
            setCatalog((prev) => [...prev, item]);
            setNewCatalogItem(null);
            addCatalogItem(item);
          }}
        />
      )}
    </>}>
          {storageError && (
            <div role="alert" className="storage-error no-print">
              {storageError}
            </div>
          )}
          {view === "invoices" && invoiceId && !currentCase && <section className="page-content" role="status"><h1>Invoice unavailable</h1><button className="secondary-button mt-4" onClick={() => navigate('invoices')}>Return to register</button></section>}
          {view === "invoices" && (!invoiceId || currentCase) &&
            (!currentCase ? (
              <CasesListView
                cases={cases}
                onSelectCase={openInvoice}
                onCreate={() => setCreating(true)}
                onDelete={(id) => {
                  const parent = cases.find((c) => c.id === id);
                  if (!parent) return;
                  const workflowId = parent.workflowId || parent.id;
                  setCases(previous => previous.filter(c => (c.workflowId || c.id) !== workflowId));
                  toast.success("Invoice workflow deleted.");
                }}
                onCorrect={createCorrectedDraft}
              />
            ) : (
              <div className="invoice-workflow">
                <header className="invoice-heading no-print">
                  <div className="invoice-identity">
                    <h1>Invoice {currentCase.stage === "PROFORMA" ? currentCase.proformaNo : currentCase.commercialInvoiceNo}</h1>
                    <p>{currentCase.parties.consignee.name}</p>
                  </div>
                  <div className="invoice-stage-controls">
                    <nav className="invoice-stage-nav" data-stage={currentCase.stage.toLowerCase()} aria-label="Document stages">
                      {([
                        { id: "PROFORMA", label: "Proforma" },
                        { id: "CUSTOMS", label: "Customs" },
                        { id: "FINAL", label: "Final" },
                      ] as const).map(({ id, label }) => {
                        const document = stageDocuments.find(stage => stage.stage === id);
                        const active = currentCase.stage === id;
                        return <button key={id} type="button" disabled={!document && !active} aria-current={active ? "step" : undefined}
                          onClick={() => { if (document && !active) openInvoice(document.id); }}>{label}</button>;
                      })}
                    </nav>
                    {canEditCustomsPacking && <button type="button" className="secondary-button"
                      onClick={() => setEditingCustomsPacking(true)}>Edit packing details</button>}
                    {currentCase.stage !== "FINAL" && !nextDocument && (
                      <div className="invoice-stage-actions">
                        <button type="button" className="primary-button" onClick={() => setCreatingStage(true)}>
                          Create {nextStage === "CUSTOMS" ? "customs" : "final"} documents
                        </button>
                      </div>
                    )}
                  </div>
                </header>
                {currentIssues.length > 0 && invoiceTab !== "documents" && <details className="invoice-checks no-print">
                  <summary>{currentIssues.length} {currentIssues.length === 1 ? 'detail to review' : 'details to review'} before printing</summary>
                  <ul>{currentIssues.map(issue => <li key={issue}>{issue}</li>)}</ul>
                </details>}
                <div className="invoice-tabs no-print">
                  {(
                    [
                      { id: "items", label: "Line items" },
                      { id: "details", label: "Invoice details" },
                      { id: "documents", label: "Preview & print" },
                    ] as const
                  ).map((tab) => (
                    <button
                      aria-pressed={invoiceTab === tab.id}
                      key={tab.id}
                      className={invoiceTab === tab.id ? "active" : ""}
                      onClick={() => { if (confirmNavigation()) setInvoiceTab(tab.id); }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {invoiceTab === "items" && (
                  <>
                    {!itemsLocked && (
                      <div className="invoice-add-bar no-print">
                        <form className="invoice-add-form" onSubmit={event => {
                          event.preventDefault();
                          if (selectedCatalogItem) addCatalogItem(selectedCatalogItem);
                        }}>
                          <SavedItemPicker key={currentCase.id} catalog={catalog} selected={selectedCatalogItem}
                            onSelect={item => setItemSelection({ invoiceId: currentCase.id, itemId: item?.id ?? "" })} />
                          <button type="submit" className="primary-button" disabled={!selectedCatalogItem}><Plus size={16} />Add item</button>
                        </form>
                        <div className="invoice-add-alternatives">
                          <button type="button" className="secondary-button" onClick={() => setHeadingDraft({ id: crypto.randomUUID(), title: '' })}>Add section heading</button>
                          <button type="button" className="text-button" onClick={() => setNewCatalogItem({ ...EMPTY_CATALOG_ITEM })}>Create a new item</button>
                          <button type="button" className="secondary-button" onClick={() => setExtracting(true)}><ScanLine size={16} />Extract document</button>
                        </div>
                      </div>
                    )}
                    {headingDraft && !itemsLocked && <div className="modal-backdrop">
                      <form className="modal-card" role="dialog" aria-modal="true" aria-labelledby="section-heading-title" onSubmit={event => {
                        event.preventDefault();
                        if (headingDraft.title.trim()) saveSectionHeading(headingDraft);
                      }}>
                        <h2 id="section-heading-title">Invoice section heading</h2>
                        <label className="field"><span>Heading</span>
                          <input value={headingDraft.title} maxLength={120}
                            onChange={event => setHeadingDraft({ ...headingDraft, title: event.target.value })} />
                        </label>
                        <label className="field"><span>Place heading</span>
                          <select value={headingDraft.beforeItemId ?? ''} onChange={event => setHeadingDraft({
                            ...headingDraft, beforeItemId: event.target.value || undefined,
                          })}>
                            <option value="">After the last item</option>
                            {currentCase.items.map((item, index) => <option key={item.id} value={item.id}>
                              Before line {index + 1} - {'modelName' in item ? item.modelName : item.description}
                            </option>)}
                          </select>
                        </label>
                        <div className="form-actions">
                          {currentCase.sectionHeadings?.some(heading => heading.id === headingDraft.id) &&
                            <button type="button" className="text-button" onClick={() => saveSectionHeading(headingDraft, true)}>Remove heading</button>}
                          <button type="button" className="secondary-button" aria-label="Cancel" onClick={() => setHeadingDraft(null)}>Cancel</button>
                          <button type="submit" className="primary-button" disabled={!headingDraft.title.trim()}>Save heading</button>
                        </div>
                      </form>
                    </div>}
                    <ItemsManager
                      key={currentCase.id}
                      currentCase={currentCase}
                      catalog={catalog}
                      onSaveColour={saveVehicleColour}
                      onEditSectionHeading={setHeadingDraft}
                      onUpdateItems={updateItems}
                      onUpdateFreightTotal={updateFreightTotal}
                      onNavigateToCatalog={() => navigate("items")}
                      locked={itemsLocked}
                    />
                  </>
                )}
                {invoiceTab === "details" && (
                  <CaseDetailsEditor
                    key={currentCase.id}
                    currentCase={currentCase}
                    cases={cases}
                    consignees={consignees}
                    onSaveCase={(updated) => updateInvoice(updated)}
                  />
                )}
                {invoiceTab === "documents" && (
                  <DocumentStudio
                    key={currentCase.id}
                    currentCase={currentCase}
                    settings={settings}
                    company={company}
                    onExportCSV={() => exportCaseToCSV(currentCase)}
                    onSavePackingList={packingList => {
                      if (currentCase.stage === "CUSTOMS") {
                        updateInvoice(currentCase, "Packing List updated", latest => ({ ...latest, packingList }));
                        toast.success("Packing List saved.");
                      }
                    }}
                  />
                )}
              </div>
            ))}
          {view === "items" && (
            <ItemCatalogManager
              catalog={catalog}
              onUpdateCatalog={setCatalog}
            />
          )}
          {view === "consignees" && (
            <ConsigneesView consignees={consignees} onSave={setConsignees} />
          )}
          {view === "general" && (
            <GeneralSettings
              key={settingsTab}
              tab={settingsTab}
              onTabChange={tab => {
                if (!confirmNavigation()) return;
                go("general", null, "items", tab);
                requestAnimationFrame(() => document.getElementById(`settings-tab-${tab}`)?.focus({ preventScroll: true }));
              }}
              company={company}
              onSaveCompany={setCompany}
              settings={settings}
              onSave={setSettings}
              cases={cases}
              onBackup={backup}
              onRestore={(file) => void restore(file)}
            />
          )}
    </WorkspaceShell>
  );
}
