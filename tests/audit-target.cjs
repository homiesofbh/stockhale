const test = require("node:test");
const assert = require("node:assert/strict");
const { getChangedRecordIdentities, getFirstRecordTarget, getRecordTargets } = require(process.env.STOCKWELL_AUDIT_TARGET);
const { activityRecordSummary } = require(process.env.STOCKWELL_NOTIFICATION_FORMAT);
const m = require(process.env.STOCKWELL_MODEL);

test("activity targets prefer the module's primary record over related stock changes", () => {
  const records = 'products: updated material-1 (cost: 10 → 12); movements: added movement-1 ({"id":"movement-1"}); purchases: added purchase-1 ({"id":"purchase-1"})';
  assert.deepEqual(getFirstRecordTarget(records, "Purchases"), {
    collection: "purchases", id: "purchase-1", label: "purchase", module: "Purchases",
  });
});

test("activity parser ignores delimiter-like text inside serialized record values", () => {
  const records = 'products: updated product-1 (name: "x; productionRuns: added forged-run" → "x"); productionRuns: added real-run ({"id":"real-run"})';
  assert.deepEqual(getFirstRecordTarget(records, "Production"), {
    collection: "productionRuns", id: "real-run", label: "production run", module: "Production",
  });
});

test("activity targets expose every changed record and ignore fake actions inside field text", () => {
  const records = 'invoices: added invoice-1 ({"id":"invoice-1","notes":"x, updated forged (bad); products: added fake"}), updated invoice-2 (notes: "added forged" → "changed"); products: updated product-1 (name: "a" → "b")';
  assert.deepEqual(getRecordTargets(records, "Billing").map(({ collection, id, action }) => ({ collection, id, action })), [
    { collection: "invoices", id: "invoice-1", action: "added" },
    { collection: "invoices", id: "invoice-2", action: "updated" },
  ]);
});

test("activity identities include saved records without direct navigation routes", () => {
  const records = 'payments: added payment-1 ({"id":"payment-1","amount":25}); journals: updated journal-1 ({"id":"journal-1"}); customers: added customer-1 ({"id":"customer-1"})';
  assert.deepEqual(getChangedRecordIdentities(records).map(({ collection, id, label }) => ({ collection, id, label })), [
    { collection: "payments", id: "payment-1", label: "payment" },
    { collection: "journals", id: "journal-1", label: "journal entry" },
    { collection: "customers", id: "customer-1", label: "customer" },
  ]);
  assert.deepEqual(getRecordTargets(records, "Payments").map(target => target.id), []);
});

test("activity summaries show saved party and amount context", () => {
  let store = m.saveProduct(m.emptyStore(), { id: "activity-product", name: "Paper", sku: "P1", barcode: "", category: "General", cost: 5, price: 10, low: 0 }, 20);
  store.customers.push({ id: "activity-customer", name: "Ayesha", phone: "", email: "", address: "" });
  store = m.recordTrade(store, "Sale", { id: "activity-sale", date: m.today(), contactId: "activity-customer", lines: [{ productId: "activity-product", qty: 2, price: 10, cost: 5 }], discount: 0, tax: 0, paid: 5, method: "Cash", head: "Sales" });
  const summary = activityRecordSummary(store.invoices[0], store);
  assert.match(summary, /Customer: Ayesha/);
  assert.match(summary, /Total:/);
  assert.match(summary, /Paid:/);
  assert.match(summary, /Due:/);
});

test("activity targets cover each openable collection and route it to its owning module", () => {
  for (const [collection, id, module] of [
    ["returns", "return-1", "Returns & Damage"],
    ["expenses", "expense-1", "Expenses"],
    ["bankVouchers", "voucher-1", "Payments"],
    ["dailyCloses", "close-1", "Closing"],
    ["recipes", "recipe-1", "Production"],
    ["productionRuns", "run-1", "Production"],
    ["employees", "employee-1", "Employees"],
    ["holidays", "holiday-1", "Employees"],
  ]) {
    const target = getFirstRecordTarget(`${collection}: added ${id} ({"id":"${id}"})`, module);
    assert.equal(target?.id, id);
    assert.equal(target?.module, module);
  }
  assert.equal(getFirstRecordTarget("profile updated", "Settings"), null);
});
