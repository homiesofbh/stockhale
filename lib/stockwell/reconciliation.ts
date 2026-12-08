import { validateAccounts } from "./accounts";
import { bankBalanceSummary } from "./bank-vouchers";
import { cashStatement } from "./operations";
import { financialRows, round, roundQty, stock, type Store } from "./model";
import { auditReportTables } from "./report-audit";
import { validateJournals } from "./journals";
import { validateBanks } from "./bank-vouchers";

export type ReconciliationIssue = { check: string; record?: string; detail: string };

/** Read-only integrity audit for one normalized StockHale workspace snapshot. */
export function reconcileWorkspace(store: Store, through: string) {
  const issues: ReconciliationIssue[] = [];
  const flag = (check: string, detail: string, record?: string) => issues.push({ check, detail, record });
  const equal = (check: string, actual: number, expected: number) => {
    if (!Number.isFinite(actual) || !Number.isFinite(expected) || Math.abs(actual - expected) > 0.009)
      flag(check, `Expected ${expected}, got ${actual}`);
  };
  const counts: Record<string, number> = {};
  for (const [name, records] of Object.entries(store)) {
    if (!Array.isArray(records)) continue;
    counts[name] = records.length;
    const ids = new Set<string>(), numbers = new Set<string>();
    for (const value of records) {
      if (!value || typeof value !== "object") continue;
      const record = value as Record<string, unknown>;
      if (typeof record.id === "string") {
        if (ids.has(record.id)) flag("duplicate-id", `Duplicate id in ${name}`, record.id);
        ids.add(record.id);
      }
      if (typeof record.number === "string" && record.number) {
        if (numbers.has(record.number)) flag("duplicate-number", `Duplicate number in ${name}`, record.number);
        numbers.add(record.number);
      }
      for (const key of ["amount", "qty", "cost", "price", "paid", "discount", "tax"])
        if (key in record && (typeof record[key] !== "number" || !Number.isFinite(record[key])))
          flag("invalid-number", `${name}.${key} must be finite`, typeof record.id === "string" ? record.id : undefined);
    }
  }
  for (const [name, validate] of [["accounts", validateAccounts], ["journals", validateJournals], ["banks", validateBanks]] as const) {
    try { validate(store); } catch (error) { flag(`${name}-validation`, error instanceof Error ? error.message : "Invalid records"); }
  }
  for (const movement of store.movements) {
    if (!store.products.some(product => product.id === movement.productId)) flag("orphan-movement", "Product does not exist", movement.id);
  }
  for (const product of store.products) {
    const expected = roundQty(store.movements.filter(movement => movement.productId === product.id && movement.date <= through).reduce((sum, movement) => sum + movement.qty, 0));
    equal(`stock-quantity:${product.id}`, stock(store, product.id), expected);
    if (expected < 0) flag("negative-stock", `Stock is ${expected}`, product.id);
  }
  for (const journal of store.journals || []) {
    if (journal.status !== "posted") continue;
    const debit = journal.lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = journal.lines.reduce((sum, line) => sum + line.credit, 0);
    if (!Number.isFinite(debit) || !Number.isFinite(credit) || Math.round(debit * 100) !== Math.round(credit * 100))
      flag("unbalanced-journal", `Debit ${debit}, credit ${credit}`, journal.id);
  }
  const rows = financialRows(store).filter(row => row.date <= through);
  equal("cash-ledger-statement", cashStatement(store, "", through).closing, round(rows.reduce((sum, row) => sum + row.cash, 0)));
  const banks = bankBalanceSummary(store, through);
  equal("bank-breakdown", banks.total, round(banks.balances.reduce((sum, bank) => sum + bank.balance, banks.unassigned)));
  const reports = auditReportTables(store, through);
  for (const issue of reports.issues) flag("report-audit", `${issue.report}: ${issue.detail}`);
  return { through, status: issues.length ? "issues" : "passed", counts, reportCounts: reports.counts, issues };
}
