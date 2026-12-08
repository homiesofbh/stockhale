import { cashFlow, cashStatement, chequeSettlements, paymentAt, tradeAt } from "./operations";
import { bankBalanceSummary, bankStatement } from "./bank-vouchers";
import { chartAccounts } from "./accounts";
import { journalAccountBalance } from "./journals";
import {
  balance,
  isPosted,
  today,
  financialRows,
  paid,
  isSettledPayment,
  paymentDate,
  periodMatch,
  money,
  profit,
  returned,
  round,
  roundQty,
  stockMovementUnitCost,
  inventoryValue,
  stock,
  subtotal,
  total,
  unappliedCreditBalance,
  type Store,
} from "./model";
import {
  filterTrades,
  matchesQuery,
  type RecordFilters,
} from "./record-selectors";

export type ReportData = { columns: string[]; rows: unknown[][]; productIds?: (string | undefined)[]; customerIds?: string[]; supplierIds?: string[]; contactIds?: (string | undefined)[]; contactKinds?: ("Customer" | "Supplier" | undefined)[]; contactSummary?: { business: number; payments: number; outstanding: number }; summary?: ReportPrintSummaryItem[]; expenseCategoryTotals?: Record<string, number> };

export const reportNames = [
  "Cash-in-hand report", "Bank-balance report", "Cash Flow / Fund Movement Report",
  "Unposted bills", "Billing report", "Sales report", "Cash-sale report", "Credit-sale report",
  "Purchase report", "Inventory report", "Damage report", "Product & inventory report",
  "Stock movement report", "Stock aging report", "Daily cash sheet", "Expense report",
  "Payment report", "Customer business report", "Customer ledger", "Supplier ledger",
  "Receivables report", "Payables report", "Partner capital report", "Account aging report",
  "Yearly summary", "Trial balance", "Profit & Loss Report", "Balance sheet",
  "Accounts Head report", "Date-wise transaction report",
] as const;

export function sortReportData(data: ReportData, columnName: string, direction: "asc" | "desc"): ReportData {
  const column = data.columns.indexOf(columnName);
  if (column < 0 || !columnName) return data;
  const order = data.rows.map((_, index) => index).sort((leftIndex, rightIndex) => {
    const left = data.rows[leftIndex]?.[column];
    const right = data.rows[rightIndex]?.[column];
    const compared = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left ?? "").localeCompare(String(right ?? ""), undefined, { numeric: true, sensitivity: "base" });
    return (direction === "asc" ? compared : -compared) || leftIndex - rightIndex;
  });
  return {
    ...data,
    rows: order.map(index => data.rows[index]),
    productIds: data.productIds ? order.map(index => data.productIds![index]) : undefined,
    customerIds: data.customerIds ? order.map(index => data.customerIds![index]) : undefined,
    supplierIds: data.supplierIds ? order.map(index => data.supplierIds![index]) : undefined,
    contactIds: data.contactIds ? order.map(index => data.contactIds![index]) : undefined,
    contactKinds: data.contactKinds ? order.map(index => data.contactKinds![index]) : undefined,
  };
}

export function paginateReportData(data: ReportData, offset: number, pageSize: number): ReportData {
  const slice = <T,>(items: T[] | undefined) => items?.slice(offset, offset + pageSize);
  return {
    ...data,
    rows: data.rows.slice(offset, offset + pageSize),
    productIds: slice(data.productIds),
    customerIds: slice(data.customerIds),
    supplierIds: slice(data.supplierIds),
    contactIds: slice(data.contactIds),
    contactKinds: slice(data.contactKinds),
  };
}

export type ReportPrintSummaryItem = { label: string; value: string };
export function reportPrintSummary(report: string, data: ReportData): ReportPrintSummaryItem[] {
  const sum = (index: number) => data.rows.reduce((total, row) => total + (typeof row[index] === "number" ? Number(row[index]) : 0), 0);
  const sumColumn = (name: string) => sum(data.columns.indexOf(name));
  if (report === "Cash-sale report") return [{ label: "Cash sales", value: String(data.rows.length) }, { label: "Original total", value: money(sumColumn("Original total")) }, { label: "Paid", value: money(sumColumn("Paid")) }];
  if (["Billing report", "Sales report", "Credit-sale report", "Purchase report", "Receivables report", "Payables report"].includes(report)) return [
    { label: "Records", value: String(data.rows.length) }, { label: "Original total", value: money(sumColumn("Original total")) }, { label: "Paid", value: money(sumColumn("Paid")) }, { label: "Balance", value: money(sumColumn("Balance")) },
  ];
  if (report === "Expense report") return [{ label: "Expense entries", value: String(data.rows.length) }, { label: "Total expenses", value: money(sumColumn("Amount")) }];
  if (report === "Inventory report") return [{ label: "Products", value: String(data.rows.length) }, { label: "Units in stock", value: sumColumn("Stock").toLocaleString("en-PK") }, { label: "Inventory value", value: money(sumColumn("Inventory value")) }];
  if (report === "Damage report") {
    const quantities = new Map<string, number>();
    data.rows.forEach(row => {
      const unitIndex = data.columns.indexOf("Unit");
      const quantityIndex = data.columns.indexOf("Quantity");
      const unit = String(unitIndex >= 0 ? row[unitIndex] || "piece" : "piece");
      quantities.set(unit, (quantities.get(unit) || 0) + Number(quantityIndex >= 0 ? row[quantityIndex] || 0 : 0));
    });
    const totalQuantity = [...quantities].map(([unit, quantity]) => `${quantity.toLocaleString("en-PK")} ${unit}`).join(" · ") || "0";
    return [
      { label: "Damage entries", value: String(data.rows.length) },
      { label: "Damaged quantity", value: totalQuantity },
      { label: "Recorded damage value", value: money(sumColumn("Damage value")) },
    ];
  }
  if (report === "Product & inventory report") return [{ label: "Products", value: String(data.rows.length) }, { label: "Units sold", value: sumColumn("Units sold").toLocaleString("en-PK") }, { label: "Sales", value: money(sumColumn("Sales")) }, { label: "Gross profit", value: money(sumColumn("Gross profit")) }];
  if (["Profit & Loss Report", "Profit summary", "Income statement"].includes(report)) return data.rows.map(row => ({ label: String(row[0]), value: money(Number(row[1]) || 0) }));
  if (report === "Cash Flow / Fund Movement Report") {
    const value = (label: string, start = 1) => (data.rows.find(row => row[0] === label) || []).slice(start).reduce<number>((total, amount) => total + (Number(amount) || 0), 0);
    const closing = data.rows.find(row => row[0] === "Closing balances") || [];
    return [{ label: "Money received", value: money(value("Money received")) }, { label: "Business expenses paid", value: money(value("Business expenses paid")) }, { label: "Investor withdrawals", value: money(value("Investor withdrawals")) }, { label: "Cash in drawer", value: money(Number(closing[1]) || 0) }, { label: "Bank / wallet balances", value: money(value("Closing balances", 2)) }];
  }
  if (report === "Cash-in-hand report" || report === "Cash-flow report") return data.rows.filter(row => ["Opening balance", "Receipts", "Payments", "Net movement", "Closing balance"].includes(String(row[0]))).map(row => ({ label: String(row[0]), value: money(Number(row[1]) || 0) }));
  if (report === "Bank-balance report") return ["Opening", "Receipts", "Payments", "Closing"].map(label => ({ label: `Total ${label.toLowerCase()}`, value: money(sum(data.columns.indexOf(label))) }));
  if (report === "Trial balance") return [{ label: "Debit total", value: money(sumColumn("Debit")) }, { label: "Credit total", value: money(sumColumn("Credit")) }];
  if (report === "Balance sheet") return ["Asset", "Liability", "Equity"].map(type => ({ label: `Total ${type.toLowerCase()}`, value: money(data.rows.filter(row => row[2] === type).reduce((total, row) => total + Number(row[3] || 0), 0)) }));
  return [{ label: "Entries", value: String(data.rows.length) }];
}
const escapePrintHtml = (value: unknown) => String(value ?? "").replace(/[&<>\"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char] ?? char);
export function buildReportPrintHtml(input: { report: string; from: string; to: string; filters: string[]; columns: string[]; rows: unknown[][]; summary: ReportPrintSummaryItem[] }) {
  const { report, from, to, filters, columns, rows, summary } = input;
  const date = report === "Inventory report" ? "Current stock snapshot" : report === "Stock aging report" ? `As of: ${to || today()}` : `From: ${from || "Any date"} · To: ${to || "Any date"}`;
  const cards = [{ label: "Rows", value: String(rows.length) }, ...summary].map(item => `<div class="summary-item"><span>${escapePrintHtml(item.label)}</span><strong>${escapePrintHtml(item.value)}</strong></div>`).join("");
  const headers = columns.map(column => `<th>${escapePrintHtml(column)}</th>`).join("");
  const body = rows.length ? rows.map(row => `<tr>${row.map(value => `<td>${escapePrintHtml(typeof value === "number" ? value.toLocaleString("en-PK", { maximumFractionDigits: 2 }) : value)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${Math.max(1, columns.length)}">No records match this report.</td></tr>`;
  const filterText = filters.length ? filters.map(escapePrintHtml).join(" · ") : "None";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapePrintHtml(report)} · StockHale</title><style>*{box-sizing:border-box}body{margin:32px;color:#25212d;font:13px/1.5 Arial,sans-serif}.toolbar{display:flex;justify-content:space-between;margin-bottom:18px;color:#625a6c;font-size:11px}.brand{font-weight:700;letter-spacing:.12em;text-transform:uppercase}.print-button{border:0;border-radius:8px;padding:9px 14px;background:#5b6878;color:white;font:600 12px Arial,sans-serif;cursor:pointer}.sheet{border:1px solid #e0e4e9;border-radius:12px;padding:24px}.heading{display:flex;justify-content:space-between;align-items:start;border-bottom:1px solid #e0e4e9;padding-bottom:14px}h1{margin:4px 0;font-size:22px}.eyebrow{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#5b6878}.count,.summary-item{border:1px solid #e0e4e9;border-radius:8px;padding:8px 10px}.meta,.filters{margin:12px 0;color:#625a6c;font-size:11px}.summary-grid{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}.summary-item{display:grid;gap:3px;min-width:120px}.summary-item span{color:#625a6c;font-size:10px}table{width:100%;border-collapse:collapse;font-size:11px}thead{display:table-header-group}th,td{padding:8px;border-bottom:1px solid #e0e4e9;text-align:left;vertical-align:top}th{background:#f3f5f7;font-size:10px;text-transform:uppercase}tr{break-inside:avoid}.footer{margin-top:14px;padding-top:10px;border-top:1px solid #e0e4e9;color:#625a6c;font-size:10px}@media print{body{margin:0}.toolbar{display:none}.sheet{border:0;border-radius:0;padding:0}.summary-item{border-radius:0}}</style></head><body><main><div class="toolbar"><span class="brand">StockHale · Reports</span><button class="print-button" onclick="window.print()">Print report</button></div><article class="sheet"><div class="heading"><div><div class="eyebrow">Business report</div><h1>${escapePrintHtml(report)}</h1></div><span class="count">${rows.length} ${rows.length === 1 ? "row" : "rows"}</span></div><p class="meta">${escapePrintHtml(date)} · Generated ${escapePrintHtml(new Date().toLocaleString("en-PK"))} · Amounts in PKR</p><p class="filters"><strong>Applied filters:</strong> ${filterText}</p><section class="summary-grid" aria-label="Report summary">${cards}</section><table><thead><tr>${headers}</tr></thead><tbody>${body}</tbody></table><div class="footer">Generated from StockHale · Amounts in PKR where applicable</div></article></main></body></html>`;
}

export function createReportData(
  s: Store,
  options: RecordFilters & { report: string; reportContact: string; reportProduct?: string; reportCategory?: string; manufacturer?: boolean },
): ReportData {
  const { report, reportContact, reportProduct = "", reportCategory = "All categories", from, to, query, manufacturer = false } = options;
  // The start date selects bills; all settlements through the end date count,
  // including those before the start date. Status filtering uses that same snapshot.
  const asOf: Store = to ? {
    ...s,
    invoices: s.invoices.map(t => tradeAt(s, t, to)),
    purchases: s.purchases.map(t => tradeAt(s, t, to)),
    payments: s.payments.map(p => paymentAt(s, p, to)).filter((p) => paymentDate(p) <= to),
    returns: s.returns.filter((r) => r.date <= to),
    chequeEvents: (s.chequeEvents || []).filter(event => event.date <= to),
    crossCheques: (s.crossCheques || []).filter(crossCheque => crossCheque.date <= to),
  } : s;
  const invoices = filterTrades(asOf, asOf.invoices, options);
  const purchases = filterTrades(asOf, asOf.purchases, options, true);
  const accounting = financialRows(s);
  const matches = (...values: unknown[]) => matchesQuery(query, ...values);
  const inRange = (date: string) => periodMatch(date, from, to);
  const pName = (id: string) =>
    s.products.find((p) => p.id === id)?.name || "Unknown item";
  const cName = (id: string, supplier = false, trade?: { walkInName?: string; walkInCompany?: string; walkInPhone?: string }) => {
    const contact = (supplier ? s.suppliers : s.customers).find((c) => c.id === id);
    if (contact) return [contact.name, contact.company, contact.phone].filter(Boolean).join(" · ");
    return [trade?.walkInName, trade?.walkInCompany, trade?.walkInPhone].filter(Boolean).join(" · ") || "Walk-in customer";
  };
  if (report === "Customer business report") {
    const groups = new Map<string, typeof invoices>();
    invoices.filter(t => isPosted(t) && t.contactId && (!reportContact || t.contactId === reportContact)).forEach(t => {
      groups.set(t.contactId, [...(groups.get(t.contactId) || []), t]);
    });
    const customerIds = [...groups.keys()].sort((a, b) => cName(a).localeCompare(cName(b), undefined, { sensitivity: "base" }));
    return {
      columns: ["Customer", "Bills", "Billed total", "Return credit", "Total business", "Paid", "Outstanding on these bills"],
      customerIds,
      rows: customerIds.map(id => {
        const bills = groups.get(id)!;
        const billed = round(bills.reduce((n, t) => n + total(t), 0));
        const credits = round(bills.reduce((n, t) => n + returned(asOf, t.id), 0));
        return [cName(id), bills.length, billed, credits, round(billed - credits), round(bills.reduce((n, t) => n + paid(asOf, t), 0)), round(bills.reduce((n, t) => n + balance(asOf, t), 0))];
      }),
    };
  }
  if (report === "Product & inventory report") {
    const through = to || today();
    const postedPurchases = asOf.purchases.filter(trade => isPosted(trade) && trade.date <= through)
      .slice().sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
    const periodPurchases = postedPurchases.filter(trade => inRange(trade.date));
    const sales = asOf.invoices.filter(trade => isPosted(trade) && trade.date <= through && inRange(trade.date));
    const salesReturns = asOf.returns.filter(entry => entry.kind === "Sales return" && inRange(entry.date));
    const products = s.products.filter(product => (!reportProduct || product.id === reportProduct) && matches(product.name, product.sku, product.category));
    const items = products.map(product => {
      const purchaseLines = periodPurchases.flatMap(trade => trade.lines.filter(line => line.productId === product.id).map(line => ({ line, trade })));
      let quantity = 0, revenue = 0, cost = 0;
      for (const trade of sales) {
        const netLines = trade.lines.map(line => Math.max(0, line.qty * line.price - (line.discount || 0)));
        const netSubtotal = netLines.reduce((sum, amount) => sum + amount, 0);
        const matchingLines = trade.lines.map((line, index) => ({ line, index })).filter(({ line }) => line.productId === product.id);
        for (const { line, index } of matchingLines) {
          quantity += line.qty;
          revenue += netLines[index] - (netSubtotal ? trade.discount * netLines[index] / netSubtotal : 0);
        }
        const movementRows = s.movements.filter(movement => movement.type === "Sale" && movement.reference === trade.number && movement.productId === product.id && movement.date <= through && inRange(movement.date));
        cost += movementRows.length
          ? movementRows.reduce((sum, movement) => sum + Math.abs(movement.qty) * stockMovementUnitCost(s, movement), 0)
          : matchingLines.reduce((sum, item) => sum + item.line.qty * item.line.cost, 0);
      }
      for (const entry of salesReturns.filter(item => item.productId === product.id)) {
        quantity -= entry.qty;
        const tax = s.invoices.find(trade => trade.id === entry.tradeId)?.tax || 0;
        revenue -= entry.amount / (1 + tax / 100);
        cost -= entry.qty * entry.cost;
      }
      const qtySold = roundQty(quantity);
      const salesAmount = round(revenue);
      const cogs = round(cost);
      const grossProfit = round(salesAmount - cogs);
      const margin = salesAmount ? round(grossProfit / salesAmount * 100) : 0;
      const weightedCost = (trade: Store["purchases"][number] | undefined) => {
        const lines = trade?.lines.filter(line => line.productId === product.id) || [];
        const quantity = lines.reduce((sum, line) => sum + line.qty, 0);
        return quantity ? round(lines.reduce((sum, line) => sum + line.qty * line.price, 0) / quantity) : undefined;
      };
      const prior = postedPurchases.filter(trade => !!from && trade.date < from && trade.lines.some(line => line.productId === product.id)).at(-1);
      const latestPurchase = purchaseLines.at(-1)?.trade;
      const previousCost = weightedCost(prior);
      const currentCost = weightedCost(latestPurchase) ?? previousCost;
      const costChange = previousCost !== undefined && currentCost !== undefined ? round(currentCost - previousCost) : undefined;
      const trend = latestPurchase && costChange !== undefined ? costChange > 0 ? "More expensive" : costChange < 0 ? "Cheaper" : "No change" : latestPurchase ? "No prior purchase" : "No purchase in period";
      const row = [product.sku, product.name, stock(s, product.id), product.unit || "piece", previousCost ?? "—", currentCost ?? "—", costChange ?? "—", trend, roundQty(purchaseLines.reduce((sum, entry) => sum + entry.line.qty, 0)), qtySold, salesAmount, cogs, grossProfit, margin, inventoryValue(s, product.id, through)];
      return { productId: product.id, row };
    }).filter(item => matches(...item.row));
    items.sort((a, b) => Number(b.row[9]) - Number(a.row[9]) || String(a.row[1]).localeCompare(String(b.row[1])));
    return { columns: ["SKU", "Product", "Current stock", "Unit", "Cost before period", "Latest period cost", "Cost change", "Price trend", "Purchased quantity", "Sold quantity", "Sales", "Cost of goods sold", "Gross profit", "Sales margin %", "Current inventory value"], productIds: items.map(item => item.productId), rows: items.map(item => item.row) };
  }
  if (
    [
      "Billing report",
      "Sales report",
      "Cash-sale report",
      "Credit-sale report",
      "Purchase report",
      "Receivables report",
      "Payables report",
    ].includes(report)
  ) {
    const supplier =
      report === "Purchase report" || report === "Payables report";
    let list = (supplier ? purchases : invoices).filter(isPosted);
    if (report === "Cash-sale report") list = list.filter(t => t.method === "Cash" && balance(asOf, t) === 0);
    if (report === "Credit-sale report") list = list.filter(t => balance(asOf, t) > 0);
    if (report === "Receivables report" || report === "Payables report")
      list = list.filter((t) => balance(asOf, t) !== 0);
    const tradeRows = list.map((trade) => ({ trade, row: [trade.number, trade.date, cName(trade.contactId, supplier, trade), subtotal(trade), trade.discount, trade.tax, total(trade), returned(asOf, trade.id), paid(asOf, trade), balance(asOf, trade)] })).filter(({ row }) => inRange(String(row[1])) && matches(row[0], row[1], row[2]));
    const advanceRows = report === "Receivables report" || report === "Payables report"
      ? asOf.payments.filter(p => p.kind === (supplier ? "Supplier" : "Customer") && (p.advance || p.accountLevel) && !p.tradeId && isSettledPayment(p) && inRange(p.date))
          .filter(p => (!reportContact || p.contactId === reportContact) && matches(p.date, cName(p.contactId, supplier), p.accountLevel ? "Supplier account payment" : "Unapplied advance", p.method, p.head, p.notes))
          .map(p => ({ contactId: p.contactId, row: [p.accountLevel ? "ACCOUNT PAYMENT" : "ADVANCE", p.date, cName(p.contactId, supplier), 0, 0, 0, 0, 0, p.amount, -p.amount] }))
      : [];
    const forwardedChequeRows = supplier && report === "Payables report"
      ? (asOf.crossCheques || []).filter(c => c.destinationKind === "Supplier" && (!reportContact || c.destinationId === reportContact)).flatMap(c => {
          const source = asOf.payments.find(p => p.id === c.sourcePaymentId);
          return source ? chequeSettlements(asOf, source).filter(entry => (entry.status === "cleared" || entry.status === "bounced") && inRange(entry.date))
            .filter(entry => matches(entry.date, c.destinationName, "Forwarded customer cheque", source.chequeNumber, source.chequeBank))
            .map(entry => ({ contactId: c.destinationId, row: ["FORWARDED CHEQUE", entry.date, c.destinationName, 0, 0, 0, 0, 0, entry.amount, -entry.amount] })) : [];
        })
      : [];
    return {
      columns: [
        "Reference",
        "Date",
        supplier ? "Supplier" : "Customer",
        "Subtotal",
        "Discount",
        "Tax %",
        "Original total",
        "Return credit",
        "Paid",
        ...(report === "Cash-sale report" ? [] : ["Balance"]),
      ],
      customerIds: supplier ? undefined : [...tradeRows.map(({ trade }) => trade.contactId), ...advanceRows.map(row => row.contactId), ...forwardedChequeRows.map(row => row.contactId)],
      supplierIds: supplier ? [...tradeRows.map(({ trade }) => trade.contactId), ...advanceRows.map(row => row.contactId), ...forwardedChequeRows.map(row => row.contactId)] : undefined,
      rows: [...tradeRows.map(({ row }) => row), ...advanceRows.map(({ row }) => row), ...forwardedChequeRows.map(({ row }) => row)].map(row => report === "Cash-sale report" ? row.slice(0, 9) : row),
    };
  }
  if (report === "Payment report") {
    const entries = [
      ...s.invoices.filter(trade => isPosted(trade) && trade.paid > 0 && trade.method !== "Cheque" && inRange(trade.date) && matches(trade.date, "Customer", trade.method, trade.number, cName(trade.contactId, false, trade), `Collected at ${trade.number}`)).map(trade => ({ date: trade.date, createdAt: trade.createdAt, number: trade.number, row: [trade.date, "Customer", trade.paid, trade.method, "—", `Collected at ${trade.number}`] })),
      ...s.purchases.filter(trade => isPosted(trade) && trade.paid > 0 && trade.method !== "Cheque" && inRange(trade.date) && matches(trade.date, "Supplier", trade.method, trade.number, cName(trade.contactId, true, trade), `Paid at ${trade.number}`)).map(trade => ({ date: trade.date, createdAt: trade.createdAt, number: trade.number, row: [trade.date, "Supplier", trade.paid, trade.method, "—", `Paid at ${trade.number}`] })),
      ...s.payments.filter(payment => inRange(payment.date) && matches(payment.date, payment.kind, payment.method, payment.head, payment.notes, payment.chequeNumber, payment.chequeBank)).map(payment => ({ date: payment.date, createdAt: payment.createdAt, number: payment.id, row: [payment.date, payment.kind, payment.amount, payment.method, payment.chequeStatus || "—", payment.notes] })),
    ];
    entries.sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0) || String(b.number || "").localeCompare(String(a.number || ""), undefined, { numeric: true }));
    return { columns: ["Date", "Kind", "Amount", "Method", "Cheque status", "Notes"], rows: entries.filter(entry => matches(...entry.row)).map(entry => entry.row) };
  }
  if (report === "Partner capital report") {
    const partners = Array.from(new Set((s.partners || []).map(entry => entry.partner))).sort((a, b) => a.localeCompare(b));
    const rows = partners.map(partner => {
      const entries = (s.partners || []).filter(entry => entry.partner === partner && (!to || entry.date <= to));
      const opening = round(entries.filter(entry => !!from && entry.date < from).reduce((sum, entry) => sum + (entry.kind === "Contribution" ? entry.amount : -entry.amount), 0));
      const contributions = round(entries.filter(entry => inRange(entry.date) && entry.kind === "Contribution").reduce((sum, entry) => sum + entry.amount, 0));
      const drawings = round(entries.filter(entry => inRange(entry.date) && entry.kind === "Withdrawal").reduce((sum, entry) => sum + entry.amount, 0));
      const closing = round(opening + contributions - drawings);
      return [partner, opening, contributions, drawings, closing];
    }).filter(row => matches(row[0]) && (Number(row[1]) || Number(row[2]) || Number(row[3]) || Number(row[4])));
    const totals: (string | number)[] = ["TOTAL", ...[1, 2, 3, 4].map(index => round(rows.reduce((sum, row) => sum + Number(row[index]), 0)))];
    return { columns: ["Partner", "Opening capital", "Contributions", "Drawings / withdrawals", "Closing capital"], rows: rows.length ? [...rows, totals] : [] };
  }
  if (report === "Account aging report") {
    const through = to || today();
    const age = (date: string) => Math.max(0, Math.floor((Date.parse(`${through}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86400000));
    const contacts = [...s.customers.map(c => ({ ...c, kind: "Customer" })), ...s.suppliers.map(c => ({ ...c, kind: "Supplier" }))];
    const contactRows = contacts.map(c => {
      const trades = c.kind === "Customer" ? asOf.invoices : asOf.purchases;
      const buckets = [0, 0, 0, 0];
      const kind = c.kind as "Customer" | "Supplier";
      let credit = round(unappliedCreditBalance(asOf, kind, c.id) + trades.filter(t => isPosted(t) && t.contactId === c.id).reduce((sum, t) => sum + Math.max(-balance(asOf, t), 0), 0));
      trades.filter(t => isPosted(t) && t.contactId === c.id && balance(asOf, t) > 0).sort((a, b) => a.date.localeCompare(b.date)).forEach(t => {
        const due = balance(asOf, t), applied = Math.min(due, Math.max(credit, 0));
        credit = round(credit - applied);
        const days = age(t.date);
        buckets[days < 30 ? 0 : days < 60 ? 1 : days < 90 ? 2 : 3] += round(due - applied);
      });
      if (credit > 0) buckets[0] -= credit;
      return { id: c.id, kind, row: [c.kind, c.name, c.company || "", ...buckets.map(round), round(buckets.reduce((n, v) => n + v, 0))] };
    }).filter(({ row }) => row[7] !== 0 && matches(row[0], row[1], row[2]));
    return { columns: ["Type", "Contact", "Company", "Current", "30–59 days", "60–89 days", "90+ days", "Total outstanding"], contactIds: contactRows.map(entry => entry.id), contactKinds: contactRows.map(entry => entry.kind), rows: contactRows.map(entry => entry.row) };
  }
  if (report === "Yearly summary") {
    const years = new Set<string>();
    [...s.invoices, ...s.purchases, ...s.expenses, ...s.payments].forEach(r => years.add(r.date.slice(0, 4)));
    (s.productionRuns || []).forEach(run => years.add(run.date.slice(0, 4)));
    const rows = [...years].sort().map(year => {
      const sales = s.invoices.filter(t => isPosted(t) && t.date.startsWith(year)).reduce((n, t) => n + total(t), 0);
      const purchases = s.purchases.filter(t => isPosted(t) && t.date.startsWith(year)).reduce((n, t) => n + total(t), 0);
      const expenses = s.expenses.filter(e => e.date.startsWith(year)).reduce((n, e) => n + e.amount, 0);
      const receipts = s.payments.filter(p => p.date.startsWith(year) && p.kind === "Customer").reduce((n, p) => n + p.amount, 0);
      const payments = s.payments.filter(p => p.date.startsWith(year) && p.kind === "Supplier").reduce((n, p) => n + p.amount, 0);
      const summary: unknown[] = [year, round(sales), round(purchases), round(expenses), round(receipts), round(payments), round(receipts - payments)];
      if (manufacturer) {
        const runs = (s.productionRuns || []).filter(run => run.date.startsWith(year));
        summary.push(runs.length, round(runs.reduce((sum, run) => sum + run.materialCost, 0)));
      }
      return summary;
    }).filter(row => matches(row[0]));
    return { columns: ["Year", "Sales", "Purchases", "Expenses", "Customer receipts", "Supplier payments", "Net cash movement", ...(manufacturer ? ["Production runs", "Material cost transferred"] : [])], rows };
  }
  if (report === "Trial balance") {
    const rows = chartAccounts(s).map(a => { const balance = journalAccountBalance(s, a, to || today()); return [a.code, a.name, a.type, balance > 0 ? balance : 0, balance < 0 ? -balance : 0]; }).filter(r => Number(r[3]) || Number(r[4]));
    return { columns: ["Code", "Account", "Type", "Debit", "Credit"], rows };
  }
  if (report === "Income statement") {
    const p = profit(s, from, to);
    return { columns: ["Measure", "Amount (PKR)"], rows: [["Revenue", p.revenue], ["Cost of goods sold", p.cogs], ["Operating expenses", p.expenses], ["Damaged stock", p.damage], ["Net income", p.net]] };
  }
  if (report === "Profit & Loss Report" || report === "Profit summary") {
    const p = profit(s, from, to);
    return { columns: ["Measure", "Amount (PKR)"], rows: [["Sales revenue", p.revenue], ["Other income", p.otherIncome], ["Cost of goods sold", p.cogs], ["Operating expenses", p.expenses], ["Other expenses", p.otherExpenses], ["Damaged stock", p.damage], ["Net income", p.net]] };
  }
  if (report === "Cash Flow / Fund Movement Report") {
    const through = to || today();
    const cash = cashStatement(s, from, through);
    const bankAccounts = (s.financialAccounts || []).map(account => ({ account, statement: bankStatement(s, account, from, through) }));
    const movements = accounting.filter(row => inRange(row.date));
    const unassignedMovements = movements.filter(row => !row.financialAccountId && row.bank !== 0);
    const unassignedClosing = bankBalanceSummary(s, through).unassigned;
    const unassignedReceipts = round(unassignedMovements.reduce((sum, row) => sum + Math.max(0, row.bank), 0));
    const unassignedPayments = round(unassignedMovements.reduce((sum, row) => sum + Math.max(0, -row.bank), 0));
    const unassignedOpening = round(unassignedClosing - unassignedReceipts + unassignedPayments);
    const rowValues = (label: string, cashValue: number, bankValues: number[], unassignedValue: number) => [label, round(cashValue), ...bankValues.map(round), round(unassignedValue)];
    const expenses = movements.filter(row => row.type === "Expense");
    const withdrawals = movements.filter(row => row.type === "Partner withdrawal");
    const cashExpenses = round(-expenses.reduce((sum, row) => sum + Math.min(0, row.cash), 0));
    const cashWithdrawals = round(-withdrawals.reduce((sum, row) => sum + Math.min(0, row.cash), 0));
    const accountExpense = (id: string) => round(-expenses.filter(row => row.financialAccountId === id).reduce((sum, row) => sum + Math.min(0, row.bank), 0));
    const accountWithdrawal = (id: string) => round(-withdrawals.filter(row => row.financialAccountId === id).reduce((sum, row) => sum + Math.min(0, row.bank), 0));
    const unassignedExpenses = round(-expenses.filter(row => !row.financialAccountId).reduce((sum, row) => sum + Math.min(0, row.bank), 0));
    const unassignedWithdrawals = round(-withdrawals.filter(row => !row.financialAccountId).reduce((sum, row) => sum + Math.min(0, row.bank), 0));
    const rows = [
      rowValues("Opening balances", cash.opening + cash.openingAdjustment, bankAccounts.map(({ statement }) => statement.opening + statement.openingAdjustment), unassignedOpening),
      rowValues("Money received", cash.receipts, bankAccounts.map(({ statement }) => statement.receipts), unassignedReceipts),
      rowValues("Business expenses paid", cashExpenses, bankAccounts.map(({ account }) => accountExpense(account.id)), unassignedExpenses),
      rowValues("Investor withdrawals", cashWithdrawals, bankAccounts.map(({ account }) => accountWithdrawal(account.id)), unassignedWithdrawals),
      rowValues("Other payments and fund movements", round(cash.payments - cashExpenses - cashWithdrawals), bankAccounts.map(({ account, statement }) => round(statement.payments - accountExpense(account.id) - accountWithdrawal(account.id))), round(unassignedPayments - unassignedExpenses - unassignedWithdrawals)),
      rowValues("Closing balances", cash.closing, bankAccounts.map(({ statement }) => statement.closing), unassignedClosing),
    ].filter(row => matches(row[0]));
    return {
      columns: ["Movement", "Cash in drawer", ...bankAccounts.map(({ account }) => `${account.name} (${account.type})`), "Unassigned bank / wallet"],
      rows,
    };
  }
  if (report === "Balance sheet") {
    const rows = chartAccounts(s).filter(a => ["Asset", "Liability", "Equity"].includes(a.type)).map(a => {
      const ledgerBalance = journalAccountBalance(s, a, to || today());
      const balance = a.name === "Cash" && a.type === "Asset" ? cashStatement(s, "", to || today()).closing : ledgerBalance;
      const naturalBalance = a.nature === "Credit" ? -balance : balance;
      return [a.code, a.name, a.type, naturalBalance];
    }).filter(r => Number(r[3]));
    return { columns: ["Code", "Account", "Type", "Balance"], rows };
  }
  if (report === "Unposted bills") {
    const bills = [...asOf.invoices.map(trade => ({ trade, kind: "Customer" as const })), ...asOf.purchases.map(trade => ({ trade, kind: "Supplier" as const }))]
      .filter(({ trade }) => trade.status === "draft" && inRange(trade.date) && matches(trade.number, cName(trade.contactId, trade.number.startsWith("PUR"), trade), trade.walkInName, trade.walkInCompany, trade.walkInPhone));
    return { columns: ["Reference", "Date", "Type", "Contact", "Total"], contactIds: bills.map(({ trade }) => trade.contactId), contactKinds: bills.map(({ kind }) => kind), rows: bills.map(({ trade, kind }) => [trade.number, trade.date, kind === "Supplier" ? "Purchase" : "Sale", cName(trade.contactId, kind === "Supplier", trade), total(trade)]) };
  }
  if (report === "Cash-in-hand report" || report === "Cash-flow report") {
    const statement = report === "Cash-in-hand report" ? cashStatement(s, from, to || today()) : cashFlow(s, from, to || today());
    return { columns: ["Measure", "Amount (PKR)"], rows: [["Opening balance", statement.opening], ["Opening adjustments", statement.openingAdjustment], ["Receipts", statement.receipts], ["Payments", statement.payments], ["Net movement", round(statement.receipts - statement.payments)], ["Closing balance", statement.closing]] };
  }
  if (report === "Bank-balance report") return {
    columns: ["Account", "Type", "Opening", "Opening adjustments", "Receipts", "Sales receipts", "Payments", "Closing"],
    rows: (s.financialAccounts || []).filter(a => matches(a.name, a.type)).map(a => {
      const through = to || today();
      const b = bankStatement(s, a, from, through);
      const ledger = chartAccounts(s).find(account => account.id === a.ledgerAccountId);
      const salesReceipts = round(financialRows(s)
        .filter(row => row.financialAccountId === a.id && row.bank > 0)
        .filter(row => (!ledger?.openingDate || row.date >= ledger.openingDate) && periodMatch(row.date, from, through))
        .filter(row => row.type === "Sale" || row.type === "Customer payment")
        .reduce((sum, row) => sum + row.bank, 0));
      return [a.name, a.type, b.opening, b.openingAdjustment, b.receipts, salesReceipts, b.payments, b.closing];
    }),
  };
  if (report === "Inventory report")
    return {
      columns: [
        "SKU",
        "Product",
        "Category",
        "Colour",
        "GSM",
        "Packing",
        "Store",
        "Size",
        "Stock",
        "Cost price",
        "Selling price",
        "Inventory value",
        "Low-stock threshold",
        "Maximum-stock threshold",
      ],
      ...(() => {
        const products = s.products
          .filter((p) => (!reportProduct || p.id === reportProduct) && matches(p.name, p.sku, p.category));
        return {
          productIds: products.map(product => product.id),
          rows: products.map((p) => [
          p.sku,
          p.name,
          p.category,
          p.color || "",
          p.gsm ?? "",
          p.packing || "",
          p.store || "",
          p.size || "",
          stock(s, p.id),
          p.cost,
          p.price,
          round(stock(s, p.id) * p.cost),
          p.low,
          p.maximum ?? "",
          ]),
        };
      })(),
    };
  if (report === "Damage report") {
    const damageEntries = s.returns
      .filter(entry => entry.kind === "Damaged stock" && inRange(entry.date))
      .filter(entry => !reportProduct || entry.productId === reportProduct)
      .filter(entry => matches(entry.number, entry.date, pName(entry.productId), entry.reason))
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0) || String(b.number || b.id).localeCompare(String(a.number || a.id), undefined, { numeric: true }));
    return {
      productIds: damageEntries.map(entry => entry.productId),
      columns: ["Damage", "Date", "Product", "Quantity", "Unit", "Recorded unit cost", "Damage value", "Reason"],
      rows: damageEntries.map(entry => [
        entry.number || "—",
        entry.date,
        pName(entry.productId),
        entry.qty,
        s.products.find(product => product.id === entry.productId)?.unit || "piece",
        entry.cost,
        round(entry.qty * entry.cost),
        entry.reason,
      ]),
    };
  }
  if (report === "Production ledger" || report === "Production report") {
    const rows = (s.productionRuns || []).filter(run => inRange(run.date) && (!reportProduct || run.outputProductId === reportProduct || run.ingredients.some(item => item.productId === reportProduct)) && matches(run.reference, run.recipeName, run.actorName, pName(run.outputProductId), ...run.ingredients.map(item => pName(item.productId))))
      .slice().sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference))
      .flatMap(run => [
        [run.date, run.reference, "Finished goods produced", pName(run.outputProductId), run.outputQuantity, s.products.find(product => product.id === run.outputProductId)?.unit || "piece", run.outputUnitCost, run.materialCost, run.recipeName, run.actorName],
        ...run.ingredients.filter(item => !reportProduct || item.productId === reportProduct).map(item => [run.date, run.reference, "Raw material consumed", pName(item.productId), -item.quantity, s.products.find(product => product.id === item.productId)?.unit || "piece", item.unitCost, -round(item.quantity * item.unitCost), run.recipeName, run.actorName]),
      ].filter(row => !reportProduct || row[3] === pName(reportProduct)));
    return { columns: ["Date", "Reference", "Movement", "Product", "Quantity", "UOM", "Unit cost", "Inventory value", "Recipe", "Recorded by"], rows };
  }
  if (report === "Stock movement report")
    return (() => {
      const balances = new Map<string, number>();
      const rows = [...s.movements]
        .filter(m => !to || m.date <= to)
        .filter(m => !reportProduct || m.productId === reportProduct)
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
        .flatMap(m => {
          const balance = roundQty((balances.get(m.productId) || 0) + m.qty);
          balances.set(m.productId, balance);
          return inRange(m.date) && matches(pName(m.productId), m.reference, m.reason) ? [[m.date, pName(m.productId), m.type, m.qty, balance, m.reference, m.reason]] : [];
        });
      return {
      columns: [
        "Date",
        "Product",
        "Type",
        "Quantity change",
        "Running balance",
        "Reference",
        "Reason",
      ],
      rows,
    }; })();
  if (report === "Stock aging report") {
    const through = to || today();
    const rows = s.products.filter(p => (!reportProduct || p.id === reportProduct) && matches(p.name, p.sku, p.category)).map(p => {
      const movements = s.movements.filter(m => m.productId === p.id && m.date <= through)
        .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0));
      const qty = roundQty(movements.reduce((sum, movement) => sum + movement.qty, 0));
      let remaining = qty;
      let oldest = "";
      for (const movement of movements.slice().reverse()) {
        if (remaining <= 0) break;
        if (movement.qty <= 0) continue;
        oldest = movement.date;
        remaining = roundQty(remaining - movement.qty);
      }
      const days = oldest ? Math.max(0, Math.floor((Date.parse(`${through}T12:00:00Z`) - Date.parse(`${oldest}T12:00:00Z`)) / 86400000)) : 0;
      const purchases = s.purchases.filter(trade => isPosted(trade) && trade.date <= through)
        .flatMap(trade => trade.lines.filter(line => line.productId === p.id && line.qty > 0).map(line => ({ qty: line.qty, cost: line.cost ?? line.price })));
      const purchasedQty = purchases.reduce((sum, item) => sum + item.qty, 0);
      const historicalCost = purchasedQty > 0 ? round(purchases.reduce((sum, item) => sum + item.qty * item.cost, 0) / purchasedQty) : p.cost;
      return [p.sku, p.name, qty, oldest || "—", days, round(qty * historicalCost)];
    }).filter(row => Number(row[2]) > 0);
    return { columns: ["SKU", "Product", "Stock at cutoff", "Oldest receipt", "Age (days)", "Stock value"], rows };
  }
  if (report === "Daily cash sheet") {
    const firstDate = from || to || today();
    const lastDate = to || from || today();
    const rows: unknown[][] = [];
    for (let cursor = Date.parse(`${firstDate}T12:00:00Z`), end = Date.parse(`${lastDate}T12:00:00Z`); cursor <= end; cursor += 86400000) {
      const date = new Date(cursor).toISOString().slice(0, 10);
      const statement = cashStatement(s, date, date);
      const close = (s.dailyCloses || []).find(c => c.date === date && c.status === "closed");
      rows.push([date, statement.opening, statement.receipts, statement.payments, statement.closing, close?.counted ?? "—", close?.variance ?? "—"]);
    }
    return { columns: ["Date", "Opening cash", "Receipts", "Payments", "Expected closing", "Counted cash", "Variance"], rows };
  }
  if (report === "Expense report")
    return {
      columns: [
        "Date",
        "Category",
        "Account head",
        "Amount",
        "Method",
        "Notes",
      ],
      rows: s.expenses
        .filter((e) => inRange(e.date) && (reportCategory === "All categories" || e.category === reportCategory) && matches(e.category, e.head, e.notes))
        .map((e) => [e.date, e.category, e.head, e.amount, e.method, e.notes]),
    };
  if (report === "Profit summary") {
    const p = profit(s, from, to);
    return {
      columns: ["Measure", "Amount (PKR)"],
      rows: [
        ["Net sales excluding tax", p.revenue],
        ["Other income", p.otherIncome],
        ["Cost of goods sold", p.cogs],
        ["Expenses", p.expenses],
        ["Other expenses", p.otherExpenses],
        ["Damaged stock cost", p.damage],
        ["Net profit", p.net],
      ],
    };
  }
  if (report === "Customer ledger" || report === "Supplier ledger") {
    const supplier = report === "Supplier ledger";
    const trades = supplier ? s.purchases : s.invoices;
    const kind = supplier ? "Supplier" : "Customer";
    const entries: {
      date: string;
      ref: string;
      name: string;
      type: string;
      charge: number;
      payment: number;
      id: string;
      order: number;
    }[] = [];
    trades
      .map(t => (s.corrections || []).find(c => c.tradeId === t.id)?.before || t)
      .filter(isPosted)
      .filter(
        (t) => t.contactId && (!reportContact || t.contactId === reportContact),
      )
      .forEach((t) => {
        entries.push({
          date: t.date,
          ref: t.number,
          name: cName(t.contactId, supplier, t),
          type: supplier ? "Purchase" : "Bill",
          charge: total(t),
          payment: t.paid,
          id: t.contactId,
          order: t.createdAt || 0,
        });
        s.returns
          .filter((r) => r.tradeId === t.id)
          .forEach((r) =>
            entries.push({
              date: r.date,
              ref: t.number,
              name: cName(t.contactId, supplier, t),
              type: r.kind,
              charge: -r.amount,
              payment: 0,
              id: t.contactId,
              order: r.createdAt || 0,
            }),
          );
      });
    (s.corrections || []).filter(c => c.kind === (supplier ? "Purchase" : "Sale") && (!reportContact || c.after.contactId === reportContact)).forEach(c => entries.push({ date: c.date, ref: c.after.number, name: cName(c.after.contactId, supplier, c.after), type: c.after.status === "void" ? "Bill reversal" : "Bill correction", charge: (isPosted(c.after) ? total(c.after) : 0) - total(c.before), payment: (isPosted(c.after) ? c.after.paid : 0) - c.before.paid, id: c.after.contactId, order: Date.parse(c.occurredAt) }));
    s.payments.filter(p => p.kind === kind && (!reportContact || p.contactId === reportContact)).forEach(p => {
      const settlements = p.method === "Cheque" ? chequeSettlements(s, p) : [{ date: p.date, amount: p.amount, status: "paid" }];
      settlements.forEach(e => entries.push({ date: e.date, ref: p.accountLevel ? "Supplier account payment" : trades.find(t => t.id === p.tradeId)?.number || "", name: cName(p.contactId, supplier, trades.find(t => t.id === p.tradeId)), type: e.status === "bounced" ? "Cheque bounce" : p.accountLevel ? "Supplier account payment" : p.advance && !p.tradeId ? "Unapplied advance" : "Payment", charge: 0, payment: e.amount, id: p.contactId, order: p.createdAt || 0 }));
    });
    if (supplier) (s.crossCheques || []).filter(c => c.destinationKind === "Supplier" && (!reportContact || c.destinationId === reportContact)).forEach(c => {
      const source = s.payments.find(p => p.id === c.sourcePaymentId);
      if (!source) return;
      chequeSettlements(s, source).forEach(e => {
        if (e.status === "cleared" || e.status === "bounced") entries.push({ date: e.date, ref: source.chequeNumber || "", name: c.destinationName, type: "Forwarded customer cheque", charge: 0, payment: e.amount, id: c.destinationId, order: source.createdAt || 0 });
      });
    });
    const balances = new Map<string, number>();
    const rows: unknown[][] = [];
    entries
      .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)
      .forEach((e) => {
        const b = round((balances.get(e.id) || 0) + e.charge - e.payment);
        balances.set(e.id, b);
        if (inRange(e.date) && matches(e.name, e.ref, e.type))
          rows.push([e.date, e.name, e.ref, e.type, e.charge, e.payment, b]);
      });
    const periodEntries = entries.filter(entry => inRange(entry.date) && matches(entry.date, entry.ref, entry.name, entry.type));
    const business = round(periodEntries.reduce((sum, entry) => sum + entry.charge, 0));
    const paymentTotal = round(periodEntries.reduce((sum, entry) => sum + entry.payment, 0));
    const openingBalance = reportContact ? s[kind === "Customer" ? "customers" : "suppliers"].find(c => c.id === reportContact)?.openingBalance || 0 : 0;
    const outstanding = round(entries.filter(entry => entry.id === reportContact && (!to || entry.date <= to)).reduce((sum, entry) => sum + entry.charge - entry.payment, 0));
    return {
      contactSummary: { business, payments: paymentTotal, outstanding: reportContact ? outstanding : round(business + openingBalance - paymentTotal) },
      columns: [
        "Date",
        supplier ? "Supplier" : "Customer",
        "Reference",
        "Type",
        "Charge / credit",
        "Payment",
        "Running balance",
      ],
      rows,
    };
  }
  if (report === "Accounts Head report")
    return {
      columns: [
        "Account head",
        "Transaction count",
        "Net transaction amount",
        "Voucher debits",
        "Voucher credits",
        "Cash movement",
        "Bank movement",
      ],
      rows: Array.from(new Set([...s.heads, ...accounting.map(row => row.head)]))
        .filter((h) => matches(h))
        .map((h) => {
          const rows = accounting.filter(
            (r) => r.head === h && inRange(r.date),
          );
          return [
            h,
            rows.length,
            round(rows.reduce((n, r) => n + r.amount, 0)),
            round(rows.reduce((n, r) => n + (r.debit || 0), 0)),
            round(rows.reduce((n, r) => n + (r.credit || 0), 0)),
            round(rows.reduce((n, r) => n + r.cash, 0)),
            round(rows.reduce((n, r) => n + r.bank, 0)),
          ];
        }),
    };
  return {
    columns: [
      "Date",
      "Reference",
      "Type",
      "Account head",
      "Method",
      "Amount",
      "Voucher debit",
      "Voucher credit",
      "Cash movement",
      "Bank movement",
    ],
    rows: accounting
      .filter((r) => inRange(r.date) && matches(r.reference, r.type, r.head))
      .map((r) => [
        r.date,
        r.reference,
        r.type,
        r.head,
        r.method,
        r.amount,
        r.debit ?? "",
        r.credit ?? "",
        r.cash,
        r.bank,
      ]),
  };
}
