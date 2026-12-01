type Collection = "invoices" | "purchases" | "expenses" | "returns" | "productionRuns" | "recipes" | "bankVouchers" | "dailyCloses" | "products" | "customers" | "suppliers" | "movements" | "employees" | "holidays";
type Target = { collection: Collection; id: string; label: string; module: string };
export type RecordTarget = Target & { action: "added" | "updated" };
export type ChangedRecordIdentity = { collection: string; id: string; action: "added" | "updated"; label: string };
const routes: Record<string, Partial<Record<Collection, string>>> = {
  Sales: { invoices: "Sales" }, Billing: { invoices: "Sales" }, Purchases: { purchases: "Purchases" },
  Expenses: { expenses: "Expenses" }, "Returns & Damage": { returns: "Returns & Damage" },
  Production: { productionRuns: "Production", recipes: "Production" }, Payments: { bankVouchers: "Payments" },
  Closing: { dailyCloses: "Closing" }, Inventory: { products: "Inventory", movements: "Inventory" },
  Customers: { customers: "Customers" }, Suppliers: { suppliers: "Suppliers" },
  Employees: { employees: "Employees", holidays: "Employees" },
};
const labels: Partial<Record<Collection, string>> = { invoices: "sale", purchases: "purchase", expenses: "expense", returns: "return", productionRuns: "production run", recipes: "recipe", bankVouchers: "bank voucher", dailyCloses: "daily close", products: "product", customers: "customer", suppliers: "supplier", movements: "stock movement", employees: "employee", holidays: "holiday" };
const activityLabels: Record<string, string> = {
  ...labels,
  payments: "payment", financialAccounts: "financial account", journals: "journal entry",
  corrections: "correction", walkInLinks: "walk-in link", chequeEvents: "cheque event",
  crossCheques: "cross-cheque", partners: "partner", accounts: "account",
};

export function getChangedRecordIdentities(records: string): ChangedRecordIdentity[] {
  // Audit records use `collection: action id (JSON)` segments. Split on semicolons
  // only outside quoted strings and JSON parentheses to avoid matching user text.
  const segments: string[] = [];
  let start = 0, depth = 0, quoted = false, escaped = false;
  for (let i = 0; i < records.length; i++) {
    const char = records[i];
    if (quoted) { if (escaped) escaped = false; else if (char === "\\") escaped = true; else if (char === '"') quoted = false; continue; }
    if (char === '"') quoted = true;
    else if (char === "(") depth++;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (char === ";" && depth === 0) { segments.push(records.slice(start, i)); start = i + 1; }
  }
  segments.push(records.slice(start));
  const targets: ChangedRecordIdentity[] = [];
  for (const segment of segments) {
    const colon = segment.indexOf(":");
    if (colon <= 0) continue;
    const collection = segment.slice(0, colon).trim();
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(collection)) continue;
    let remaining = segment.slice(colon + 1).trim();
    while (remaining) {
      const match = remaining.match(/^(added|updated)\s+([^\s,(]+)\s+\(/);
      if (!match) break;
      let depth = 1, quoted = false, escaped = false, end = match[0].length;
      for (; end < remaining.length; end++) {
        const char = remaining[end];
        if (quoted) { if (escaped) escaped = false; else if (char === "\\") escaped = true; else if (char === '"') quoted = false; continue; }
        if (char === '"') quoted = true;
        else if (char === "(") depth++;
        else if (char === ")" && --depth === 0) break;
      }
      if (depth !== 0) break;
      targets.push({ collection, id: match[2], action: match[1] as ChangedRecordIdentity["action"], label: activityLabels[collection] || "record" });
      remaining = remaining.slice(end + 1).trimStart();
      if (remaining.startsWith(",")) remaining = remaining.slice(1).trimStart();
      else break;
    }
  }
  return targets;
}

export function getRecordTargets(records: string, module: string): RecordTarget[] {
  const route = routes[module];
  if (!route) return [];
  return getChangedRecordIdentities(records).flatMap(target => {
    const collection = target.collection as Collection;
    const targetModule = route[collection];
    return targetModule ? [{ ...target, collection, module: targetModule }] : [];
  });
}

export function getFirstRecordTarget(records: string, module: string): Target | null {
  const first = getRecordTargets(records, module)[0];
  if (!first) return null;
  const { action: _action, ...target } = first;
  return target;
}
