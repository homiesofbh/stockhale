const assert = require("node:assert/strict");
const test = require("node:test");
const { canViewFinancialRow } = require(process.env.STOCKWELL_WORKSPACE);

const store = { purchases: [{ number: "P-1" }] };
const row = (type, reference = "S-1") => ({ date: "2026-01-01", reference, type, head: "", method: "Cash", amount: 1, cash: 1, bank: 0, contactId: "" });
const access = (...modules) => module => modules.includes(module);

test("voucher rows respect the source module permission", () => {
  assert.equal(canViewFinancialRow(row("Sale"), store, access("Sales")), true);
  assert.equal(canViewFinancialRow(row("Sale"), store, access("Expenses")), false);
  assert.equal(canViewFinancialRow(row("Expense"), store, access("Expenses")), true);
  assert.equal(canViewFinancialRow(row("Supplier payment"), store, access("Purchases")), true);
  assert.equal(canViewFinancialRow(row("Supplier payment"), store, access("Expenses")), false);
  assert.equal(canViewFinancialRow(row("Bank receipt"), store, access("Payments")), true);
  assert.equal(canViewFinancialRow(row("Journal entry"), store, access("Accounts Heads")), true);
  assert.equal(canViewFinancialRow(row("Sales return"), store, access("Returns & Damage")), true);
});

test("bill correction rows follow the referenced bill's permission", () => {
  assert.equal(canViewFinancialRow(row("Bill correction", "P-1"), store, access("Purchases")), true);
  assert.equal(canViewFinancialRow(row("Bill correction", "P-1"), store, access("Sales")), false);
  assert.equal(canViewFinancialRow(row("Bill correction", "S-1"), store, access("Sales")), true);
  assert.equal(canViewFinancialRow(row("Bill correction", "S-1"), store, access("Purchases")), false);
});
