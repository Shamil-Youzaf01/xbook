import { useState } from "react";
import {
  ArrowLeft,
  LoaderCircle,
  ScanLine,
  PackagePlus,
  X,
} from "lucide-react";
import { Sidebar } from "./components/Sidebar";
import { Navbar } from "./components/Navbar";
import { CasesListView } from "./components/CasesListView";
import { ItemsManager } from "./components/ItemsManager";
import { ItemCatalogManager } from "./components/ItemCatalogManager";
import { CaseDetailsEditor } from "./components/CaseDetailsEditor";
import { DocumentStudio } from "./components/DocumentStudio";
import { CreateCaseModal } from "./components/CreateCaseModal";
import { DocumentExtractorModal } from "./components/DocumentExtractorModal";
import { ConsigneesView } from "./components/ConsigneesView";
import { CompanyInfoView } from "./components/CompanyInfoView";
import { GeneralSettings } from "./components/GeneralSettings";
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
import { useSavedState, readSaved, localDate } from "./utils/storage";
import { exportCaseToCSV } from "./utils/csvExporter";
import { splitEngineDetails } from "./utils/engineDetails";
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
  const [view, setView] = useState<AppView>("invoices");
  const [collapsed, setCollapsed] = useState(() => window.innerWidth < 768);
  const [invoiceId, setInvoiceId] = useState<string | null>(null);
  const [invoiceTab, setInvoiceTab] = useState<
    "items" | "details" | "documents"
  >("items");
  const [creating, setCreating] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [pickingItem, setPickingItem] = useState(false);
  const [itemSearch, setItemSearch] = useState("");
  const [newCatalogItem, setNewCatalogItem] = useState<CatalogItem | null>(
    null,
  );
  const [creatingStage, setCreatingStage] = useState(false);
  const [unlockedWorkflows, setUnlockedWorkflows] = useState<Set<string>>(
    () => new Set(),
  );
  const currentCase = cases.find((c) => c.id === invoiceId);
  const stageDocuments = currentCase
    ? cases.filter(
        (c) =>
          (c.workflowId || c.id) === (currentCase.workflowId || currentCase.id),
      )
    : [];
  const nextStage = currentCase?.stage === "PROFORMA" ? "CUSTOMS" : "FINAL";
  const nextDocument = stageDocuments.find((c) => c.stage === nextStage);
  const currentWorkflowId = currentCase
    ? currentCase.workflowId || currentCase.id
    : "";
  const itemsLocked =
    stageDocuments.some((c) => c.stage === "CUSTOMS" || c.stage === "FINAL") &&
    !unlockedWorkflows.has(currentWorkflowId);
  const storageError =
    casesError ||
    catalogError ||
    consigneeError ||
    companyError ||
    settingsError;

  function navigate(next: AppView) {
    setView(next);
    setExtracting(false);
    setPickingItem(false);
    setNewCatalogItem(null);
    setCreatingStage(false);
    if (window.innerWidth < 768) setCollapsed(true);
    if (next === "invoices") setInvoiceId(null);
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
    if (stageDocuments.some((c) => c.stage !== "PROFORMA")) {
      setCases((previous) =>
        previous.map((document) =>
          (document.workflowId || document.id) === currentWorkflowId
            ? {
                ...document,
                items: structuredClone(items),
                lastModified: new Date().toISOString(),
                auditLog: [
                  ...document.auditLog,
                  {
                    id: crypto.randomUUID(),
                    timestamp: new Date().toISOString(),
                    action: "Unlocked workflow items updated",
                    user: "App",
                    details: currentCase.proformaNo,
                  },
                ],
              }
            : document,
        ),
      );
    } else updateInvoice({ ...currentCase, items }, "Invoice items updated");
  }
  function unlockItems() {
    if (!currentCase) return;
    const verification = prompt(
      "Type unlock to edit items in this approved workflow. Changes will be copied to all linked stages.",
    );
    if (verification?.trim().toLowerCase() !== "unlock") return;
    setUnlockedWorkflows((previous) =>
      new Set(previous).add(currentWorkflowId),
    );
    toast.info(
      "Workflow items unlocked for this session. Changes will update every linked stage.",
    );
  }
  function openInvoice(id: string) {
    setInvoiceId(id);
    setInvoiceTab("items");
  }
  function addCatalogItem(item: CatalogItem) {
    if (!currentCase || itemsLocked) return;
    const base = {
      id: crypto.randomUUID(),
      units: 1,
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
            boxCount: item.defaultBoxCount || 1,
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
            colour: item.defaultColour || "",
            ...splitEngineDetails(item.cc, item.engineType),
            isVerified: false,
          };
    updateItems([...currentCase.items, line]);
    setPickingItem(false);
    setItemSearch("");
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
      setInvoiceId(null);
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
    <div className="app-shell">
      <Sidebar
        activeView={view}
        onNavigate={navigate}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        appName={settings.appName}
      />
      <div className="app-main">
        <Navbar
          activeView={view}
          onToggleSidebar={() => setCollapsed(!collapsed)}
        />
        <main className="app-viewport">
          {storageError && (
            <div role="alert" className="storage-error no-print">
              {storageError}
            </div>
          )}
          {view === "invoices" &&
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
                    onClick={() => setInvoiceId(null)}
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
                <div className="workflow-progress no-print">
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
                  {currentCase.stage !== "FINAL" && (
                    <button
                      className="primary-button"
                      onClick={() => {
                        if (nextDocument) {
                          openInvoice(nextDocument.id);
                          setInvoiceTab("documents");
                        } else setCreatingStage(true);
                      }}
                    >
                      {nextDocument ? "Open" : "Create"}{" "}
                      {nextStage === "CUSTOMS" ? "customs" : "final"} documents
                    </button>
                  )}
                </div>
                <div className="invoice-tabs no-print">
                  {(
                    [
                      { id: "items", label: "Line items" },
                      { id: "details", label: "Invoice details" },
                      { id: "documents", label: "Preview & print" },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      className={invoiceTab === tab.id ? "active" : ""}
                      onClick={() => setInvoiceTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {invoiceTab === "items" && (
                  <>
                    {!itemsLocked && (
                      <div className="invoice-item-actions no-print">
                        <p>
                          Select saved items, then enter this shipment’s chassis
                          and engine numbers.
                        </p>
                        <div className="flex gap-2 flex-wrap">
                          <button
                            className="secondary-button"
                            onClick={() => setExtracting(true)}
                          >
                            <ScanLine size={16} />
                            Extract document
                          </button>
                          <button
                            className="primary-button"
                            onClick={() => setPickingItem(true)}
                          >
                            <PackagePlus size={16} />
                            Add saved item
                          </button>
                        </div>
                      </div>
                    )}
                    <ItemsManager
                      key={currentCase.id}
                      currentCase={currentCase}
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
        </main>
      </div>
      {creating && (
        <CreateCaseModal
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
            openInvoice(snapshot.id);
            setInvoiceTab("documents");
            setCreatingStage(false);
            toast.success(
              `${snapshot.stage === "CUSTOMS" ? "Customs" : "Final"} document set created.`,
            );
          }}
        />
      )}
      {extracting && currentCase && !itemsLocked && (
        <DocumentExtractorModal
          isOpen
          onClose={() => setExtracting(false)}
          currentCase={currentCase}
          onAddExtractedVehicle={(vehicle) =>
            updateItems([...currentCase.items, vehicle])
          }
        />
      )}
      {pickingItem && currentCase && !itemsLocked && (
        <div className="modal-backdrop">
          <section
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pick-item-title"
          >
            <div className="section-heading">
              <h2 id="pick-item-title">Add a saved item</h2>
              <button
                className="icon-button"
                aria-label="Close"
                onClick={() => setPickingItem(false)}
              >
                <X size={20} />
              </button>
            </div>
            <input
              className="standalone-input"
              aria-label="Search saved items"
              placeholder="Search item name, make, or HSN…"
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
            />
            <div className="catalog-picker">
              {catalog
                .filter((item) =>
                  `${item.name} ${item.make} ${item.hsnCode}`
                    .toLowerCase()
                    .includes(itemSearch.toLowerCase()),
                )
                .map((item) => (
                  <button key={item.id} onClick={() => addCatalogItem(item)}>
                    <div>
                      <strong>{item.name}</strong>
                      <p>
                        {item.make} · HSN {item.hsnCode}
                      </p>
                    </div>
                    <span>
                      {currentCase.currencySymbol}
                      {item.defaultRate.toFixed(2)}
                      <PackagePlus size={18} />
                    </span>
                  </button>
                ))}
            </div>
            <button
              className="secondary-button catalog-create-button"
              onClick={() =>
                setNewCatalogItem({
                  ...EMPTY_CATALOG_ITEM,
                  name: itemSearch.trim(),
                })
              }
            >
              <PackagePlus size={16} />
              {catalog.length ? "Create a new item" : "Create your first item"}
            </button>
            <p className="muted">
              Can’t find a vehicle or spare? Create it here; it will be saved
              and added to this invoice.
            </p>
            <p className="muted">
              Catalog prices are added in the invoice’s currency. Review the
              rate after adding.
            </p>
          </section>
        </div>
      )}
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
    </div>
  );
}
