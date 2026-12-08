"use client";
import { Badge, ServerPagination, SortableHeader, Table, type TableSort } from "@/components/stockwell/ui";
import { assignReturnNumbers, money, type ReturnRecord, type Store, type Trade } from "@/lib/stockwell/model";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";
import type { Dispatch, SetStateAction } from "react";
type Props = {
  s: Store;
  query: string;
  from: string;
  to: string;
  samplePreview?: boolean;
  pName: (id: string) => string;
  setInvoice: Dispatch<SetStateAction<Trade | null>>;
};
export function ReturnsView({ s, query, from, to, pName, setInvoice, samplePreview = false }: Props) {
  const [q, setQ] = useRecoverableState("returns.search", "");
  const [sort, setSort] = useRecoverableState<TableSort>("returns.sort", null);
  const result = useServerCollection<ReturnRecord>({ collection: "returns", query, secondaryQuery: q, from, to, sortBy: sort?.column, sortDirection: sort?.direction, pageSize: 25, enabled: !samplePreview });
  const trades = [...s.invoices, ...s.purchases];
  const returnNumbers = new Map(assignReturnNumbers(s.returns).map(record => [record.id, record.number || ""]));
  const records = samplePreview ? s.returns.filter(record => {
    const trade = trades.find(item => item.id === record.tradeId);
    const product = s.products.find(item => item.id === record.productId);
    const values = [record.id, returnNumbers.get(record.id), record.kind, record.reason, product?.name, trade?.number, product?.unit, record.date].join(" ").toLowerCase();
    return (!query || values.includes(query.toLowerCase())) && (!q.trim() || values.includes(q.trim().toLowerCase())) && (!from || record.date >= from) && (!to || record.date <= to);
  }).reverse().sort((a, b) => {
    if (!sort) return 0;
    const value = (record: typeof a): string | number => {
      if (sort.column === "returnNumber") return returnNumbers.get(record.id) || "";
      if (sort.column === "tradeNumber") return trades.find(trade => trade.id === record.tradeId)?.number || "";
      if (sort.column === "productId") return s.products.find(product => product.id === record.productId)?.name || "";
      if (sort.column === "unit") return s.products.find(product => product.id === record.productId)?.unit || "piece";
      if (sort.column === "unitPrice") return trades.find(trade => trade.id === record.tradeId)?.lines.find(line => line.productId === record.productId)?.price || 0;
      switch (sort.column) {
        case "date": return record.date;
        case "kind": return record.kind;
        case "qty": return record.qty;
        case "amount": return record.amount;
        case "reason": return record.reason;
        default: return "";
      }
    };
    const left = value(a), right = value(b);
    const compared = typeof left === "number" && typeof right === "number" ? left - right : String(left ?? "").localeCompare(String(right ?? ""), undefined, { numeric: true, sensitivity: "base" });
    return sort.direction === "asc" ? compared : -compared;
  }) : result.records;
  const rows = records.map((r) => {
    const trade = trades.find((t) => t.id === r.tradeId);
    const unit = s.products.find((p) => p.id === r.productId)?.unit || "piece";
    const line = trade?.lines.find((l) => l.productId === r.productId);
    return [returnNumbers.get(r.id) || "—", r.date, <Badge key="kind" tone={r.kind === "Damaged stock" ? "amber" : ""}>{r.kind}</Badge>, trade ? <button className="link" aria-label={`Open invoice ${trade.number}`} onClick={() => setInvoice(trade)}>{trade.number}</button> : "—", pName(r.productId), r.qty, unit, line ? money(line.price) : "—", r.kind === "Damaged stock" ? "—" : money(r.amount), r.reason];
  });
  return (
    <section className="card returns-view">
      <div className="toolbar" style={{ marginBottom: 12 }}><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search returns by product, invoice, reason, type…" aria-label="Search returns" /></div>
      <Table
        headers={[["Return", "returnNumber"], ["Date", "date"], ["Type", "kind"], ["Reference", "tradeNumber"], ["Product", "productId"], ["Quantity", "qty"], ["UOM", "unit"], ["Unit price", "unitPrice"], ["Credit adjustment", "amount"], ["Reason", "reason"]].map(([label, key]) => <SortableHeader key={key} label={label} column={key} sort={sort} setSort={setSort} />)}
        headerSortDirections={["returnNumber", "date", "kind", "tradeNumber", "productId", "qty", "unit", "unitPrice", "amount", "reason"].map(key => sort?.column === key ? (sort.direction === "asc" ? "ascending" : "descending") : "none")}
        rows={rows}
      />
      {!samplePreview && result.error && <p className="form-error" role="alert">{result.error}</p>}
      {!samplePreview && <ServerPagination page={result.page} pageCount={result.pageCount} count={result.count} pageSize={result.pageSize} setPage={result.setPage} />}
    </section>
  );
}
