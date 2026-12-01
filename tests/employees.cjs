const test = require("node:test");
const assert = require("node:assert/strict");
const { emptyStore, saveEmployee, saveHoliday, deleteHoliday } = require(process.env.STOCKWELL_MODEL);

test("employee directory validates and normalizes employee records", () => {
  let store = saveEmployee(emptyStore(), { id: "e1", name: "  Ayesha  ", jobTitle: " Manager ", phone: "", mobile: "", address: "", monthlySalary: 1250.5, machineId: "BIO-1", active: true, notes: "" });
  assert.equal(store.employees[0].name, "Ayesha");
  assert.equal(store.employees[0].jobTitle, "Manager");
  assert.throws(() => saveEmployee(store, { ...store.employees[0], id: "e2", machineId: "bio-1" }), /machine ID must be unique/);
  assert.throws(() => saveEmployee(store, { ...store.employees[0], monthlySalary: 1.001 }), /no more than two decimals/);
});

test("holiday calendar rejects duplicate dates and supports removal", () => {
  let store = saveHoliday(emptyStore(), { id: "h1", date: "2026-12-25", name: "Holiday", notes: "" });
  assert.throws(() => saveHoliday(store, { id: "h2", date: "2026-12-25", name: "Duplicate", notes: "" }), /already saved/);
  store = deleteHoliday(store, "h1");
  assert.deepEqual(store.holidays, []);
});
