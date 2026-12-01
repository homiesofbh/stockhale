const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const m = require(process.env.STOCKWELL_MODEL);

const slots = [];
let cursor = 0;
const jsx = { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
const exported = { exports: {} };
const componentModel = m;
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../components/stockwell/forms/return-form.tsx"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(source, {
  exports: exported.exports,
  crypto: globalThis.crypto,
  require(name) {
    if (name === "react/jsx-runtime") return jsx;
    if (name === "react") return { useState: state };
    if (name === "../ui-state-recovery") return { useRecoverableState: (_key, initial) => state(initial) };
    if (name === "@/lib/stockwell/use-server-collection") return { useServerCollection: options => collection(options) };
    if (name === "@/lib/stockwell/model") return componentModel;
    if (name === "@/components/stockwell/ui") return { Field: "Field", NumericInput: "NumericInput", ServerPagination: "ServerPagination" };
    if (name === "@/components/stockwell/glass-select") return { GlassSelect: "GlassSelect" };
    if (name === "@/components/stockwell/barcode-input") return { BarcodeInput: "BarcodeInput" };
    throw new Error(`Unexpected import ${name}`);
  },
});

let store;
let invoice;
function state(initial) {
  const index = cursor++;
  if (!(index in slots)) slots[index] = initial;
  return [slots[index], value => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
}
function collection(options) {
  let records = [];
  if (options.collection === "invoices") records = [invoice];
  if (options.collection === "products") records = store.products;
  if (options.collection === "returns") records = store.returns.filter(item => item.tradeId === options.tradeId);
  return { records, meta: { returnedByProduct: {} }, page: 1, pageCount: 1, count: records.length, pageSize: 100, setPage() {} };
}
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes);
  return value?.props ? [value, ...nodes(value.props.children)] : [];
}
function render(props) {
  cursor = 0;
  return exported.exports.ReturnForm(props);
}

test("return form previews and posts the cash/advance refund split", async () => {
  store = m.saveProduct(m.emptyStore(), { id: "return-item", name: "Lining", sku: "RETURN", barcode: "", category: "Fabric", unit: "yard", cost: 80, price: 150, low: 0 }, 4);
  store.customers.push({ id: "mixed-buyer", name: "Mixed buyer", phone: "", email: "", address: "" });
  store = m.recordTrade(store, "Sale", { id: "mixed-invoice", date: m.today(), contactId: "mixed-buyer", lines: [{ productId: "return-item", unit: "yard", qty: 4, price: 150, cost: 80 }], discount: 0, tax: 0, paid: 150, method: "Cash", head: "Sales" });
  store = m.recordPayment(store, { id: "mixed-advance", date: m.today(), kind: "Customer", contactId: "mixed-buyer", tradeId: "", advance: true, amount: 450, method: "Cash", head: "Customer payments", notes: "Advance" });
  invoice = store.invoices[0];
  store = m.applyAdvanceToTrade(store, invoice, 450, m.today());
  invoice = store.invoices[0];
  slots.length = 0;

  let committed;
  const formData = new FormData();
  formData.set("date", m.today());
  formData.set("reason", "All four yards returned");
  formData.set("refundMethod", "Cash");
  const props = {
    s: store, returnKind: "Sales return", selectedTrade: invoice.id,
    setReturnKind() {}, setSelectedTrade() {},
    text: (form, key) => String(form.get(key) || "").trim(),
    submit: async (_event, handler) => handler(formData),
    commit: next => { committed = next; },
  };

  let tree = render(props);
  const productField = nodes(tree).find(node => node.type === "Field" && node.props.label === "Product 1");
  productField.props.children.props.children[0].props.onValueChange("return-item");
  tree = render(props);
  nodes(tree).find(node => node.type === "NumericInput").props.onChange({ target: { value: "4" } });
  tree = render(props);

  const preview = nodes(tree).find(node => node.props.role === "status");
  assert.ok(preview, "shows the refund breakdown before posting");
  assert.match(JSON.stringify(preview.props.children), /150/);
  assert.match(JSON.stringify(preview.props.children), /450/);

  await tree.props.onSubmit({ preventDefault() {} });
  assert.ok(committed);
  const cashRefund = committed.payments.find(payment => payment.notes?.startsWith("Automatic refund for return "));
  assert.equal(cashRefund.amount, -150);
  assert.equal(cashRefund.refundSources[0].amount, 150);
  assert.equal(m.unappliedAdvanceBalance(committed, "Customer", "mixed-buyer"), 450);
  assert.equal(m.balance(committed, committed.invoices.find(item => item.id === invoice.id)), 0);
});
