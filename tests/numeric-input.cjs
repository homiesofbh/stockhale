const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const exported = { exports: {} };
let uiStates = [], uiStateCursor = 0;
const source = ts.transpileModule(fs.readFileSync(path.join(__dirname, "../components/stockwell/ui.tsx"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
vm.runInNewContext(source, {
  exports: exported.exports,
  require(name) {
    if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
    if (name === "react") return { cloneElement() {}, isValidElement(value) { return Boolean(value?.type); }, useEffect() {}, useRef() {}, useId() {}, useState(initial) { const index = uiStateCursor++; if (!(index in uiStates)) uiStates[index] = initial; return [uiStates[index], value => { uiStates[index] = typeof value === "function" ? value(uiStates[index]) : value; }]; } };
    if (name === "lucide-react") return { ArrowDown: "ArrowDown", ArrowDownUp: "ArrowDownUp", ArrowUp: "ArrowUp", Info: "Info", Package: "Package", X: "X" };
    return { clearUiRecoveryPrefix() {}, uiRecoveryKey() {}, useUiRecoveryScope() {} };
  },
});

function fakeInput(value, selectionStart = value.length) {
  const errors = [];
  return {
    value,
    selectionStart,
    errors,
    setSelectionRange(position) { this.selectionStart = position; },
    setCustomValidity(message) { errors.push(message); },
  };
}

test("numeric input filters malformed decimals while preserving the caret", () => {
  const input = exported.exports.NumericInput({ onChange() {} });
  const element = fakeInput("1e3abc.4.5", 8);
  input.props.onChange({ currentTarget: element });
  assert.equal(element.value, "13.45");
  assert.equal(element.errors.at(-1), "");
  assert.ok(element.selectionStart <= element.value.length);
});

test("numeric input allows an optional negative sign and validates configured bounds", () => {
  const input = exported.exports.NumericInput({ allowNegative: true, min: -100, max: 100, step: 0.5 });
  const valid = fakeInput("-92x.5");
  input.props.onChange({ currentTarget: valid });
  assert.equal(valid.value, "-92.5");
  assert.equal(valid.errors.at(-1), "");

  const invalid = fakeInput("101");
  input.props.onBlur({ currentTarget: invalid });
  assert.equal(invalid.errors.at(-1), "Enter a value no greater than 100.");
});

test("shared tables sort string headers numerically and keep custom server sorting controls", () => {
  const renderTable = props => { uiStateCursor = 0; return exported.exports.Table(props); };
  uiStates = [];
  const tree = renderTable({ headers: ["Product", "Quantity"], rows: [["Item 10", 2], ["Item 2", 10]] });
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];
  const firstSort = nodes(tree).find(node => node.type === "button" && node.props["aria-label"] === "Sort by Product ascending");
  assert.ok(firstSort);
  firstSort.props.onClick();
  const sorted = renderTable({ headers: ["Product", "Quantity"], rows: [["Item 10", 2], ["Item 2", 10]] });
  const tbody = nodes(sorted).find(node => node.type === "tbody");
  assert.equal(tbody.props.children[0].props.children[0].props.children, "Item 2");
  const custom = renderTable({ headers: ["Date"], rows: [["2026-01-01"]], headerSortDirections: ["none"] });
  assert.equal(nodes(custom).some(node => node.type === "button" && node.props["aria-label"]?.startsWith("Sort by")), false);
});

test("shared tables paginate large local results at 25 rows", () => {
  const renderTable = props => { uiStateCursor = 0; return exported.exports.Table(props); };
  uiStates = [];
  const rows = Array.from({ length: 30 }, (_, index) => [`Record ${index + 1}`]);
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : value?.props ? [value, ...nodes(value.props.children)] : [];
  const first = renderTable({ headers: ["Record"], rows });
  assert.equal(nodes(first).find(node => node.type === "tbody").props.children.length, 25);
  const next = nodes(first).find(node => node.type === "button" && node.props.children === "Next →");
  assert.ok(next);
  next.props.onClick();
  const second = renderTable({ headers: ["Record"], rows });
  const visible = nodes(second).find(node => node.type === "tbody").props.children;
  assert.equal(visible.length, 5);
  assert.equal(visible[0].props.children[0].props.children, "Record 26");
});
