const test = require("node:test");
const assert = require("node:assert/strict");

const files = new Map();
const local = new Map();
let online = false;
let fetcher = async () => { throw new Error("Unexpected attachment request"); };
let nextId = 0;

const database = {
  createObjectStore() {},
  transaction() {
    const transaction = {
      objectStore() {
        return {
          put(value, key) {
            files.set(key, value);
            queueMicrotask(() => transaction.oncomplete?.());
            return {};
          },
          get(key) {
            const request = {};
            queueMicrotask(() => {
              request.result = files.get(key);
              request.onsuccess?.();
            });
            return request;
          },
          delete(key) {
            files.delete(key);
            const request = {};
            queueMicrotask(() => request.onsuccess?.());
            return request;
          },
        };
      },
      oncomplete: null,
      onerror: null,
      onabort: null,
    };
    return transaction;
  },
  close() {},
};
global.indexedDB = {
  open() {
    const request = { result: database };
    queueMicrotask(() => {
      request.onupgradeneeded?.();
      request.onsuccess?.();
    });
    return request;
  },
};
global.localStorage = {
  getItem: key => local.get(key) ?? null,
  setItem: (key, value) => local.set(key, value),
};
Object.defineProperty(global, "navigator", { configurable: true, value: {
  get onLine() { return online; },
  locks: { request: async (_name, callback) => callback() },
} });
global.crypto = { randomUUID: () => `pending-${++nextId}` };
global.fetch = (...args) => fetcher(...args);

const client = require(process.env.STOCKWELL_ATTACHMENT_CLIENT);
const { canAccessAttachment, canDeleteAttachment } = require(process.env.STOCKWELL_ATTACHMENTS);
const identity = { workspaceId: "workspace", actorId: "actor" };
const receipt = (name = "receipt.pdf", contents = "receipt") => new File([contents], name, { type: "application/pdf" });
const queue = () => JSON.parse(local.get("stockhale.pending-attachments") || "[]");

test.beforeEach(() => {
  files.clear();
  local.clear();
  local.delete("stockhale.pending-attachment-deletions");
  online = false;
  nextId = 0;
  fetcher = async () => { throw new Error("Unexpected attachment request"); };
});

test("attachment access is scoped to module permission and an exact saved record", () => {
  const expenseKey = "workspace/expense/expense-1/file-1";
  const purchaseKey = "workspace/purchase/purchase-1/file-2";
  const store = {
    expenses: [{ attachments: [{ key: expenseKey }] }],
    purchases: [{ attachments: [{ key: purchaseKey }] }],
  };
  assert.equal(canAccessAttachment({ role: "member", modules: ["Inventory"] }, store, expenseKey), false);
  assert.equal(canAccessAttachment({ role: "member", modules: ["Expenses"] }, store, expenseKey), true);
  assert.equal(canAccessAttachment({ role: "member", modules: ["Purchases"] }, store, purchaseKey), true);
  assert.equal(canAccessAttachment({ role: "owner", modules: [] }, store, "workspace/expense/other/file-3"), false);
  assert.equal(canDeleteAttachment({ role: "member", modules: ["Expenses"] }, store, "workspace", expenseKey), false);
  assert.equal(canDeleteAttachment({ role: "member", modules: ["Expenses"] }, store, "workspace", "workspace/expense/unsaved/file-3"), true);
  assert.equal(canDeleteAttachment({ role: "member", modules: ["Expenses"] }, store, "other-workspace", "workspace/expense/unsaved/file-3"), false);
});

test("offline attachment retry is single-flight and retains the file until workspace acknowledgement", async () => {
  const pending = await client.uploadAttachment(receipt(), "expense", "expense-1", identity);
  assert.equal(files.has(pending.id), true);
  online = true;
  let requests = 0;
  fetcher = async url => {
    requests++;
    if (url === "/api/attachments") return { ok: true, json: async () => ({ id: pending.id, key: `workspace/expense/expense-1/${pending.id}`, uploadUrl: "https://storage.test/upload" }) };
    return { ok: true };
  };
  const [first, second] = await Promise.all([
    client.retryAttachmentQueue(identity),
    client.retryAttachmentQueue(identity),
  ]);
  assert.equal(requests, 2);
  assert.equal(first[0].key, second[0].key);
  assert.equal(first[0].workspaceId, identity.workspaceId);
  assert.equal(files.has(pending.id), true);
  assert.equal(queue().length, 1);
  await client.acknowledgeAttachmentQueue([pending.id]);
  assert.equal(files.has(pending.id), false);
  assert.deepEqual(queue(), []);
});

test("failed offline record save removes its orphaned queued file", async () => {
  let pendingId;
  await assert.rejects(client.uploadAndSaveAttachment(
    receipt(), "expense", "expense-2",
    async attachment => { pendingId = attachment.id; throw new Error("workspace save failed"); },
    identity,
  ), /workspace save failed/);
  assert.equal(files.has(pendingId), false);
  assert.deepEqual(queue(), []);
});

test("reconnect retries only attachments belonging to the active workspace and actor", async () => {
  const pending = await client.uploadAttachment(receipt(), "expense", "expense-3", identity);
  online = true;
  let requests = 0;
  fetcher = async () => { requests++; throw new Error("Should not upload across identities"); };
  assert.deepEqual(await client.retryAttachmentQueue({ workspaceId: "other-workspace", actorId: "other-actor" }), []);
  assert.equal(requests, 0);
  assert.equal(files.has(pending.id), true);
});

test("uploaded attachment is not deleted after an ambiguous failed save", async () => {
  online = true;
  const calls = [];
  fetcher = async (url, options = {}) => {
    calls.push([url, options.method || "GET", options.headers]);
    if (url === "/api/attachments") return { ok: true, json: async () => ({ id: "online-file", key: "workspace/expense/expense-4/online-file", uploadUrl: "https://storage.test/upload" }) };
    if (url === "https://storage.test/upload") return { ok: true };
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await assert.rejects(client.uploadAndSaveAttachment(receipt(), "expense", "expense-4", async () => {
    throw new TypeError("Failed to fetch");
  }, identity), /Failed to fetch/);
  assert.deepEqual(calls.map(call => call[1]), ["POST", "PUT"]);
  assert.equal(calls[1][2]["If-None-Match"], "*");
});

test("failed server upload retains the local attachment for a later retry", async () => {
  const pending = await client.uploadAttachment(receipt(), "purchase", "purchase-1", identity);
  online = true;
  fetcher = async () => { throw new Error("network unavailable"); };
  assert.deepEqual(await client.retryAttachmentQueue(identity), []);
  assert.equal(files.has(pending.id), true);
  assert.equal(queue().length, 1);
});

test("orphan cleanup is identity-scoped and removes only records no longer pending", async () => {
  const first = await client.uploadAttachment(receipt("one.pdf"), "expense", "expense-5", identity);
  const second = await client.uploadAttachment(receipt("two.pdf"), "expense", "expense-6", identity);
  const other = await client.uploadAttachment(receipt("other.pdf"), "expense", "expense-7", { workspaceId: "other-workspace", actorId: "other-actor" });
  await client.discardOrphanedAttachments(identity, item => item.pendingId === second.id);
  assert.equal(files.has(first.id), false);
  assert.equal(files.has(second.id), true);
  assert.equal(files.has(other.id), true);
  assert.deepEqual(queue().map(item => item.pendingId).sort(), [other.id, second.id].sort());
});

test("legacy attachment entries without identity remain on-device and are never uploaded", async () => {
  const legacyId = "legacy-file";
  files.set(legacyId, receipt("legacy.pdf"));
  local.set("stockhale.pending-attachments", JSON.stringify([{ pendingId: legacyId, recordType: "expense", recordId: "expense-8" }]));
  online = true;
  let requests = 0;
  fetcher = async () => { requests++; throw new Error("unexpected request"); };
  assert.deepEqual(await client.retryAttachmentQueue(identity), []);
  assert.equal(requests, 0);
  assert.equal(files.has(legacyId), true);
});

test("queued attachment deletion retries only for the active workspace and actor", async () => {
  const key = "workspace/expense/expense-9/file-9";
  await client.scheduleAttachmentDeletion({ ...identity, key });
  await client.scheduleAttachmentDeletion({ workspaceId: "other-workspace", actorId: "other-actor", key: "other-workspace/expense/expense-9/file-9" });
  const deleted = [];
  fetcher = async (_url, options = {}) => {
    deleted.push(JSON.parse(options.body));
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await client.retryAttachmentDeletions(identity);
  assert.deepEqual(deleted.map(item => item.key), [key]);
  assert.deepEqual(JSON.parse(local.get("stockhale.pending-attachment-deletions")), [
    { workspaceId: "other-workspace", actorId: "other-actor", key: "other-workspace/expense/expense-9/file-9" },
  ]);
});

test("failed attachment deletion stays queued for a later retry", async () => {
  const key = "workspace/purchase/purchase-2/file-10";
  await client.scheduleAttachmentDeletion({ ...identity, key });
  fetcher = async () => ({ ok: false, json: async () => ({ error: "Still referenced" }) });
  await client.retryAttachmentDeletions(identity);
  assert.equal(JSON.parse(local.get("stockhale.pending-attachment-deletions")).length, 1);
  fetcher = async () => ({ ok: true, json: async () => ({ ok: true }) });
  await client.retryAttachmentDeletions(identity);
  assert.deepEqual(JSON.parse(local.get("stockhale.pending-attachment-deletions")), []);
});
