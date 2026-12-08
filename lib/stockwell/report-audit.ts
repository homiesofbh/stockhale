import { bankBalanceSummary } from "./bank-vouchers";
import { cashStatement } from "./operations";
import { financialRows, periodMatch, round, roundQty, type Store } from "./model";
import { createReportData, reportNames } from "./reports";

export type ReportAuditIssue = { report: string; detail: string };
export type ReportAuditResult = {
  status: "passed" | "issues";
  counts: Record<string, number>;
  issues: ReportAuditIssue[];
};

/** Read-only structural and financial checks for every standard report and date range. */
export function auditReportTables(store: Store, through: string): ReportAuditResult {
  const issues: ReportAuditIssue[] = [];
  const counts: Record<string, number> = {};
  const date = new Date(`${through}T12:00:00Z`);
  const previousStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
  const previousEnd = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 0)).toISOString().slice(0, 10);
  const monthStart = `${through.slice(0, 7)}-01`;
  const ranges = [
    { from: "", to: through },
    { from: monthStart, to: through },
    { from: previousStart, to: previousEnd },
  ];

  for (const name of reportNames) {
    for (const range of ranges) {
      const label = `${name} (${range.from || "all time"} to ${range.to})`;
      try {
        const data = createReportData(store, {
          report: name,
          ...range,
          query: "",
          status: "All",
          paymentMethod: "All",
          reportContact: "",
        });
        const equal = (detail: string, actual: number, expected: number) => {
          if (!Number.isFinite(actual) || !Number.isFinite(expected) || Math.abs(actual - expected) > 0.009) {
            issues.push({ report: label, detail: `${detail}: expected ${expected}, got ${actual}` });
          }
        };
        const sumColumn = (column: string) => {
          const index = data.columns.indexOf(column);
          return index < 0 ? undefined : round(data.rows.reduce((sum, row) => sum + Number(row[index] || 0), 0));
        };
        counts[label] = data.rows.length;
        for (const row of data.rows) {
          if (row.length !== data.columns.length) issues.push({ report: label, detail: "Row width does not match column headings" });
          if (row.some(value => typeof value === "number" && !Number.isFinite(value))) issues.push({ report: label, detail: "Non-finite numeric value" });
        }
        for (const key of ["productIds", "customerIds", "supplierIds", "contactIds", "contactKinds"] as const) {
          if (data[key] && data[key]!.length !== data.rows.length) issues.push({ report: label, detail: `${key} does not match the displayed rows` });
        }
        if (name === "Trial balance") {
          equal("Debit/credit difference", Number(sumColumn("Debit")) - Number(sumColumn("Credit")), 0);
        }
        if (name === "Balance sheet") {
          const typeIndex = data.columns.indexOf("Type");
          const balanceIndex = data.columns.indexOf("Balance");
          if (typeIndex >= 0 && balanceIndex >= 0) {
            const sum = (type: string) => round(data.rows.filter(row => row[typeIndex] === type).reduce((n, row) => n + Number(row[balanceIndex] || 0), 0));
            equal("Assets minus liabilities and equity", sum("Asset") - sum("Liability") - sum("Equity"), 0);
          }
        }
        if (name === "Expense report") {
          const expected = round(store.expenses.filter(expense => periodMatch(expense.date, range.from, range.to)).reduce((sum, expense) => sum + expense.amount, 0));
          const actual = sumColumn("Amount");
          if (actual !== undefined) equal("Expense total", actual, expected);
        }
        if (name === "Bank-balance report") {
          const actual = sumColumn("Closing");
          const expected = bankBalanceSummary(store, range.to).total;
          if (actual !== undefined) equal("Bank closing total", actual, expected);
        }
        if (name === "Cash-in-hand report") {
          const actual = data.rows.find(row => row[0] === "Closing balance")?.[1];
          if (actual !== undefined) equal("Cash closing", Number(actual), cashStatement(store, range.from, range.to).closing);
        }
        if (name === "Stock aging report") {
          const productIndex = data.columns.indexOf("Product");
          const quantityIndex = data.columns.indexOf("Stock at cutoff");
          for (const row of data.rows) {
            const product = store.products.find(item => item.name === row[productIndex] || item.sku === row[0]);
            if (!product || quantityIndex < 0) continue;
            const expected = roundQty(store.movements.filter(movement => movement.productId === product.id && movement.date <= range.to).reduce((sum, movement) => sum + movement.qty, 0));
            equal(`Stock quantity ${product.id}`, Number(row[quantityIndex]), expected);
          }
        }
        if (name === "Daily cash sheet") {
          const column = (key: string) => data.columns.indexOf(key);
          const opening = column("Opening cash"), receipts = column("Receipts"), payments = column("Payments"), closing = column("Expected closing");
          if ([opening, receipts, payments, closing].every(index => index >= 0)) {
            for (const row of data.rows) equal(`Daily cash ${row[0]}`, Number(row[closing]), round(Number(row[opening]) + Number(row[receipts]) - Number(row[payments])));
          }
        }
        if (name === "Partner capital report") {
          const columns = data.columns;
          const opening = columns.indexOf("Opening capital"), contributions = columns.indexOf("Contributions"), drawings = columns.indexOf("Drawings / withdrawals"), closing = columns.indexOf("Closing capital");
          if ([opening, contributions, drawings, closing].every(index => index >= 0)) {
            for (const row of data.rows.filter(item => item[0] !== "TOTAL")) equal(`Partner closing ${row[0]}`, Number(row[closing]), round(Number(row[opening]) + Number(row[contributions]) - Number(row[drawings])));
          }
        }
        if (name === "Accounts Head report") {
          const cash = sumColumn("Cash movement");
          if (cash !== undefined) {
            const expected = round(financialRows(store).filter(row => periodMatch(row.date, range.from, range.to)).reduce((sum, row) => sum + row.cash, 0));
            equal("Account-head cash movement", cash, expected);
          }
        }
      } catch (error) {
        issues.push({ report: label, detail: `Report generation failed: ${error instanceof Error ? error.message : "unknown error"}` });
      }
    }
  }
  return { status: issues.length ? "issues" : "passed", counts, issues };
}
