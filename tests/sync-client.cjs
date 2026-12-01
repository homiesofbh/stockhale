const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const m = require(process.env.STOCKWELL_MODEL);
const w = require(path.join(process.env.STOCKWELL_TEST_DIR, "workspace.js"));

const owner = { id: "owner", name: "Owner", role: "owner", email: "owner@example.test", modules: [] };
const workspace = (store = m.normalizeStore(m.emptyStore()), revision = 0) => ({ id: "qa-workspace", name: "QA", store, revision, member: owner, members: [], audit: [], image: "", emailConfigured: false });
const contact = (store, id) => m.saveContact(store, "Customer", { id, name: id, phone: "", email: "", address: "", ntn: "" });
const change = (store, id = "change-1") => ({ id, actorId: owner.id, module: "Customers", action: "Customer saved", occurredAt: new Date().toISOString(), store });
const flush = () => new Promise(resolve => setImmediate(resolve));

function device(initialCache, request, { online = true } = {}) {
  const slots = [], effects = [], listeners = new Map(), timers = [], requests = [];
  const storage = new Map([
    ["stockhale.active", initialCache.workspace.id],
    [w.cacheKey(initialCache.workspace.id), JSON.stringify(initialCache)],
  ]);
  const navigatorState = { onLine: online, locks: { request: async (_name, operation) => operation() } };
  let cursor = 0, failCacheWrite = false;
  const react = {
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index], value => { slots[index] = typeof value === "function" ? value(slots[index]) : value; }];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useEffect(effect) { const index = cursor++; if (!(index in slots)) { slots[index] = true; effects.push(effect); } },
  };
  const exported = { exports: {} };
  vm.runInNewContext(fs.readFileSync(process.env.STOCKWELL_USE_WORKSPACE, "utf8"), {
    exports: exported.exports,
    Error,
    AbortController,
    AbortSignal,
    Blob,
    require(name) {
      if (name === "react") return react;
      if (name === "./service-worker-client") return { configureServiceWorker: async () => {} };
      if (name === "./workspace-request") return { workspaceRequest: async (body, _signal, query) => { requests.push({ body, query }); return request(body, query); } };
      return require(path.join(process.env.STOCKWELL_TEST_DIR, name));
    },
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem(key, value) {
        if (failCacheWrite && key === w.cacheKey(initialCache.workspace.id)) throw new Error("QuotaExceededError");
        storage.set(key, value);
      },
      removeItem: key => storage.delete(key),
    },
    navigator: navigatorState,
    document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    window: {
      isSecureContext: false,
      addEventListener(type, handler) { listeners.set(type, handler); },
      removeEventListener(type) { listeners.delete(type); },
      setTimeout(fn) { timers.push(fn); return timers.length; },
      clearTimeout() {},
      location: { replace() {}, assign() {} },
      confirm: () => false,
    },
    crypto: { randomUUID: () => `generated-${requests.length + 1}` },
    setTimeout(fn) { timers.push(fn); return timers.length; },
    clearTimeout() {},
    setInterval() { return 1; },
    clearInterval() {},
    queueMicrotask,
    URL,
    console,
  });
  const render = () => { cursor = 0; return exported.exports.useWorkspace(); };
  render();
  for (const effect of effects) effect();
  return {
    render,
    requests,
    storage,
    timers,
    setOnline(value) { navigatorState.onLine = value; },
    fire(type) { listeners.get(type)?.(); },
    failCacheWrites(value) { failCacheWrite = value; },
  };
}

test("offline client commits stay durable and sync on reconnect", async () => {
  const initial = workspace();
  const d = device({ workspace: initial, revision: 0, queue: [] }, body => {
    if (!body) return initial;
    const submitted = body.changes[0];
    const saved = contact(initial.store, "offline-customer");
    return { ...workspace(saved, 1), accepted: [submitted.id] };
  }, { online: false });
  const next = contact(initial.store, "offline-customer");
  const result = await d.render().commit(next, "Customers", "Customer saved offline");
  assert.equal(result.synced, false);
  assert.equal(d.requests.length, 0);
  assert.equal(JSON.parse(d.storage.get(w.cacheKey(initial.id))).queue.length, 1);

  d.setOnline(true);
  d.fire("online");
  await flush();
  const cache = JSON.parse(d.storage.get(w.cacheKey(initial.id)));
  assert.equal(d.requests.filter(entry => entry.body?.action === "sync").length, 1);
  assert.equal(cache.queue.length, 0);
  assert.equal(d.render().syncStatus, "Synced");
});

test("lost sync acknowledgement retries the same event id without duplicating the saved record", async () => {
  const initial = workspace();
  const next = contact(initial.store, "once-only");
  const queued = change(next, "stable-event-id");
  const cache = { workspace: { ...initial, store: next }, revision: 0, baseStore: initial.store, queue: [queued], version: 2 };
  let server = initial, committedId = "", attempts = 0;
  const d = device(cache, body => {
    if (!body) return server;
    const id = body.changes[0].id;
    attempts++;
    if (!committedId) {
      committedId = id;
      server = workspace(next, 1);
      return Promise.reject(Object.assign(new Error("response lost after commit"), { status: 503 }));
    }
    assert.equal(id, committedId);
    return { ...server, accepted: [id] };
  });
  await d.render().sync(true);
  assert.equal(JSON.parse(d.storage.get(w.cacheKey(initial.id))).queue.length, 1);
  await d.render().sync(true);
  assert.equal(attempts, 2);
  assert.equal(server.store.customers.filter(item => item.id === "once-only").length, 1);
  assert.equal(JSON.parse(d.storage.get(w.cacheKey(initial.id))).queue.length, 0);
});

test("saving during an in-flight sync preserves the newer queued change", async () => {
  const initial = workspace();
  const firstStore = contact(initial.store, "first");
  const secondStore = contact(firstStore, "second");
  let resolveFirst, resolveSecond;
  let server = initial;
  let syncCount = 0;
  const d = device({ workspace: initial, revision: 0, queue: [] }, body => {
    if (!body) return server;
    syncCount++;
    if (syncCount === 1) return new Promise(resolve => { resolveFirst = () => { server = workspace(firstStore, 1); resolve({ ...server, accepted: [body.changes[0].id] }); }; });
    if (syncCount === 2) return new Promise(resolve => { resolveSecond = () => { server = workspace(secondStore, 2); resolve({ ...server, accepted: [body.changes[0].id] }); }; });
    throw new Error("Unexpected extra sync request");
  });
  const firstSave = d.render().commit(firstStore, "Customers", "First customer saved");
  await flush();
  const secondSave = d.render().commit(secondStore, "Customers", "Second customer saved");
  await secondSave;
  resolveFirst();
  await flush();
  let cache = JSON.parse(d.storage.get(w.cacheKey(initial.id)));
  assert.equal(cache.queue.length, 1);
  assert.equal(cache.queue[0].store.customers.some(item => item.id === "second"), true);
  assert.equal(syncCount, 2);
  resolveSecond();
  await Promise.all([firstSave, flush()]);
  cache = JSON.parse(d.storage.get(w.cacheKey(initial.id)));
  assert.equal(cache.queue.length, 0);
  assert.deepEqual(cache.workspace.store.customers.map(item => item.id), ["first", "second"]);
});

test("an acknowledgement does not overwrite a newer queue written by another tab", async () => {
  const initial = workspace();
  const firstStore = contact(initial.store, "first-tab");
  const secondStore = contact(firstStore, "second-tab");
  let releaseSubmitted, releaseDuplicate;
  let syncCount = 0;
  const server = workspace(firstStore, 1);
  const d = device({ workspace: initial, revision: 0, queue: [] }, body => {
    if (!body) return initial;
    syncCount++;
    if (syncCount === 1) return new Promise(resolve => { releaseSubmitted = () => resolve({ ...server, accepted: [body.changes[0].id] }); });
    if (syncCount === 2) return new Promise(resolve => { releaseDuplicate = () => resolve({ ...server, accepted: [body.changes[0].id] }); });
    throw new Error("The newer tab queue should remain pending until its own sync starts.");
  });
  const save = d.render().commit(firstStore, "Customers", "First tab saved");
  await flush();
  const firstQueued = d.render().cache.queue[0];
  const secondQueued = change(secondStore, "other-tab-event");
  const otherTabCache = {
    ...d.render().cache,
    workspace: { ...d.render().cache.workspace, store: secondStore },
    queue: [firstQueued, secondQueued],
  };
  d.storage.set(w.cacheKey(initial.id), JSON.stringify(otherTabCache));

  releaseSubmitted();
  await flush();
  const preserved = JSON.parse(d.storage.get(w.cacheKey(initial.id)));
  assert.deepEqual(preserved.queue.map(item => item.id), [firstQueued.id, secondQueued.id]);
  assert.equal(syncCount, 2);

  releaseDuplicate();
  await Promise.all([save, flush()]);
  const afterDuplicateAck = JSON.parse(d.storage.get(w.cacheKey(initial.id)));
  assert.deepEqual(afterDuplicateAck.queue.map(item => item.id), [secondQueued.id]);
  assert.equal(afterDuplicateAck.workspace.store.customers.some(item => item.id === "second-tab"), true);
});

test("storage quota failure does not publish a change that was not saved locally", async () => {
  const initial = workspace();
  const d = device({ workspace: initial, revision: 0, queue: [] }, () => initial, { online: false });
  const before = d.render().cache;
  d.failCacheWrites(true);
  await assert.rejects(d.render().commit(contact(initial.store, "not-saved"), "Customers", "Customer saved"), /NOT saved/);
  assert.equal(d.render().cache, before);
  assert.equal(JSON.parse(d.storage.get(w.cacheKey(initial.id))).queue.length, 0);
});

test("same-record revision conflict preserves the change for explicit review", async () => {
  const baseline = contact(m.normalizeStore(m.emptyStore()), "customer");
  const local = { ...baseline, customers: baseline.customers.map(item => ({ ...item, name: "Local edit" })) };
  const remote = { ...baseline, customers: baseline.customers.map(item => ({ ...item, name: "Remote edit" })) };
  const entry = change(local, "overlap");
  const initial = workspace(baseline);
  const cache = { workspace: { ...initial, store: local }, revision: 0, baseStore: baseline, queue: [entry], version: 2 };
  const server = workspace(remote, 1);
  const d = device(cache, body => {
    if (!body) return server;
    throw Object.assign(new Error("revision mismatch"), { status: 409, reason: "revision-mismatch" });
  });
  await d.render().sync(true);
  const saved = JSON.parse(d.storage.get(w.cacheKey(initial.id)));
  assert.deepEqual(saved.blockedChangeIds, ["overlap"]);
  assert.equal(saved.queue.length, 1);
  assert.equal(saved.workspace.store.customers[0].name, "Local edit");
  assert.match(d.render().syncStatus, /Conflict/);
});
