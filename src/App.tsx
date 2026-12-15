import { catalogColours, findCatalogItem, uniqueColours } from './utils/catalogItems';
import { LoadingState } from './components/ui/LoadingState';
import { WorkspaceShell } from './app/WorkspaceShell';
import { useWorkspaceRoute, type InvoiceTab } from './app/useWorkspaceRoute';
import { lazy, Suspense, useEffect, useState } from "react";
import {
  ArrowLeft,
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
const CompanyInfoView = lazy(() => import("./components/CompanyInfoView").then(module => ({ default: module.CompanyInfoView })));
const GeneralSettings = lazy(() => import("./components/GeneralSettings").then(module => ({ default: module.GeneralSettings })));
import { StageTransitionModal } from "./components/StageTransitionModal";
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
  const { view, invoiceId, tab: invoiceTab, go } = useWorkspaceRoute();
  const setInvoiceTab = (tab: InvoiceTab) => go('invoices', invoiceId, tab);
  const [creating, setCreating] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [itemSelection, setItemSelection] = useState({ invoiceId: "", itemId: "" });
  const selectedCatalogItem = itemSelection.invoiceId === invoiceId
    ? catalog.find(item => item.id === itemSelection.itemId)
    : undefined;
  const [newCatalogItem, setNewCatalogItem] = useState<CatalogItem | null>(
    null,
  );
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
    setNewCatalogItem(null);
    setCreatingStage(false);
    return true;
  }
  function updateInvoice(
    updated: ExportCase,
    action = "Invoice details saved",
  ) {
    setCases((prev) =>
      prev.map((c) =>
        c.id === updated.id
          ? {
              ...updated,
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
  function updateItems(items: ExportItem[]) {
    if (!currentCase || itemsLocked) return;
    updateInvoice({ ...currentCase, items }, "Invoice items updated");
  }
  function unlockItems() {
    if (!currentCase || !confirmNavigation()) return;
    const id = crypto.randomUUID();
    const correction: ExportCase = { ...structuredClone(currentCase), ...nextInvoiceNumbers(cases, settings.invoicePrefix), id, workflowId: id, sourceInvoiceId: currentCase.id,
      caseTitle: `Correction of ${currentCase.proformaNo}`, stage: 'PROFORMA', proformaDate: localDate(), commercialInvoiceDate: localDate(),
      lcDetails: { lcNo: '', lcDate: '' }, shippingDetails: { vesselName: '', containerNo: '', blNo: '' },
      items: currentCase.items.map(item => ({ ...item, id: crypto.randomUUID() })), auditLog: [], lastModified: new Date().toISOString() };
    setCases(previous => [correction, ...previous]); go('invoices', id);
    toast.info('Corrected draft created. Earlier document sets are unchanged.');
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
      grossWeight: item.defaultGrossWeight,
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
            manufacturingMonthYear: item.defaultMfgYear || "",
            registrationMonthYear: "",
            chassisNo: "",
            engineNo: "",
            colour: "",
            ...splitEngineDetails(item.cc, item.engineType),
            isVerified: false,
          };
    updateItems([...currentCase.items, line]);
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
              .commercialInvoiceNo
          }
          onClose={() => setCreating(false)}
          onManageConsignees={() => {
            setCreating(false);
            navigate("consignees");
          }}
          onCreate={(party) => {
            const invoice = createInvoice(cases, company, settings, party);
            setCases((prev) => [invoice, ...prev]);
            openInvoice(invoice.id);
            setCreating(false);
            toast.success("Proforma invoice created.");
          }}
        />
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
          onAddExtractedVehicles={(vehicles) => updateItems([...currentCase.items, ...vehicles])}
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
                  if (
                    confirm(
                      "Delete this Proforma and all linked Customs and Final documents? This cannot be undone.",
                    )
                  ) {
                    setCases(
                      cases.filter(
                        (c) => (c.workflowId || c.id) !== workflowId,
                      ),
                    );
                    toast.success("Proforma workflow deleted.");
                  }
                }}
                onClone={(id) => {
                  const original = cases.find((c) => c.id === id);
                  if (!original) return;
                  const clone: ExportCase = {
                    ...structuredClone(original),
                    ...nextInvoiceNumbers(cases, settings.invoicePrefix),
                    id: crypto.randomUUID(),
                    workflowId: undefined,
                    sourceInvoiceId: undefined,
                    lcDetails: { lcNo: "", lcDate: "" },
                    caseTitle: `Copy of ${original.caseTitle}`,
                    stage: "PROFORMA",
                    proformaDate: localDate(),
                    commercialInvoiceDate: localDate(),
                    shippingDetails: {
                      vesselName: "",
                      containerNo: "",
                      blNo: "",
                    },
                    items: original.items.map(item => ({ ...item, id: crypto.randomUUID(), ...(item.itemType !== 'spare' ? { chassisNo: '', engineNo: '', colour: '', tempRegNo: '', isVerified: false, sourceName: undefined, sourcePages: undefined } : {}) })),
                    auditLog: [],
                    lastModified: new Date().toISOString(),
                  };
                  setCases((prev) => [clone, ...prev]);
                  openInvoice(clone.id);
                  toast.success("Proforma duplicated as a new workflow.");
                }}
              />
            ) : (
              <div className="invoice-workflow">
                <div className="invoice-heading no-print">
                  <button
                    className="back-link"
                    onClick={() => navigate("invoices")}
                  >
                    <ArrowLeft size={16} />
                    All invoices
                  </button>
                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <h1>
                      {currentCase.stage === "PROFORMA"
                        ? currentCase.proformaNo
                        : currentCase.commercialInvoiceNo}
                    </h1>
                    <span
                      className={`status-badge ${currentCase.stage.toLowerCase()}`}
                    >
                      {currentCase.stage.toLowerCase()}
                    </span>
                  </div>
                  <p className="muted mt-1">
                    {currentCase.parties.consignee.name}
                  </p>
                </div>
                <div className="workflow-progress no-print">{itemsLocked && <button className="secondary-button" onClick={unlockItems}>Create corrected draft</button>}
                  <div>
                    {(["PROFORMA", "CUSTOMS", "FINAL"] as const).map(
                      (stage, index) => {
                        const document = stageDocuments.find(
                          (c) => c.stage === stage,
                        );
                        return (
                          <button
                            key={stage}
                            disabled={!document}
                            className={
                              currentCase.stage === stage ? "active" : ""
                            }
                            onClick={() => document && openInvoice(document.id)}
                          >
                            <span>{index + 1}</span>
                            {stage === "PROFORMA"
                              ? "Proforma & undertakings"
                              : stage === "CUSTOMS"
                                ? "Customs documents"
                                : "Final shipping documents"}
                          </button>
                        );
                      },
                    )}
                  </div>
                  {currentCase.stage !== "FINAL" && !nextDocument && (
                    <button className="primary-button" onClick={() => setCreatingStage(true)}>
                      Create {nextStage === "CUSTOMS" ? "customs" : "final"} documents
                    </button>
                  )}
                </div>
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
                          <label className="field">
                            <span>Saved item</span>
                            <select value={selectedCatalogItem?.id ?? ""} onChange={event => setItemSelection({
                              invoiceId: currentCase.id,
                              itemId: event.target.value,
                            })}>
                              <option value="">{catalog.length ? "Choose a vehicle or spare part" : "No saved items yet"}</option>
                              {(["Vehicles", "Spare parts"] as const).map(group => {
                                const items = catalog.filter(item => (item.itemType === "spare") === (group === "Spare parts"))
                                  .sort((a, b) => a.name.localeCompare(b.name));
                                return items.length > 0 && <optgroup key={group} label={group}>
                                  {items.map(item => <option key={item.id} value={item.id}>{item.name}{item.make ? ` ? ${item.make}` : ""}</option>)}
                                </optgroup>;
                              })}
                            </select>
                          </label>
                          <button type="submit" className="primary-button" disabled={!selectedCatalogItem}><Plus size={16} />Add item</button>
                        </form>
                        <div className="invoice-add-alternatives">
                          <button type="button" className="text-button" onClick={() => setNewCatalogItem({ ...EMPTY_CATALOG_ITEM })}>Create a new item</button>
                          <button type="button" className="secondary-button" onClick={() => setExtracting(true)}><ScanLine size={16} />Extract document</button>
                        </div>
                      </div>
                    )}
                    <ItemsManager
                      key={currentCase.id}
                      currentCase={currentCase}
                      catalog={catalog}
                      onSaveColour={saveVehicleColour}
                      onUpdateItems={updateItems}
                      onNavigateToCatalog={() => navigate("items")}
                      locked={itemsLocked}
                      onUnlock={unlockItems}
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
          {view === "company" && (
            <CompanyInfoView company={company} onSave={setCompany} />
          )}
          {view === "general" && (
            <GeneralSettings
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
