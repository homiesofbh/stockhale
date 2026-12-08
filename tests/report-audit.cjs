const test = require('node:test');
const assert = require('node:assert/strict');
const model = require(process.env.STOCKWELL_MODEL);
const { auditReportTables } = require(process.env.STOCKWELL_REPORT_AUDIT);
const { reportNames } = require(process.env.STOCKWELL_REPORTS);

function fixture() {
  let store = model.saveProduct(model.emptyStore(), {
    id: 'audit-product', name: 'Audit product', sku: 'AUD-1', barcode: '', category: 'General',
    cost: 10, price: 15, low: 0, unit: 'piece',
  }, 8);
  store = model.recordReturn(store, {
    id: 'audit-damage', date: model.today(), kind: 'Damaged stock', tradeId: '',
    productId: 'audit-product', qty: 1, amount: 0, cost: 10, reason: 'Audit fixture',
  });
  return store;
}

test('report audit checks every standard report in three date ranges without changing the saved store', () => {
  const store = fixture();
  const before = structuredClone(store);
  const result = auditReportTables(store, model.today());
  assert.equal(result.status, 'passed', JSON.stringify(result.issues));
  assert.equal(Object.keys(result.counts).length, reportNames.length * 3);
  assert.deepEqual(store, before);
  assert.ok(Object.keys(result.counts).some(key => key.startsWith('Damage report')));
});

test('report audit identifies structurally invalid report rows and non-finite saved amounts', () => {
  const store = { ...fixture(), expenses: [{ id: 'bad-expense', date: model.today(), category: 'Rent', head: 'Expenses', amount: Number.NaN, method: 'Cash', notes: '' }] };
  const result = auditReportTables(store, model.today());
  assert.equal(result.status, 'issues');
  assert.ok(result.issues.some(issue => issue.report.startsWith('Expense report') && issue.detail.includes('Non-finite')));
});
