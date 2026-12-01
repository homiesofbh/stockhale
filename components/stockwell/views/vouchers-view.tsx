"use client";
import { useEffect } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp } from "lucide-react";
import { Badge, Modal, ServerPagination, Table } from "@/components/stockwell/ui";
import { csv } from "@/lib/stockwell/downloads";
import { financialRows, money, type FinancialRow, type Store, type Trade } from "@/lib/stockwell/model";
import { canViewFinancialRow } from "@/lib/stockwell/workspace";
import { useRecoverableState } from "../ui-state-recovery";

type Props = {
  s: Store;
  query: string;
  from: string;
  to: string;
  inRange: (date: string) => boolean;
  matches: (...values: unknown[]) => boolean;
  canAccess: (module: string) => boolean;
  canAccessParty: (kind: "Customer" | "Supplier") => boolean;
  openPartyEntries?: (kind: "Customer" | "Supplier", contactId: string) => void;
  openTrade: (trade: Trade) => void;
};

export function VouchersView({ s, query, from, to, inRange, matches, canAccess, canAccessParty = () => false, openPartyEntries, openTrade }: Props) {
  const [page, setPage] = useRecoverableState("vouchers.page", 1);
  const [selected, setSelected] = useRecoverableState<FinancialRow | null>("vouchers.selected-row", null);
  const [sort, setSort] = useRecoverableState<{ column: string; direction: "asc" | "desc" } | null>("vouchers.sort", null);
  const rows = financialRows(s).filter(row => {
    const contact = [...s.customers, ...s.suppliers].find(item => item.id === row.contactId)?.name || "";
    return canViewFinancialRow(row, s, canAccess) && inRange(row.date) && matches(row.reference, row.type, row.head, row.method, contact);
  });
  const valueFor = (row: FinancialRow, column: string): string | number => {
    const contact = [...s.customers, ...s.suppliers].find(item => item.id === row.contactId)?.name || "";
    switch (column) {
      case "Date": return row.date;
      case "Reference": return row.reference || "";
      case "Entry": return row.type;
      case "Account": return row.head;
      case "Contact": return contact;
      case "Method": return row.method;
      case "Amount": return Math.abs(row.amount);
      case "Cash movement": return row.cash;
      case "Bank movement": return row.bank;
      default: return "";
    }
  };
  if (sort) rows.sort((a, b) => {
    const left = valueFor(a, sort.column), right = valueFor(b, sort.column);
    const compared = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
    return (sort.direction === "asc" ? compared : -compared) || a.date.localeCompare(b.date) || (a.reference || "").localeCompare(b.reference || "");
  });
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const visible = rows.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); setSelected(null); }, [query, from, to]);
  const tradeFor = (reference: string) => [...s.invoices, ...s.purchases].find(trade => trade.number === reference);
  const columns = ["Date", "Reference", "Entry", "Account", "Contact", "Method", "Amount", "Cash movement", "Bank movement"];
  const partyName = (name: string, contactId?: string) => {
    const kind = contactId && s.suppliers.some(contact => contact.id === contactId) ? "Supplier" : "Customer";
    return contactId && canAccessParty(kind) && openPartyEntries
      ? <button type="button" className="link" onClick={() => openPartyEntries(kind, contactId)}>{name}</button>
      : name;
  };
  const toCells = (row: FinancialRow) => {
    const contact = [...s.customers, ...s.suppliers].find(item => item.id === row.contactId)?.name || "—";
    return [row.date, row.reference || "—", row.type, row.head, contact, row.method, money(Math.abs(row.amount)), money(row.cash), money(row.bank)];
  };
  return <>
    <div className="page-heading"><div><span className="eyebrow">FINANCIAL REGISTER</span><h1>Vouchers</h1><p>One view of posted bills, receipts, payments, expenses, returns, journals, and bank vouchers. Rows come from StockHale’s existing ledger records.</p></div><div className="journal-register-actions"><Badge>{rows.length} entries</Badge><button className="secondary-button" onClick={() => csv("stockhale-voucher-register", columns, rows.map(toCells))}>Export CSV</button></div></div>
    <section className="card">
        <Table headers={[...columns.map(column => <button key={column} type="button" className="link inline-flex items-center gap-1" onClick={() => { setPage(1); setSort({ column, direction: sort?.column === column && sort.direction === "asc" ? "desc" : "asc" }); }}>{column}{sort?.column === column ? sort.direction === "asc" ? <ArrowUp size={13} aria-hidden="true" /> : <ArrowDown size={13} aria-hidden="true" /> : <ArrowDownUp size={13} aria-hidden="true" />}</button>), "Details"]} headerSortDirections={[...columns.map(column => sort?.column === column ? (sort.direction === "asc" ? "ascending" as const : "descending" as const) : "none" as const), undefined]} empty="No financial entries match these filters." rows={visible.map((row, offset) => {
        const trade = tradeFor(row.reference);
        const cells = toCells(row);
        return [...cells.slice(0, 4), partyName(String(cells[4]), row.contactId), ...cells.slice(5), <span className="journal-register-actions" key={`${row.date}:${row.reference}:${offset}`}><button className="link" onClick={() => setSelected(row)}>View</button>{trade && <button className="link" onClick={() => openTrade(trade)}>Open bill</button>}</span>];
      })} />
      <ServerPagination page={page} pageCount={pageCount} count={rows.length} pageSize={pageSize} setPage={setPage} />
    </section>
    {selected && <Modal title={`${selected.type} · ${selected.reference || "Entry"}`} close={() => setSelected(null)}>
      <Table headers={["Field", "Value"]} rows={[["Date", selected.date], ["Account", selected.head], ["Contact", partyName([...s.customers, ...s.suppliers].find(item => item.id === selected.contactId)?.name || "—", selected.contactId)], ["Method", selected.method], ["Value", money(Math.abs(selected.amount))], ["Cash movement", money(selected.cash)], ["Bank movement", money(selected.bank)]]} />
      {tradeFor(selected.reference) && <button className="primary" onClick={() => openTrade(tradeFor(selected.reference)!)}>Open linked bill</button>}
    </Modal>}
  </>;
}
