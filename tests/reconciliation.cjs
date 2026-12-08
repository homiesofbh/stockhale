const test = require('node:test');
const assert = require('node:assert/strict');
const model = require(process.env.STOCKWELL_MODEL);
const { reconcileWorkspace } = require(process.env.STOCKWELL_RECONCILIATION);

test('workspace reconciliation checks reports and saved records without mutation', () => {
  const store = model.saveProduct(model.emptyStore(), { id: 'reconcile-product', name: 'Product', sku: 'RC-1', barcode: '', category: 'General', cost: 5, price: 10, low: 0 }, 5);
  const before = structuredClone(store);
  const result = reconcileWorkspace(store, model.today());
  assert.equal(result.status, 'passed', JSON.stringify(result.issues));
  assert.ok(result.counts.products === 1);
  assert.deepEqual(store, before);
});

test('workspace reconciliation identifies duplicate ids and orphaned stock movements', () => {
  const store = model.emptyStore();
  store.products = [
    { id: 'duplicate', name: 'One', sku: 'ONE', barcode: '', category: 'General', cost: 1, price: 2, low: 0 },
    { id: 'duplicate', name: 'Two', sku: 'TWO', barcode: '', category: 'General', cost: 1, price: 2, low: 0 },
  ];
  store.movements.push({ id: 'orphan', productId: 'missing', qty: 1, date: model.today(), type: 'Stock in', reference: 'test', reason: '' });
  const result = reconcileWorkspace(store, model.today());
  assert.equal(result.status, 'issues');
  assert.ok(result.issues.some(issue => issue.check === 'duplicate-id'));
  assert.ok(result.issues.some(issue => issue.check === 'orphan-movement'));
});
