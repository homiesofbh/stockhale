"use client";
import { DailyClosingView } from "./daily-closing-view";
import type { Actor } from "@/lib/stockwell/operations";
import { GlassSelect } from "@/components/stockwell/glass-select";
import { Badge, Field, ServerPagination, Stat, Table } from "@/components/stockwell/ui";
import { csv } from "@/lib/stockwell/downloads";
import { money, type Contact, type Product, type Store } from "@/lib/stockwell/model";
import { ArrowDown, ArrowDownUp, ArrowUp, FileText } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import { useEffect, useState } from "react";
import { buildReportPrintHtml, reportNames, reportPrintSummary, type ReportData } from "@/lib/stockwell/reports";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";

function printReport(report: string, columns: string[], rows: unknown[][], from: string, to: string, filters: string[], summary: { label: string; value: string }[]) {
  const popup = window.open("", "_blank", "width=1100,height=800");
  if (!popup) {
    window.alert("Allow pop-ups to print this report.");
    return;
  }
  popup.document.write(buildReportPrintHtml({ report, from, to, filters, columns, rows, summary }));
  popup.document.close();
}

type Props = {
  actor: Actor;
  manufacturer: boolean;
  commit: (s: Store, message: string) => void;
  reopenWithOwnerPassword: (closingId: string, reason: string, password: string) => Promise<unknown>;
  report: string;
  setReport: Dispatch<SetStateAction<string>>;
  setReportContact: Dispatch<SetStateAction<string>>;
  reportContact: string;
  reportProduct: string;
  setReportProduct: Dispatch<SetStateAction<string>>;
  from: string;
  to: string;
  s: Store;
  query: string;
  status: string;
  paymentMethod: string;
  openPartyEntries?: (kind: "Customer" | "Supplier", contactId: string) => void;
  openProduct?: (productId: string) => void;
  canAccessParty: (kind: "Customer" | "Supplier") => boolean;
  samplePreview?: boolean;
  sampleReportResult?: ReportData;
};
export function ReportsView({
  actor, manufacturer, commit, reopenWithOwnerPassword,
  report,
  setReport,
  setReportContact,
  reportContact,
  reportProduct,
  setReportProduct,
  from,
  to,
  s,
  query,
  status,
  paymentMethod,
  openPartyEntries,
  openProduct,
  canAccessParty,
  samplePreview = false,
  sampleReportResult,
}: Props) {
  const [page, setPage] = useRecoverableState("reports.page", 1);
  const [reportSort, setReportSort] = useRecoverableState<{ column: string; direction: "asc" | "desc" } | null>("reports.sort", null);
  const [reportResult, setReportResult] = useState<ReportData & { count: number; page: number; pageSize: number }>(() => sampleReportResult ? { ...sampleReportResult, count: sampleReportResult.rows.length, page: 1, pageSize: 25 } : { columns: [], rows: [], count: 0, page: 1, pageSize: 25 });
  const reportSummary = samplePreview ? reportPrintSummary(report, reportResult) : reportResult.summary || [];
  const reportExpenseTotals = reportResult.expenseCategoryTotals || (samplePreview && report === "Expense report" ? reportResult.rows.reduce<Record<string, number>>((totals, row) => { const category = String(row[1] || "Uncategorized"); totals[category] = (totals[category] || 0) + Number(row[3] || 0); return totals; }, {}) : {});
  const [reportError, setReportError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [reportContactQuery, setReportContactQuery] = useRecoverableState("reports.contact-query", "");
  const [reportProductQuery, setReportProductQuery] = useRecoverableState("reports.product-query", "");
  const [expenseCategory, setExpenseCategory] = useRecoverableState("reports.expense-category", "All categories");
  const reportContacts = useServerCollection<Contact>({ collection: report === "Supplier ledger" ? "suppliers" : "customers", module: report === "Supplier ledger" ? "Suppliers" : "Customers", query: reportContactQuery, pageSize: 10, enabled: ["Customer business report", "Customer ledger", "Supplier ledger"].includes(report) });
  const reportProducts = useServerCollection<Product>({ collection: "products", query: reportProductQuery, pageSize: 10, enabled: report === "Stock movement report" || report === "Production ledger" || report === "Damage report" || report === "Product & inventory report" });
  const makeParams = (all = false) => new URLSearchParams({ report: "1", q: query, from, to, status, paymentMethod, name: report, contact: reportContact, product: reportProduct, category: expenseCategory, manufacturer: manufacturer ? "1" : "0", page: String(page), pageSize: "25", ...(reportSort ? { sortBy: reportSort.column, sortDirection: reportSort.direction } : {}), ...(all ? { all: "1" } : {}) });
  useEffect(() => { setPage(1); }, [query, from, to, status, paymentMethod, report, reportContact, reportProduct, expenseCategory, reportSort?.column, reportSort?.direction]);
  useEffect(() => {
    if (samplePreview) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/workspace?${makeParams()}`, { cache: "no-store", signal: controller.signal });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error || "Could not load report.");
        setReportResult(value); setReportError("");
      } catch (error) { if (!controller.signal.aborted) setReportError(error instanceof Error ? error.message : "Could not load report."); }
    }, 100);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, from, to, status, paymentMethod, report, reportContact, reportProduct, expenseCategory, page, manufacturer, samplePreview, reportSort?.column, reportSort?.direction]);
  async function exportAll(kind: "csv" | "print") {
    setExporting(true); setReportError("");
    try {
      let full: ReportData = reportResult;
      if (!samplePreview) {
        const response = await fetch(`/api/workspace?${makeParams(true)}`, { cache: "no-store" });
        const payload = (await response.json()) as ReportData & { error?: string };
        if (!response.ok) throw new Error(payload.error || "Could not load report.");
        full = payload;
      }
      if (kind === "csv") csv(report.toLowerCase().replaceAll(" ", "-"), full.columns, full.rows);
      else {
        const filters = [query && `Search: ${query}`, status !== "All" && `Status: ${status}`, paymentMethod !== "All" && `Method: ${paymentMethod}`].filter((value): value is string => !!value);
        if (reportContact) {
          const contacts = report === "Supplier ledger" ? s.suppliers : s.customers;
          filters.push(`${report === "Supplier ledger" ? "Supplier" : "Customer"}: ${contacts.find(contact => contact.id === reportContact)?.name || "Unknown contact"}`);
        }
        if (reportProduct) filters.push(`Product: ${s.products.find(product => product.id === reportProduct)?.name || "Selected product"}`);
        if (report === "Expense report" && expenseCategory !== "All categories") filters.push(`Category: ${expenseCategory}`);
        const summary = reportPrintSummary(report, full);
        printReport(report, full.columns, full.rows, from, to, filters, summary);
      }
    } catch (error) { setReportError(error instanceof Error ? error.message : "Could not export report."); }
    finally { setExporting(false); }
  }
  return (
    <>
      <div className="report-toolbar">
        <div>
          <Field label="Report">
            <GlassSelect
              value={report}
              onValueChange={(e) => {
                setReport(e);
                setReportContact("");
              }}
            >
              {[...reportNames, ...(manufacturer ? ["Production ledger"] : [])].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </GlassSelect>
          </Field>
          {(report === "Stock movement report" || report === "Production ledger" || report === "Damage report" || report === "Product & inventory report") && <Field label={report === "Production ledger" ? "Production product" : report === "Damage report" ? "Filter by product" : report === "Product & inventory report" ? "Filter by product" : "Product stock history"}><div className="server-select-field"><GlassSelect aria-label={report === "Production ledger" ? "Production product" : report === "Damage report" || report === "Product & inventory report" ? "Filter report by product" : "Product stock history"} value={reportProduct} onValueChange={setReportProduct}><option value="">All products</option>{reportProducts.records.map(product => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}</GlassSelect><input type="search" aria-label="Search report products" placeholder="Search products…" value={reportProductQuery} onChange={event => setReportProductQuery(event.target.value)} /><ServerPagination page={reportProducts.page} pageCount={reportProducts.pageCount} count={reportProducts.count} pageSize={reportProducts.pageSize} setPage={reportProducts.setPage} /></div></Field>}
          {report === "Expense report" && <Field label="Expense category"><GlassSelect aria-label="Expense category" value={expenseCategory} onValueChange={setExpenseCategory}><option>All categories</option>{s.expenseCategories.map(category => <option key={category}>{category}</option>)}</GlassSelect></Field>}
          {["Customer business report", "Customer ledger", "Supplier ledger"].includes(report) && (
            <Field
              label={report === "Customer ledger" ? "Customer" : "Supplier"}
            >
              <div className="server-select-field"><GlassSelect
                value={reportContact}
                onValueChange={(e) => setReportContact(e)}
                searchable
              searchRecoveryKey={`reports-contact-${report}`}
                searchPlaceholder="Search contacts"
              >
                <option value="">All contacts</option>
                {reportContacts.records.map(
                  (c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ),
                )}
              </GlassSelect>
              <input type="search" aria-label="Search report contacts" placeholder="Search contacts…" value={reportContactQuery} onChange={event => setReportContactQuery(event.target.value)} />
              <ServerPagination page={reportContacts.page} pageCount={reportContacts.pageCount} count={reportContacts.count} pageSize={reportContacts.pageSize} setPage={reportContacts.setPage} />
              </div>
            </Field>
          )}
        </div>
        <div className="report-actions">
          <button
            className="secondary-button"
            disabled={exporting}
            onClick={() => void exportAll("csv")}
          >
            <FileText size={16} /> Download CSV
          </button>
          <button className="secondary-button" disabled={exporting} onClick={() => void exportAll("print")}>
            Print report
          </button>
        </div>
      </div>
      {reportSummary.length > 0 && <div className={`stats-grid${reportSummary.length === 2 ? " two" : reportSummary.length === 3 ? " three" : ""}`} aria-label={`${report} summary`}>
        {reportSummary.map(item => <Stat key={item.label} label={item.label} value={item.value} detail={report === "Trial balance" ? `Balances as of ${to || "today"}` : "For the selected report and date range"} />)}
      </div>}
      {report === "Expense report" && <div className="stats-grid three" aria-label="Spending by expense category">
        {Object.entries(reportExpenseTotals).map(([label, amount]) => <Stat key={label} label={label} value={money(amount)} detail="Spent in selected date range" />)}
        {!Object.keys(reportExpenseTotals).length && <Stat label="Category spending" value="0" detail="No expenses in this category for the selected period" />}
      </div>}
      {reportResult.contactSummary && reportContact && <section className="card">
        <div className="section-head"><div><h2>Total business with {(report === "Supplier ledger" ? s.suppliers : s.customers).find(contact => contact.id === reportContact)?.name || "selected contact"}</h2><p>Business and payments cover the selected date range. Outstanding includes all entries through the end date; returns reduce total business.</p></div></div>
        <Table headers={["Total business (PKR)", "Payments (PKR)", "Outstanding (PKR)"]} rows={[[money(reportResult.contactSummary.business), money(reportResult.contactSummary.payments), money(reportResult.contactSummary.outstanding)]]} />
      </section>}
      <section className="card">
        {reportError && <p className="form-error" role="alert">{reportError}</p>}
        <div className="section-head">
          <div>
            <h2>{report}</h2>
            <p>
              {report === "Inventory report"
                ? "Current stock snapshot. Date filters do not change this report."
                : report === "Product & inventory report"
                  ? "Product sales, purchased quantities, historical cost trend, gross profit, and current inventory value for the selected dates."
                : report === "Damage report"
                  ? "Damaged stock recorded in Returns & Damage during the selected date range. Value uses the recorded unit cost."
                : report === "Trial balance"
                  ? "Point-in-time account balances through the end date. The start date does not affect this report."
                : report === "Daily cash sheet"
                  ? "One row per day in the selected date range, including days with no activity."
                : report === "Bank-balance report"
                  ? "Receipts includes all money added to the account. Sales receipts shows only money received from sales and customer payments. Payments shows money leaving the account."
                : report.includes("ledger")
                  ? "Running balance includes transactions before the selected start date."
                  : ["Billing report", "Sales report", "Purchase report", "Receivables report", "Payables report"].includes(report)
                    ? "Bills are selected by date range. Paid, return credit, balance, and status are calculated through the end date, or through today’s recorded activity when no end date is selected. Unapplied advances appear as separate credit rows in receivables and payables reports."
                    : "Figures reflect the selected date range."}{" "}
              Amounts in PKR.
            </p>
          </div>
          <Badge>{reportResult.count} rows</Badge>
        </div>
        <Table
          headers={reportResult.columns.map((column) => {
            const active = reportSort?.column === column;
            const direction = active ? reportSort.direction : undefined;
            return <button key={column} type="button" className="link inline-flex items-center gap-1" onClick={() => { setPage(1); setReportSort({ column, direction: direction === "asc" ? "desc" : "asc" }); }}>{column}{direction === "asc" ? <ArrowUp size={13} aria-hidden="true" /> : direction === "desc" ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowDownUp size={13} aria-hidden="true" />}</button>;
          })}
          headerSortDirections={reportResult.columns.map(column => reportSort?.column === column ? (reportSort.direction === "asc" ? "ascending" : "descending") : "none")}
          rows={reportResult.rows.map((r, rowIndex) =>
            r.map((v, columnIndex) =>
              (() => {
                const column = reportResult.columns[columnIndex];
                const kind = column === "Customer" ? "Customer" : column === "Supplier" ? "Supplier"
                  : column === "Contact" ? reportResult.contactKinds?.[rowIndex] : undefined;
                const contactId = kind === "Customer" ? reportResult.customerIds?.[rowIndex]
                  : kind === "Supplier" ? reportResult.supplierIds?.[rowIndex] : reportResult.contactIds?.[rowIndex];
                const productId = reportResult.productIds?.[rowIndex];
                return kind && contactId && canAccessParty(kind) && openPartyEntries
                  ? <button className="link" onClick={() => openPartyEntries(kind, contactId)}>{String(v)}</button>
                  : column === "Product" && productId && openProduct
                    ? <button type="button" className="link" onClick={() => openProduct(productId)}>{String(v)}</button>
                  : typeof v === "number"
                    ? v.toLocaleString("en-PK", { maximumFractionDigits: ["Stock", "Quantity", "Quantity change", "Running balance"].includes(column) ? 3 : 2 })
                    : String(v);
              })()
            ),
          )}
        />
        {!samplePreview && <ServerPagination page={reportResult.page} pageCount={Math.max(1, Math.ceil(reportResult.count / reportResult.pageSize))} count={reportResult.count} pageSize={reportResult.pageSize} setPage={setPage} />}
      </section>
      <DailyClosingView s={s} actor={actor} commit={commit} reopenWithOwnerPassword={reopenWithOwnerPassword} />
    </>
  );
}
