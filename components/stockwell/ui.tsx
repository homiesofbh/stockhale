"use client";
import { ArrowDown, ArrowDownUp, ArrowUp, Info, Package, X } from "lucide-react";
import {
  cloneElement,
  isValidElement,
  useEffect,
  useRef,
  useId,
  useState,
  type ChangeEventHandler,
  type InputHTMLAttributes,
  type ReactElement,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";

export type TableSort = { column: string; direction: "asc" | "desc" } | null;
export function SortableHeader({ label, column, sort, setSort }: { label: string; column: string; sort: TableSort; setSort: Dispatch<SetStateAction<TableSort>> }) {
  const direction = sort?.column === column ? sort.direction : undefined;
  return <button type="button" className="link inline-flex items-center gap-1" onClick={() => setSort({ column, direction: direction === "asc" ? "desc" : "asc" })}>
    {label}{direction === "asc" ? <ArrowUp size={13} aria-hidden="true" /> : direction === "desc" ? <ArrowDown size={13} aria-hidden="true" /> : <ArrowDownUp size={13} aria-hidden="true" />}
  </button>;
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactElement<{ "aria-label"?: string }>;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {cloneElement(
        children,
        {
          "aria-label": label,
        },
      )}
    </label>
  );
}
type NumericInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> & {
  allowNegative?: boolean;
  onChange?: ChangeEventHandler<HTMLInputElement>;
};

/** Text-backed numeric input that filters invalid keystrokes and validates its range. */
export function NumericInput({ allowNegative = false, onChange, min, max, step, onBlur, ...props }: NumericInputProps) {
  const validate = (input: HTMLInputElement) => {
    const value = input.value.trim();
    if (!value) { input.setCustomValidity(""); return; }
    const number = Number(value);
    if (!Number.isFinite(number)) { input.setCustomValidity("Enter a valid number."); return; }
    if (min !== undefined && number < Number(min)) { input.setCustomValidity(`Enter a value of at least ${min}.`); return; }
    if (max !== undefined && number > Number(max)) { input.setCustomValidity(`Enter a value no greater than ${max}.`); return; }
    if (step !== undefined && step !== "any" && Number(step) > 0) {
      const base = min === undefined ? 0 : Number(min);
      const increments = (number - base) / Number(step);
      if (Math.abs(increments - Math.round(increments)) > 1e-7) { input.setCustomValidity(`Use increments of ${step}.`); return; }
    }
    input.setCustomValidity("");
  };

  return <input {...props} min={undefined} max={undefined} step={undefined} type="text" inputMode="decimal" onChange={event => {
    const input = event.currentTarget;
    const before = input.value;
    const selection = input.selectionStart;
    const prefix = selection === null ? null : before.slice(0, selection);
    let value = before.replace(/[^\d.-]/g, "");
    const negative = allowNegative && value.startsWith("-");
    value = value.replace(/-/g, "");
    const point = value.indexOf(".");
    if (point !== -1) value = `${value.slice(0, point + 1)}${value.slice(point + 1).replace(/\./g, "")}`;
    if (negative) value = `-${value}`;
    if (value !== before) {
      input.value = value;
      if (prefix !== null) {
        const cleanPrefix = prefix.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1");
        const caret = Math.min(value.length, cleanPrefix.length + (negative && prefix.startsWith("-") ? 1 : 0));
        input.setSelectionRange(caret, caret);
      }
    }
    validate(input);
    onChange?.(event);
  }} onBlur={event => { validate(event.currentTarget); onBlur?.(event); }} />;
}
export function Badge({
  children,
  tone = "",
}: {
  children: ReactNode;
  tone?: string;
}) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function InfoTip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <details className="info-tip-wrap">
      <summary
        className="info-tip-trigger"
        aria-label={label}
        aria-controls={id}
        title={`${label} — select to expand`}
      >
        <Info size={15} aria-hidden="true" />
      </summary>
      <div className="info-tip-popover" id={id} role="note">
        <strong>{label}</strong>
        <div>{children}</div>
      </div>
    </details>
  );
}
export function Empty({
  title = "No records yet",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Package size={32} strokeWidth={1.3} />
      <h3>{title}</h3>
      <p>{children || "Your records will appear here as you work."}</p>
    </div>
  );
}
export function Table({
  headers,
  rows,
  empty,
  headerSortDirections,
  pageSize = 25,
}: {
  headers: ReactNode[];
  rows: ReactNode[][];
  empty?: string;
  headerSortDirections?: ("ascending" | "descending" | "none" | undefined)[];
  pageSize?: number;
}) {
  const [sort, setSort] = useState<{ column: number; direction: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);
  const sortableText = (value: ReactNode): string => {
    if (value === null || value === undefined || typeof value === "boolean") return "";
    if (typeof value === "string" || typeof value === "number") return String(value);
    if (Array.isArray(value)) return value.map(sortableText).join(" ");
    if (isValidElement(value)) {
      const props = value.props as { children?: ReactNode; value?: string | number; label?: string | number; values?: { value: string | number }[] };
      if (props.values) return props.values.map(item => sortableText(item.value)).join(", ");
      return sortableText(props.value ?? props.label ?? props.children);
    }
    return "";
  };
  const sortableValue = (value: ReactNode): string | number => {
    const normalized = sortableText(value).trim().replace(/\bRs\.?\s*/gi, "").replace(/,/g, "").replace(/\s+/g, " ");
    return /^-?\d+(?:\.\d+)?$/.test(normalized) ? Number(normalized) : normalized;
  };
  const sortedRows = sort && !headerSortDirections ? rows.slice().sort((a, b) => {
    const left = sortableValue(a[sort.column] ?? ""), right = sortableValue(b[sort.column] ?? "");
    const compared = typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
    return sort.direction === "asc" ? compared : -compared;
  }) : rows;
  const pageCount = pageSize > 0 ? Math.ceil(sortedRows.length / pageSize) : 1;
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));
  const visibleRows = pageSize > 0 ? sortedRows.slice(currentPage * pageSize, (currentPage + 1) * pageSize) : sortedRows;
  const pageResetKey = `${rows.length}:${sortableText(rows[0]?.[0] ?? "")}:${sortableText(rows[0]?.[1] ?? "")}`;
  useEffect(() => setPage(0), [pageResetKey]);
  if (!rows.length) return <Empty title={empty} />;
  return <>
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {headers.map((h, index) => {
              if (typeof h !== "string" || headerSortDirections) return <th key={index} aria-sort={headerSortDirections?.[index]}>{h}</th>;
              const active = sort?.column === index;
              const Icon = active ? sort.direction === "asc" ? ArrowUp : ArrowDown : ArrowDownUp;
              return <th key={index} scope="col" aria-sort={active ? sort.direction === "asc" ? "ascending" : "descending" : "none"}>
                <button type="button" className="table-sort-button" onClick={() => { setSort(current => ({ column: index, direction: current?.column === index && current.direction === "asc" ? "desc" : "asc" })); setPage(0); }} aria-label={`Sort by ${h} ${active && sort.direction === "asc" ? "descending" : "ascending"}`}>{h}<Icon size={14} aria-hidden="true" /></button>
              </th>;
            })}
          </tr>
        </thead>
        <tbody>
          {visibleRows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {pageCount > 1 && <nav className="account-week-pagination" aria-label="Table pages">
      <button type="button" className="secondary" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>← Previous</button>
      <span aria-live="polite">Showing {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, sortedRows.length)} of {sortedRows.length} · Page {currentPage + 1} of {pageCount}</span>
      <button type="button" className="secondary" disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)}>Next →</button>
    </nav>}
  </>;
}
export function ServerPagination({ page, pageCount, count, pageSize, setPage }: { page: number; pageCount: number; count: number; pageSize: number; setPage: (page: number) => void }) {
  if (pageCount <= 1) return null;
  return <nav className="account-week-pagination" aria-label="Table pages">
    <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
    <span aria-live="polite">Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, count)} of {count} · Page {page} of {pageCount}</span>
    <button type="button" className="secondary" disabled={page >= pageCount} onClick={() => setPage(page + 1)}>Next →</button>
  </nav>;
}
export function Modal({
  title,
  eyebrow = "STOCKHALE / NEW RECORD",
  children,
  close,
  className = "",
}: {
  title: string;
  eyebrow?: string;
  children: ReactNode;
  close: () => void;
  className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); close(); }} className={`modal ${className}`} aria-label={title}>
      <div className="modal-head">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
        </div>
        <button
          className="icon-button"
          onClick={close}
          aria-label="Close dialog"
        >
          <X size={20} />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
export function Stat({
  label,
  value,
  detail,
  accent,
}: {
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
}) {
  return (
    <div className={`stat ${accent ? "accent" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}
