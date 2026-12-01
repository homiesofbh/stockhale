const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { backupDue, BACKUP_WEEK, createBackupWorkbook, createBackupArchive, readBackupArchive, readCompleteBackupArchive } = require(path.join(process.env.STOCKWELL_TEST_DIR, 'backup.js'));
const { backupChecksum } = require(path.join(process.env.STOCKWELL_TEST_DIR, 'recovery.js'));
const { emptyStore } = require(process.env.STOCKWELL_MODEL);
const { Workbook } = require('exceljs');

test('weekly backup stays due after snooze expires and resets after download', () => {
  const now = BACKUP_WEEK * 3;
  assert.equal(backupDue(null, null, now), true);
  assert.equal(backupDue(String(now - BACKUP_WEEK + 1), null, now), false);
  assert.equal(backupDue(String(now - BACKUP_WEEK), null, now), true);
  assert.equal(backupDue(null, String(now + 1000), now), false);
  assert.equal(backupDue(null, String(now), now), true);
  assert.equal(backupDue('invalid', null, now), true);
});

test('backup ZIP round-trips binary entries and rejects unsafe paths or corruption', () => {
  const entries = { 'stockhale-backup.json': new TextEncoder().encode('{"ok":true}'), 'attachments/workspace/expense/e1/attachment-id': new Uint8Array([0, 1, 255, 13, 10]) };
  const archive = createBackupArchive(entries);
  const restored = readBackupArchive(archive);
  for (const name of Object.keys(entries)) assert.deepEqual(restored[name], entries[name]);
  assert.throws(() => createBackupArchive({ '../outside': new Uint8Array([1]) }), /invalid or oversized/);
  const broken = archive.slice(); broken[40] ^= 0xff;
  assert.throws(() => readBackupArchive(broken), /mismatched or out-of-range|incomplete or corrupted/);
});

test('complete backup ZIP validates its attachment manifest and file hash', async () => {
  const store = emptyStore(), key = 'test/expense/expense-1/123e4567-e89b-12d3-a456-426614174000';
  const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  store.expenses.push({ id: 'expense-1', date: '2026-12-01', category: 'General', head: 'Other expenses', amount: 1, method: 'Cash', notes: '', attachments: [{ id: '123e4567-e89b-12d3-a456-426614174000', key, name: 'proof.png', contentType: 'image/png', size: bytes.length, status: 'uploaded' }] });
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), value => value.toString(16).padStart(2, '0')).join('');
  const backup = { format: 'stockwell-backup', version: 1, workspaceId: 'test', workspaceName: 'Store', revision: 1, exportedAt: new Date().toISOString(), store, audit: [], attachments: [{ key, size: bytes.length, contentType: 'image/png', sha256: hash }], checksum: '' };
  backup.checksum = await backupChecksum(backup);
  const json = new TextEncoder().encode(JSON.stringify(backup));
  const good = new File([createBackupArchive({ 'stockhale-backup.json': json, [`attachments/${key}`]: bytes })], 'backup.zip');
  const parsed = await readCompleteBackupArchive(good, 'test');
  assert.deepEqual(parsed.files.get(key), bytes);
  assert.equal(parsed.backup.attachments.length, 1);
  const altered = bytes.slice(); altered[0] ^= 0xff;
  const bad = new File([createBackupArchive({ 'stockhale-backup.json': json, [`attachments/${key}`]: altered })], 'altered.zip');
  await assert.rejects(readCompleteBackupArchive(bad, 'test'), /integrity check/);
});

test('Excel preserves collections, literal strings and a lossless large snapshot', async () => {
  const store = emptyStore();
  store.categories = ['=1+1', 'اردو', 'x'.repeat(40000)];
  store.bankVouchers = [{ id: 'bank-voucher', number: 'BV-00001', date: '2026-10-09', kind: 'Receipt', accountId: 'jazzcash', toAccountId: '', counterAccountId: 'account', amount: 10, reference: 'Preserve voucher', notes: '', status: 'draft', createdAt: 1 }];
  store.accounts = [{ id: 'account', code: '1000', name: 'Cash', parentId: '', type: 'Asset', nature: 'Debit', openingBalance: 25, openingDate: '2026-10-01', description: '' }];
  store.journals = [{ id: 'journal', number: 'JV-00001', date: '2026-10-09', status: 'draft', reference: '=literal reference', notes: 'Backup journal', createdAt: 1, lines: [{ id: 'line', accountId: 'account', debit: 10, credit: 0, description: 'Preserve line' }] }];
  const member = { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'owner', modules: [] };
  const cache = { workspace: { id: 'test', name: 'Store', revision: 1, store, member, members: [member], audit: [], image: '', emailConfigured: false }, queue: [{ id: 'pending', store }], revision: 1 };
  const data = await createBackupWorkbook(cache);
  const book = new Workbook();
  await book.xlsx.load(data);
  for (const key of Object.keys(store)) if (Array.isArray(store[key])) assert.ok(book.getWorksheet(key));
  assert.equal(book.getWorksheet('categories').getCell('A2').value, '=1+1');
  assert.equal(book.getWorksheet('categories').getCell('A3').value, 'اردو');
  const snapshot = book.getWorksheet('Backup snapshot');
  let raw = '';
  snapshot.eachRow((row, number) => { if (number > 1) raw += row.getCell(2).value; });
  assert.deepEqual(JSON.parse(raw), cache);
  assert.equal(book.getWorksheet('Pending changes').rowCount, 2);
});
