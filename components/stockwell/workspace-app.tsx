"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRight, Plus, Search, X } from "lucide-react";
import { BusinessSetup } from "@/components/stockwell/business-setup";
import { EmployeeSetup } from "@/components/stockwell/employee-setup";
import { RecordFilters } from "@/components/stockwell/record-filters";
import { TradeActions } from "@/components/stockwell/trade-actions";
import { AccountHeadsView } from "@/components/stockwell/views/account-heads-view";
import { ContactsView } from "@/components/stockwell/views/contacts-view";
import { DailyClosingView } from "@/components/stockwell/views/daily-closing-view";
import { DashboardView } from "@/components/stockwell/views/dashboard-view";
import { ExpensesView } from "@/components/stockwell/views/expenses-view";
import { InventoryView } from "@/components/stockwell/views/inventory-view";
import { NotificationsView } from "@/components/stockwell/views/notifications-view";
import { PaymentsView } from "@/components/stockwell/views/payments-view";
import { ProductionView } from "@/components/stockwell/views/production-view";
import { ReportsView } from "@/components/stockwell/views/reports-view";
import { ReturnsView } from "@/components/stockwell/views/returns-view";
import { SalesView } from "@/components/stockwell/views/sales-view";
import { TradeHistoryView } from "@/components/stockwell/views/trade-history-view";
import { VouchersView } from "@/components/stockwell/views/vouchers-view";
import { WalkInReview } from "@/components/stockwell/views/walk-in-review";
import { WorkspaceHeader } from "@/components/stockwell/workspace-header";
import { WorkspaceModals } from "@/components/stockwell/workspace-modals";
import { WorkspaceSettings } from "@/components/stockwell/workspace-settings";
import {
  NoModulesAssignedView,
  WaitingForBusinessSetupView,
  WorkspaceLoadingView,
  WorkspaceLockedView,
  WorkspaceSignedOutView,
} from "@/components/stockwell/workspace-status-views";
import { useWorkspaceAttachmentSync } from "@/hooks/use-workspace-attachment-sync";
import { isPlatformAdminEmail } from "@/lib/config/admin";
import { ROUTES } from "@/lib/config/routes";
import { getFirstRecordTarget } from "@/lib/stockwell/audit-target";
import { bankStatement } from "@/lib/stockwell/bank-vouchers";
import type { InvoicePaper } from "@/lib/stockwell/invoice-pdf";
import {
  balance,
  emptyStore,
  financialRows,
  findProductByCode,
  isPosted,
  money,
  normalizeStore,
  paid,
  periodMatch,
  round,
  today,
  total,
  type Contact,
  type Expense,
  type Line,
  type Product,
  type Store,
  type Trade,
} from "@/lib/stockwell/model";
import { getPaymentStatus, matchesQuery } from "@/lib/stockwell/record-selectors";
import { useWorkspace } from "@/lib/stockwell/use-workspace";
import { accessibleModule, canAccessModule, type Audit } from "@/lib/stockwell/workspace";
import { descriptions, type Module } from "./navigation";
import { ProductSearch } from "./product-search";
import { TradeItemValues } from "./trade-item-values";
import { Badge } from "./ui";
import {
  clearActiveFormRecovery,
  clearUiRecoveryPrefix,
  UiStateRecoveryProvider,
  useActiveFormRecovery,
  useRecoverableState,
} from "./ui-state-recovery";

const MODULE_ACTION_LABELS: Partial<Record<Module, { label: string; modal: string }>> = {
  Inventory: { label: "Add product", modal: "Product" },
  Purchases: { label: "Record purchase", modal: "Purchase" },
  Billing: { label: "New bill", modal: "Bill" },
  Expenses: { label: "Record expense", modal: "Expense" },
  Payments: { label: "Record payment", modal: "Payment" },
  Suppliers: { label: "Add supplier", modal: "Contact" },
  Customers: { label: "Add customer", modal: "Contact" },
  "Accounts Heads": { label: "Add account head", modal: "Head" },
  "Returns & Damage": { label: "Record return / damage", modal: "Return" },
};

const BASIC_TRADE_HEADERS = [
  "Invoice",
  "Prepared by",
  "Customer",
  "Quantity",
  "UOM",
  "Net total",
  "Status",
  "Paid",
  "Balance",
  "",
];

export function WorkspaceApp() {
  const workspace = useWorkspace();
  const recoveryScope = workspace.cache
    ? `${workspace.cache.workspace.id}:${workspace.cache.workspace.member.id}`
    : "stockhale:pending";
  const [s, setS] = useState<Store>(emptyStore);
  const [ready, setReady] = useState(false);
  const [storageError] = useState("");
  const [requestedModule, setModule] = useState<Module>("Dashboard");
  const [routeReady, setRouteReady] = useState(false);
  const [trialExpired, setTrialExpired] = useState(false);
  const [query, setQuery] = useRecoverableState("app.query", "", recoveryScope);
  const [from, setFrom] = useRecoverableState("app.from", "", recoveryScope);
  const [to, setTo] = useRecoverableState("app.to", "", recoveryScope);
  const [status, setStatus] = useRecoverableState("app.status", "All", recoveryScope);
  const [paymentMethod, setPaymentMethod] = useRecoverableState("app.payment-method", "All", recoveryScope);
  const profileMenu = useRef<HTMLDetailsElement>(null);
  const notificationReturn = useRef<Module>("Dashboard");
  const [category, setCategory] = useRecoverableState("app.category", "All", recoveryScope);
  const [modal, setModal] = useRecoverableState("app.modal", "", recoveryScope);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const [editProduct, setEditProduct] = useRecoverableState<Product | null>("app.edit-product", null, recoveryScope);
  const [detailProduct, setDetailProduct] = useRecoverableState<Product | null>("app.detail-product", null, recoveryScope);
  const [editContact, setEditContact] = useRecoverableState<Contact | null>("app.edit-contact", null, recoveryScope);
  const [editExpense, setEditExpense] = useRecoverableState<Expense | null>("app.edit-expense", null, recoveryScope);
  const [detailContact, setDetailContact] = useRecoverableState<Contact | null>("app.detail-contact", null, recoveryScope);
  const [contactDetailTab, setContactDetailTab] = useState<"history" | "ledger">("history");
  const [invoice, setInvoice] = useRecoverableState<Trade | null>("app.invoice-detail", null, recoveryScope);
  const [paper, setPaper] = useState<InvoicePaper>("A4");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [dashboardPeriod, setDashboardPeriod] = useRecoverableState("app.dashboard-period", "This month", recoveryScope);
  const [quickProduct, setQuickProduct] = useRecoverableState("app.quick-product", "", recoveryScope);
  const [report, setReport] = useRecoverableState("app.report", "Billing report", recoveryScope);
  const [reportContact, setReportContact] = useRecoverableState("app.report-contact", "", recoveryScope);
  const [reportProduct, setReportProduct] = useRecoverableState("app.report-product", "", recoveryScope);
  const storeRef = useRef(s);
  storeRef.current = s;
  const [lines, setLines] = useRecoverableState<Line[]>("app.trade-lines", [], recoveryScope);
  const [scan, setScan] = useState("");
  const [discount, setDiscount] = useRecoverableState("app.trade-discount", 0, recoveryScope);
  const [tax, setTax] = useRecoverableState("app.trade-tax", 0, recoveryScope);
  const [paymentKind, setPaymentKind] = useRecoverableState("app.payment-kind", "Customer", recoveryScope);
  const [selectedContact, setSelectedContact] = useRecoverableState("app.payment-contact", "", recoveryScope);
  const [returnKind, setReturnKind] = useRecoverableState("app.return-kind", "Sales return", recoveryScope);
  const [selectedTrade, setSelectedTrade] = useRecoverableState("app.selected-trade", "", recoveryScope);
  const scanInput = useRef<HTMLInputElement>(null);

  const { attachmentSyncError, returnBackfillError } = useWorkspaceAttachmentSync(
    workspace,
    setS,
  );

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    const savedModule = (Object.keys(descriptions) as Module[]).find(
      (name) => name.toLowerCase().replaceAll(" ", "-") === hash,
    );
    if (savedModule) setModule(savedModule);
    setRouteReady(true);
  }, []);

  useEffect(() => {
    if (!routeReady) return;
    const nextHash =
      requestedModule === "Dashboard"
        ? ""
        : `#${requestedModule.toLowerCase().replaceAll(" ", "-")}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", `${window.location.pathname}${nextHash}`);
    }
  }, [requestedModule, routeReady]);

  useEffect(() => {
    if (workspace.cache) {
      setS(normalizeStore(workspace.cache.workspace.store));
      setReady(true);
      const refreshTrial = () => {
        const trial = workspace.cache?.workspace.trial;
        const paidExpired =
          Boolean(trial?.planExpiresAt) &&
          Date.now() >= Date.parse(trial?.planExpiresAt || "");
        const trialExpiredNow =
          Boolean(trial?.endsAt) &&
          !trial?.planActive &&
          Date.now() >= Date.parse(trial?.endsAt || "");
        setTrialExpired(paidExpired || trialExpiredNow);
      };
      refreshTrial();
      const timer = window.setInterval(refreshTrial, 15000);
      return () => window.clearInterval(timer);
    } else if (workspace.ready) {
      setReady(true);
    }
  }, [workspace.cache, workspace.ready]);

  useEffect(() => {
    if (!invoice) return;
    const latest = [...s.invoices, ...s.purchases].find((t) => t.id === invoice.id);
    if (latest && JSON.stringify(latest) !== JSON.stringify(invoice)) {
      setInvoice(latest);
    }
  }, [s, invoice?.id]);

  const activeCache = workspace.cache;
  const account = activeCache?.workspace;
  useActiveFormRecovery(recoveryScope, ready && routeReady && Boolean(account));

  useEffect(() => {
    if (workspace.syncError.includes("plan has expired")) {
      setError(
        "Your plan has expired. Contact the StockHale team for further assistance.",
      );
    }
  }, [workspace.syncError]);

  const canAccess = (name: string) =>
    Boolean(account) &&
    (name !== "Production" || account?.businessType === "manufacturer") &&
    Boolean(account && canAccessModule(account.member, name));

  const currentModule = (
    account
      ? canAccess(requestedModule)
        ? requestedModule
        : accessibleModule(account.member, "Dashboard")
      : "Dashboard"
  ) as Module;

  const [modalModule, setModalModule] = useRecoverableState<Module | null>(
    "app.modal-module",
    null,
    recoveryScope,
  );

  useEffect(() => {
    if (account && !canAccess(requestedModule)) {
      if (currentModule) setModule(currentModule);
      setProductSearch("");
    }
    if (modalModule && !canAccess(modalModule)) closeModal();
    if (
      invoice &&
      !canAccess(invoice.number.startsWith("PUR") ? "Purchases" : "Billing") &&
      (invoice.number.startsWith("PUR") || !canAccess("Sales"))
    ) {
      setInvoice(null);
    }
  }, [account, requestedModule, modalModule]);

  useEffect(() => {
    if (
      account?.member.role === "member" &&
      requestedModule === "Dashboard" &&
      canAccessModule(account.member, "Billing")
    ) {
      setModule("Billing");
    }
  }, [account?.member.id, account?.member.role, requestedModule]);

  useEffect(() => {
    const timer = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    setPdfError("");
  }, [invoice?.id, paper]);

  function commit(next: Store, message: string) {
    if (storageError) throw new Error(storageError);
    void workspace.commit(next, currentModule, message);
    setS(next);
    setNotice(message);
    setError("");
    clearUiRecoveryPrefix(recoveryScope, "form.");
    clearActiveFormRecovery(recoveryScope);
    setModal("");
  }

  function closeModal() {
    clearUiRecoveryPrefix(recoveryScope, "form.");
    clearActiveFormRecovery(recoveryScope);
    setModal("");
  }

  function commitInline(
    next: Store,
    message: string,
    targetModule: Module = currentModule,
  ) {
    if (storageError) throw new Error(storageError);
    void workspace.commit(next, targetModule, message);
    setS(next);
    setNotice(message);
    setError("");
  }

  function go(m: Module) {
    if (!canAccess(m)) {
      setNotice("You do not have authority for this module.");
      return;
    }
    if (profileMenu.current) profileMenu.current.open = false;
    clearActiveFormRecovery(recoveryScope);
    setProductSearch("");
    setPaymentMethod("All");
    setModule(m);
    setQuery("");
    setFrom("");
    setTo("");
    setStatus("All");
    setCategory("All");
    setDetailContact(null);
    setReportContact("");
  }

  function openPartyEntries(kind: "Customer" | "Supplier", contactId: string) {
    const target: Module = kind === "Supplier" ? "Suppliers" : "Customers";
    if (!canAccess(target)) {
      setNotice(`${target} access is required to open this account.`);
      return;
    }
    const contact = (kind === "Supplier" ? s.suppliers : s.customers).find(
      (item) => item.id === contactId,
    );
    if (!contact) {
      setNotice("This account is no longer available in the workspace.");
      return;
    }
    go(target);
    setContactDetailTab("ledger");
    setDetailContact(contact);
  }

  function inspectProduct(productId: string) {
    const product = s.products.find((item) => item.id === productId);
    if (!product || !canAccess("Inventory")) return;
    setDetailProduct(product);
    setModule("Inventory");
    setModal("Product details");
  }

  function openAuditRecord(event: Audit) {
    if (!account) return;
    const target = getFirstRecordTarget(event.records, event.module);
    if (!target) {
      setModule(event.module as Module);
      setNotice("This activity entry does not contain a directly openable record.");
      return;
    }
    const { store } = account;
    if (target.collection === "invoices" || target.collection === "purchases") {
      const trade = (
        target.collection === "invoices" ? store.invoices : store.purchases
      ).find((item) => item.id === target.id);
      if (trade && canAccess(target.collection === "invoices" ? "Sales" : "Purchases")) {
        setModule(target.collection === "invoices" ? "Sales" : "Purchases");
        setInvoice(trade);
        setPaper("A4");
        return;
      }
    }
    if (target.collection === "products") {
      const product = store.products.find((item) => item.id === target.id);
      if (product && canAccess("Inventory")) {
        setModule("Inventory");
        setDetailProduct(product);
        setModal("Product details");
        return;
      }
    }
    if (target.collection === "customers" || target.collection === "suppliers") {
      const contactModule: Module =
        target.collection === "customers" ? "Customers" : "Suppliers";
      const contact = (
        target.collection === "customers" ? store.customers : store.suppliers
      ).find((item) => item.id === target.id);
      if (contact && canAccess(contactModule)) {
        setModule(contactModule);
        setDetailContact(contact);
        return;
      }
    }
    if (target.collection === "movements" && canAccess("Inventory")) {
      setModule("Inventory");
      setQuery(target.id);
      setFrom("");
      setTo("");
      setStatus("All");
      setPaymentMethod("All");
      setError("");
      setModalModule("Inventory");
      setModal("Movements");
      return;
    }
    const targetModule = target.module as Module;
    setModule(targetModule);
    setQuery(target.id);
    setFrom("");
    setTo("");
    setStatus("All");
    setPaymentMethod("All");
    setNotice(`Opened ${target.label} ${target.id}.`);
  }

  function open(name: string) {
    const target: Module =
      name === "Bill" ? "Billing" : name === "Purchase" ? "Purchases" : currentModule;
    if (!canAccess(target)) {
      setNotice("You do not have authority for this module.");
      return;
    }
    if (target !== currentModule) setModule(target);
    clearUiRecoveryPrefix(recoveryScope, "form.");
    setError("");
    setModalModule(target);
    setModal(name);
    setSelectedContact("");
    setSelectedTrade("");
    setPaymentKind("Customer");
    setReturnKind("Sales return");
    if (name === "Purchase" || name === "Bill") {
      setLines([]);
      setDiscount(0);
      setTax(0);
      setScan("");
    }
  }

  async function submit(
    e: FormEvent<HTMLFormElement>,
    fn: (data: FormData) => void | Promise<void>,
  ) {
    e.preventDefault();
    if (saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    const form = e.currentTarget;
    setError("");
    try {
      await fn(new FormData(form));
    } catch (reason) {
      if (form.isConnected) {
        setError(
          reason instanceof Error ? reason.message : "Could not save this record.",
        );
      }
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  const text = (f: FormData, key: string) => String(f.get(key) || "").trim();
  const num = (f: FormData, key: string) => Number(f.get(key) || 0);
  const matches = (...values: unknown[]) => matchesQuery(query, ...values);
  const inRange = (date: string) => periodMatch(date, from, to);
  const pName = (id: string) =>
    s.products.find((p) => p.id === id)?.name || "Unknown item";
  const cName = (id: string, supplier = false) =>
    (supplier ? s.suppliers : s.customers).find((c) => c.id === id)?.name ||
    "Walk-in customer";
  const paymentStatus = (trade: Trade) => getPaymentStatus(s, trade);
  const accounting = financialRows(s);
  const cash = accounting.reduce((n, r) => n + r.cash, 0);
  const bank = round(
    (s.financialAccounts || []).reduce(
      (n, a) => n + bankStatement(s, a).closing,
      0,
    ) +
      accounting
        .filter((r) => !r.financialAccountId)
        .reduce((n, r) => n + r.bank, 0),
  );

  function addLine(id: string) {
    const p = s.products.find((item) => item.id === id);
    if (!p) return;
    setLines((old) => {
      const existing = old.find((l) => l.productId === id);
      return existing
        ? old.map((l) =>
            l.productId === id ? { ...l, qty: round(l.qty + 1) } : l,
          )
        : [
            ...old,
            {
              productId: id,
              unit: p.unit || "piece",
              qty: 1,
              price: modal === "Purchase" ? p.cost : p.price,
              cost: p.cost,
            },
          ];
    });
    setError("");
  }

  function scanProduct(code = scan) {
    try {
      const productId = findProductByCode(s.products, code).id;
      addLine(productId);
      setScan("");
      return productId;
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not scan product.",
      );
      scanInput.current?.focus();
      scanInput.current?.select();
      return false;
    }
  }

  const billTotal = total({ lines, discount, tax });
  const moduleAction = MODULE_ACTION_LABELS[currentModule];
  const action = moduleAction?.label || "";
  const actionModal = moduleAction?.modal || "Return";

  const start = new Date(`${today()}T12:00:00Z`);
  if (dashboardPeriod === "This month") start.setUTCDate(1);
  if (dashboardPeriod === "This week") {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  }
  const dashboardFrom =
    dashboardPeriod === "All time" ? "" : start.toISOString().slice(0, 10);

  async function saveInvoicePdf() {
    if (!invoice || pdfBusy) return;
    if (!isPosted(invoice)) {
      setPdfError("Post the bill before issuing an invoice PDF.");
      return;
    }
    setPdfBusy(true);
    setPdfError("");
    try {
      const { downloadInvoicePdf } = await import("@/lib/stockwell/invoice-pdf");
      const result = await downloadInvoicePdf(s, invoice, paper);
      setNotice(
        `PDF downloaded · ${(result.bytes / 1024).toFixed(1)} KB · ${result.pages} page${result.pages === 1 ? "" : "s"}`,
      );
    } catch (reason) {
      setPdfError(
        reason instanceof Error
          ? reason.message
          : "The invoice could not be downloaded. Please try again.",
      );
    } finally {
      setPdfBusy(false);
    }
  }

  if (!ready) return <WorkspaceLoadingView />;
  if (account && account.member.role !== "owner" && !currentModule) {
    return <NoModulesAssignedView onSignOut={() => void workspace.signout()} />;
  }
  if (!account || !activeCache) return <WorkspaceSignedOutView />;
  if (!account.businessType) {
    if (account.member.role === "owner") {
      return <BusinessSetup workspace={workspace} />;
    }
    return <WaitingForBusinessSetupView />;
  }
  const isPlatformAdmin = isPlatformAdminEmail(account.member.email);
  if (account.locked || trialExpired) {
    return (
      <WorkspaceLockedView
        isPlatformAdmin={isPlatformAdmin}
        onSignOut={() => void workspace.signout()}
      />
    );
  }
  if (workspace.syncError.includes("plan has expired")) {
    return (
      <WorkspaceLockedView
        isPlatformAdmin={false}
        alertRole
        onSignOut={() => void workspace.signout()}
      />
    );
  }

  const tradeRows = (list: Trade[], supplier = false) =>
    list.map((t) => [
      <button
        key={`${t.id}-num`}
        className="link"
        onClick={() => {
          setInvoice(t);
          setPaper("A4");
        }}
      >
        {t.number}
        <small>{t.date}</small>
      </button>,
      t.createdByName ||
        account.members.find((member) => member.id === t.createdBy)?.name ||
        "Not recorded",
      t.contactId
        ? cName(t.contactId, supplier)
        : [t.walkInName, t.walkInCompany].filter(Boolean).join(" · ") ||
          "Walk-in customer",
      ...(["Quantity", "UOM", "Rate", "Line total"] as const).map(label => <TradeItemValues label={label} values={t.lines.map(line => ({
        productId: line.productId,
        product: s.products.find(product => product.id === line.productId)?.name || "Unknown product",
        value: label === "Quantity" ? line.qty : label === "UOM" ? line.unit || s.products.find(product => product.id === line.productId)?.unit || "piece" : label === "Rate" ? money(line.price) : money(line.qty * line.price - (line.discount || 0)),
      }))} onProduct={canAccess("Inventory") ? inspectProduct : undefined} />),
      money(total(t)),
      <Badge
        key={`${t.id}-status`}
        tone={
          t.status === "draft"
            ? "amber"
            : t.status === "void"
              ? ""
              : balance(s, t) === 0
                ? "green"
                : "amber"
        }
      >
        {paymentStatus(t)}
      </Badge>,
      money(paid(s, t)),
      money(balance(s, t)),
      <div key={`${t.id}-actions`} className="journal-register-actions">
        <TradeActions
          s={s}
          trade={t}
          kind={supplier ? "Purchase" : "Sale"}
          actor={account.member}
          commit={(next, message) => {
            void workspace.commit(next, supplier ? "Purchases" : "Billing", message);
            setS(next);
            setNotice(message);
          }}
        />
        <button
          className="icon-button"
          aria-label={`View ${t.number}`}
          onClick={() => {
            setInvoice(t);
            setPaper("A4");
          }}
        >
          <ChevronRight size={18} />
        </button>
      </div>,
    ]);

  return (
    <UiStateRecoveryProvider scope={recoveryScope}>
      <>
        <div className="app-shell">
          <WorkspaceHeader
            go={go}
            canAccess={canAccess}
            module={currentModule}
            profileMenu={profileMenu}
            account={account}
            workspace={workspace}
            notificationReturn={notificationReturn}
            setProductSearch={setProductSearch}
            setModule={setModule}
            setNotice={setNotice}
            setStore={setS}
            isPlatformAdmin={isPlatformAdmin}
            openAdmin={() => window.location.assign(ROUTES.workspaceAdmin)}
          />
          <div
            className={`workspace ${currentModule === "Dashboard" ? "dashboard-workspace" : ""}`}
          >
            <main>
              {currentModule === "Settings" && account.member.role === "owner" ? (
                <WorkspaceSettings
                  workspace={account}
                  action={workspace.action}
                  cache={activeCache}
                  store={s}
                  commitStore={(next) => {
                    void workspace.commit(
                      next,
                      "Accounts Heads",
                      "Payment accounts updated.",
                    );
                    setS(next);
                  }}
                />
              ) : currentModule === "Notifications" &&
                account.member.role === "owner" ? (
                <NotificationsView
                  workspace={workspace}
                  account={account}
                  setNotice={setNotice}
                  setModule={setModule}
                  notificationReturn={notificationReturn}
                  openRecord={openAuditRecord}
                />
              ) : (
                <>
                  <ProductSearch
                    store={s}
                    query={productSearch}
                    onChange={setProductSearch}
                    canSearch={canAccess("Inventory")}
                    canSearchCustomers={canAccess("Customers")}
                    canSearchSuppliers={canAccess("Suppliers")}
                  />
                  <div hidden={Boolean(productSearch.trim())}>
                    <div
                      className={`page-heading ${currentModule === "Dashboard" ? "dashboard-heading" : ""}`}
                    >
                      <div>
                        <span className="eyebrow">
                          {currentModule === "Dashboard"
                            ? "YOUR BUSINESS, AT A GLANCE"
                            : account.businessType === "manufacturer"
                              ? "MANUFACTURING & SALES"
                              : "RETAIL OPERATIONS"}{" "}
                        </span>
                        <h1>
                          {currentModule === "Dashboard"
                            ? "Everything in good order."
                            : currentModule}
                        </h1>
                        <p>{descriptions[currentModule]}</p>
                      </div>
                      <div className="heading-actions">
                        {currentModule === "Dashboard" && canAccess("Billing") && (
                          <button
                            className="primary"
                            onClick={() => {
                              go("Billing");
                              open("Bill");
                            }}
                          >
                            <Plus size={17} /> New bill
                          </button>
                        )}
                        {action &&
                          (currentModule !== "Accounts Heads" ||
                            account.member.role === "owner") && (
                            <button
                              className="primary"
                              disabled={Boolean(storageError)}
                              onClick={() => {
                                setEditProduct(null);
                                setEditContact(null);
                                open(actionModal);
                              }}
                            >
                              <Plus size={17} />
                              {action}
                            </button>
                          )}
                      </div>
                    </div>
                    {storageError && (
                      <div className="error-banner" role="alert">
                        {storageError}
                      </div>
                    )}
                    {(currentModule === "Returns & Damage" ||
                      currentModule === "Payments") &&
                      returnBackfillError && (
                        <div className="error-banner" role="alert">
                          Return references could not be updated:{" "}
                          {returnBackfillError}
                        </div>
                      )}
                    {attachmentSyncError &&
                      (attachmentSyncError.module
                        ? currentModule === attachmentSyncError.module
                        : currentModule === "Expenses" ||
                          currentModule === "Purchases") && (
                        <div className="error-banner" role="alert">
                          {attachmentSyncError.message}
                        </div>
                      )}
                    {notice && (
                      <div className="toast" role="status">
                        {notice}
                        <button
                          className="icon-button"
                          aria-label="Dismiss notification"
                          onClick={() => setNotice("")}
                        >
                          <X size={18} />
                        </button>
                      </div>
                    )}
                    {currentModule === "Dashboard" ? (
                      <DashboardView
                        canAccess={canAccess}
                        dashboardPeriod={dashboardPeriod}
                        setDashboardPeriod={setDashboardPeriod}
                        s={s}
                        dashboardFrom={dashboardFrom}
                        go={go}
                        quickProduct={quickProduct}
                        setQuickProduct={setQuickProduct}
                        storageError={storageError}
                        open={open}
                        setLines={setLines}
                        setInvoice={setInvoice}
                        cName={cName}
                        openPartyEntries={openPartyEntries}
                        paymentStatus={paymentStatus}
                        cash={cash}
                        bank={bank}
                        pName={pName}
                        manufacturer={account.businessType === "manufacturer"}
                      />
                    ) : (
                      <>
                        {currentModule !== "Closing" &&
                          currentModule !== "Employees" &&
                          !(["Customers", "Suppliers"] as Module[]).includes(
                            currentModule,
                          ) && (
                            <RecordFilters
                              query={query}
                              setQuery={setQuery}
                              module={currentModule}
                              status={status}
                              setStatus={setStatus}
                              paymentMethod={paymentMethod}
                              setPaymentMethod={setPaymentMethod}
                              category={category}
                              setCategory={setCategory}
                              s={s}
                              from={from}
                              to={to}
                              setFrom={setFrom}
                              setTo={setTo}
                            />
                          )}
                        {(currentModule === "Customers" ||
                          currentModule === "Suppliers") && (
                          <div className="contact-directory-toolbar">
                            <label className="search">
                              <Search size={17} aria-hidden="true" />
                              <input
                                value={query}
                                onChange={(event) => setQuery(event.target.value)}
                                placeholder={`Search ${currentModule.toLowerCase()} by name, phone, email…`}
                                aria-label={`Search ${currentModule.toLowerCase()}`}
                              />
                            </label>
                            <span className="directory-count">
                              {currentModule === "Customers"
                                ? s.customers.length
                                : s.suppliers.length}{" "}
                              accounts
                            </span>
                            <button
                              className="primary directory-add"
                              disabled={Boolean(storageError)}
                              onClick={() => {
                                setEditContact(null);
                                open("Contact");
                              }}
                            >
                              <Plus size={16} /> Add{" "}
                              {currentModule === "Customers"
                                ? "customer"
                                : "supplier"}
                            </button>
                          </div>
                        )}
                        {currentModule === "Inventory" && (
                          <InventoryView
                            s={s}
                            manufacturer={account.businessType === "manufacturer"}
                            open={open}
                            query={query}
                            category={category}
                            status={status}
                            setEditProduct={setEditProduct}
                            selectProduct={(product) => {
                              setDetailProduct(product);
                              open("Product details");
                            }}
                            commit={async (next, message) => {
                              await workspace.commit(next, "Inventory", message);
                              setS(next);
                              setNotice(message);
                              setError("");
                            }}
                          />
                        )}
                        {currentModule === "Billing" &&
                          account.member.role !== "owner" && (
                            <p className="field-help billing-record-policy">
                              New sales appear in this billing register and the
                              Sales report. Staff can create sales dated today;
                              posted bills can only be corrected by the owner,
                              with changes recorded in the activity log.
                            </p>
                          )}
                        {currentModule === "Billing" && (
                          <WalkInReview
                            s={s}
                            actor={account.member}
                            commit={commit}
                          />
                        )}
                        {(currentModule === "Purchases" ||
                          currentModule === "Billing") && (
                          <TradeHistoryView
                            module={currentModule}
                            query={query}
                            from={from}
                            to={to}
                            status={status}
                            paymentMethod={paymentMethod}
                            basicHeaders={BASIC_TRADE_HEADERS}
                            products={s.products}
                            tradeRows={tradeRows}
                            openProduct={canAccess("Inventory") ? inspectProduct : undefined}
                          />
                        )}
                        {currentModule === "Sales" && (
                          <SalesView
                            from={from}
                            to={to}
                            setFrom={setFrom}
                            setTo={setTo}
                            s={s}
                            query={query}
                            status={status}
                            paymentMethod={paymentMethod}
                            pName={pName}
                            setInvoice={setInvoice}
                            setPaper={setPaper}
                            openPartyEntries={
                              canAccess("Customers")
                                ? (contactId) =>
                                    openPartyEntries("Customer", contactId)
                                : undefined
                            }
                            preparedBy={(id, name) =>
                              name ||
                              account.members.find((member) => member.id === id)
                                ?.name ||
                              "Not recorded"
                            }
                          />
                        )}
                        {currentModule === "Accounts Heads" && (
                          <AccountHeadsView
                            actor={account.member}
                            commit={commit}
                            s={s}
                            matches={matches}
                            query={query}
                            from={from}
                            to={to}
                            accounting={accounting}
                            inRange={inRange}
                          />
                        )}
                        {currentModule === "Expenses" && (
                          <ExpensesView
                            s={s}
                            category={category}
                            inRange={inRange}
                            matches={matches}
                            open={open}
                            owner={account.member.role === "owner"}
                            memberName={(id, name) =>
                              name ||
                              account.members.find((member) => member.id === id)
                                ?.name ||
                              "Not recorded"
                            }
                            workspaceId={account.id}
                            actorId={account.member.id}
                            commit={async (next, message) => {
                              const result = await workspace.commit(
                                next,
                                "Expenses",
                                message,
                              );
                              setS(next);
                              setNotice(message);
                              return result;
                            }}
                            onEdit={(expense) => {
                              setEditExpense(expense);
                              open("Edit expense");
                            }}
                          />
                        )}
                        {currentModule === "Payments" && (
                          <PaymentsView
                            actor={account.member}
                            cash={cash}
                            bank={bank}
                            s={s}
                            cName={cName}
                            canAccessParty={(kind) =>
                              canAccess(
                                kind === "Supplier" ? "Suppliers" : "Customers",
                              )
                            }
                            openPartyEntries={openPartyEntries}
                            inRange={inRange}
                            matches={matches}
                            commit={commit}
                            query={query}
                            from={from}
                            to={to}
                          />
                        )}
                        {(currentModule === "Customers" ||
                          currentModule === "Suppliers") && (
                          <ContactsView
                            module={currentModule}
                            s={s}
                            query={query}
                            setDetailContact={setDetailContact}
                            setEditContact={setEditContact}
                            open={open}
                            detailContact={detailContact}
                            detailTab={contactDetailTab}
                            setDetailTab={setContactDetailTab}
                            canRecordPayment={canAccess("Payments")}
                            recordPayment={(contact, kind) => {
                              if (!canAccess("Payments")) return;
                              open("Payment");
                              setModalModule("Payments");
                              setDetailContact(null);
                              setPaymentKind(kind);
                              setSelectedContact(contact.id);
                            }}
                            basicHeaders={BASIC_TRADE_HEADERS}
                            tradeRows={tradeRows}
                          />
                        )}
                        {currentModule === "Returns & Damage" && (
                          <ReturnsView
                            s={s}
                            query={query}
                            from={from}
                            to={to}
                            pName={pName}
                            setInvoice={(trade) => {
                              setInvoice(trade);
                              setPaper("A4");
                            }}
                          />
                        )}
                        {currentModule === "Reports" && (
                          <ReportsView
                            actor={account.member}
                            manufacturer={account.businessType === "manufacturer"}
                            commit={commit}
                            reopenWithOwnerPassword={(closingId, reason, password) =>
                              workspace.action({
                                action: "reopen-day",
                                closingId,
                                reason,
                                password,
                              })
                            }
                            report={report}
                            setReport={setReport}
                            setReportContact={setReportContact}
                            reportContact={reportContact}
                            reportProduct={reportProduct}
                            setReportProduct={setReportProduct}
                            from={from}
                            to={to}
                            s={s}
                            query={query}
                            status={status}
                            paymentMethod={paymentMethod}
                            openPartyEntries={openPartyEntries}
                            openProduct={canAccess("Inventory") ? inspectProduct : undefined}
                            canAccessParty={(kind) =>
                              canAccess(
                                kind === "Supplier" ? "Suppliers" : "Customers",
                              )
                            }
                          />
                        )}
                        {currentModule === "Vouchers" && (
                          <VouchersView
                            s={s}
                            query={query}
                            from={from}
                            to={to}
                            inRange={inRange}
                            matches={matches}
                            canAccess={canAccess}
                            canAccessParty={(kind) =>
                              canAccess(
                                kind === "Supplier" ? "Suppliers" : "Customers",
                              )
                            }
                            openPartyEntries={openPartyEntries}
                            openTrade={(trade) => {
                              const target: Module = s.purchases.some(
                                (item) => item.id === trade.id,
                              )
                                ? "Purchases"
                                : "Sales";
                              if (!canAccess(target)) {
                                setNotice(
                                  `You do not have access to ${target.toLowerCase()}.`,
                                );
                                return;
                              }
                              setModule(target);
                              setInvoice(trade);
                              setPaper("A4");
                            }}
                          />
                        )}
                        {currentModule === "Closing" && (
                          <DailyClosingView
                            s={s}
                            actor={account.member}
                            query={query}
                            commit={commit}
                            reopenWithOwnerPassword={(closingId, reason, password) =>
                              workspace.action({
                                action: "reopen-day",
                                closingId,
                                reason,
                                password,
                              })
                            }
                          />
                        )}
                        {currentModule === "Production" &&
                          account.businessType === "manufacturer" && (
                            <ProductionView
                              store={s}
                              actor={account.member}
                              query={query}
                              commit={async (next, message) => {
                                await workspace.commit(next, "Production", message);
                                setS(next);
                                setNotice(message);
                                setError("");
                              }}
                            />
                          )}
                        {currentModule === "Employees" &&
                          account.member.role === "owner" && (
                            <EmployeeSetup
                              s={s}
                              commit={async (next, message) => {
                                await workspace.commit(next, "Employees", message);
                                setS(next);
                                setNotice(message);
                                setError("");
                              }}
                            />
                          )}
                      </>
                    )}
                  </div>
                  <footer>
                    StockHale{" "}
                    <span>
                      {account.businessType === "manufacturer"
                        ? "Manufacturing & Operations"
                        : "Retail Inventory & Operations"}
                    </span>
                    <span>All amounts in PKR</span>
                  </footer>
                </>
              )}
            </main>
          </div>
        </div>
        <WorkspaceModals
          account={account}
          s={s}
          module={currentModule}
          modal={modal}
          modalModule={modalModule}
          error={error}
          saving={saving}
          storageError={storageError}
          query={query}
          editProduct={editProduct}
          detailProduct={detailProduct}
          editContact={editContact}
          editExpense={editExpense}
          detailContact={detailContact}
          invoice={invoice}
          paper={paper}
          pdfBusy={pdfBusy}
          pdfError={pdfError}
          lines={lines}
          scan={scan}
          discount={discount}
          tax={tax}
          billTotal={billTotal}
          paymentKind={paymentKind}
          selectedContact={selectedContact}
          returnKind={returnKind}
          selectedTrade={selectedTrade}
          scanInput={scanInput}
          canAccess={canAccess}
          closeModal={closeModal}
          setModal={setModal}
          setModule={setModule}
          setReport={setReport}
          setReportProduct={setReportProduct}
          setDetailContact={setDetailContact}
          setEditExpense={setEditExpense}
          setInvoice={setInvoice}
          setPaper={setPaper}
          setScan={setScan}
          setLines={setLines}
          setDiscount={setDiscount}
          setTax={setTax}
          setPaymentKind={setPaymentKind}
          setSelectedContact={setSelectedContact}
          setReturnKind={setReturnKind}
          setSelectedTrade={setSelectedTrade}
          setQuery={setQuery}
          setFrom={setFrom}
          setTo={setTo}
          submit={submit}
          text={text}
          num={num}
          commit={commit}
          commitInline={commitInline}
          pName={pName}
          cName={cName}
          paymentStatus={paymentStatus}
          openPartyEntries={openPartyEntries}
          scanProduct={scanProduct}
          addLine={addLine}
          addProductFromPurchase={async (product, opening) => {
            if (storageError) throw new Error(storageError);
            const { saveProduct } = await import("@/lib/stockwell/model");
            const next = saveProduct(storeRef.current, product, opening);
            await workspace.commit(
              next,
              "Purchases",
              "Product saved and added to purchase.",
            );
            storeRef.current = next;
            setS(next);
            setLines((current) => [
              ...current,
              {
                productId: product.id,
                unit: product.unit || "piece",
                qty: 1,
                price: product.cost,
                cost: product.cost,
              },
            ]);
            setNotice("Product saved and added to purchase.");
            setError("");
            return next;
          }}
          addSupplierFromPurchase={(supplier) => {
            if (storageError) throw new Error(storageError);
            const next = { ...s, suppliers: [...s.suppliers, supplier] };
            void workspace.commit(
              next,
              "Suppliers",
              "Supplier added from purchase form.",
            );
            setS(next);
            setNotice("Supplier saved and selected.");
            setError("");
          }}
          addCustomerFromBill={(customer) => {
            if (storageError) throw new Error(storageError);
            const next = { ...s, customers: [...s.customers, customer] };
            void workspace.commit(
              next,
              "Customers",
              "Customer added from billing form.",
            );
            setS(next);
            setNotice("Customer saved and selected.");
            setError("");
          }}
          saveInvoicePdf={saveInvoicePdf}
        />
      </>
    </UiStateRecoveryProvider>
  );
}
