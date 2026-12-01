const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { modules, accessibleModule, canAccessModule, prepareSyncChange } = require(path.join(process.env.STOCKWELL_TEST_DIR, "workspace.js"));
const { emptyStore } = require(process.env.STOCKWELL_MODEL);
const member = { id: "clerk", name: "Clerk", email: "clerk@example.test", role: "member", modules: ["Billing"] };
test("a billing-only member lands in Billing before any Dashboard render", () => {
  assert.equal(accessibleModule(member, "Dashboard"), "Billing");
  assert.equal(accessibleModule(member, "Settings"), "Billing");
  assert.equal(accessibleModule(member, "Notifications"), "Billing");
  assert.deepEqual(modules.filter(module => canAccessModule(member, module)), ["Billing"]);
});
test("revoked modules redirect immediately and zero access has no portal module", () => {
  assert.equal(accessibleModule({ ...member, modules: ["Inventory"] }, "Billing"), "Inventory");
  assert.equal(accessibleModule({ ...member, modules: [] }, "Billing"), null);
  assert.equal(canAccessModule({ ...member, modules: ["Settings", "Notifications"] }, "Settings"), false);
});
test("owners retain every module plus settings and notifications", () => {
  const owner = { ...member, role: "owner", modules: [] };
  assert.ok(modules.every(module => canAccessModule(owner, module)));
  assert.equal(accessibleModule(owner, "Settings"), "Settings");
  assert.equal(canAccessModule(owner, "Notifications"), true);
  assert.equal(canAccessModule(owner, "unknown"), false);
});
test("employee records stay behind the owner-only module", () => {
  assert.ok(modules.includes("Employees"));
  assert.equal(canAccessModule({ ...member, modules: ["Employees"] }, "Employees"), false);
  assert.equal(canAccessModule({ ...member, role: "owner", modules: [] }, "Employees"), true);
});
test("voucher register is a grantable read module", () => {
  assert.ok(modules.includes("Vouchers"));
  assert.equal(canAccessModule({ ...member, modules: ["Vouchers"] }, "Vouchers"), true);
});
test("member sync preserves private employee records and rejects employee-module writes", () => {
  const before = { ...emptyStore(), employees: [{ id: "e1", name: "Private", jobTitle: "", phone: "", mobile: "", address: "", monthlySalary: 10, machineId: "", active: true, notes: "" }] };
  const memberContext = { actor: { ...member, modules: ["Inventory"] }, occurredAt: new Date().toISOString(), receivedAt: new Date().toISOString() };
  const submitted = { ...before, employees: [], categories: ["General", "New"] };
  const result = prepareSyncChange(before, { module: "Inventory", store: submitted }, memberContext);
  assert.equal(result.store.employees[0].name, "Private");
  assert.throws(() => prepareSyncChange(before, { module: "Employees", store: { ...before, employees: [...before.employees, { ...before.employees[0], id: "e2" }] } }, memberContext), /No records changed/);
});
