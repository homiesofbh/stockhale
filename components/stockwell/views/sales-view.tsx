"use client";
import { Badge, ServerPagination, SortableHeader, Stat, Table, type TableSort } from "@/components/stockwell/ui";
import { GlassSelect } from "@/components/stockwell/glass-select";
import {
  money,
  round,
  subtotal,
  today,
  type Product,
  type Store,
  type Trade,
} from "@/lib/stockwell/model";
import type { Dispatch, SetStateAction } from "react";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";
type Props = {
  from: string;
  to: string;
  setFrom: Dispatch<SetStateAction<string>>;
  setTo: Dispatch<SetStateAction<string>>;
  s: Store;
  query: string;
  status: string;
  paymentMethod: string;
  pName: (id: string) => string;
  preparedBy: (id?: string, name?: string) => string;
  setInvoice: Dispatch<SetStateAction<Trade | null>>;
  setPaper: Dispatch<SetStateAction<"A4" | "80mm" | "58mm">>;
  openPartyEntries?: (contactId: string) => void;
};
export function SalesView({
  from,
  to,
  setFrom,
  setTo,
  s,
  query,
  status,
  paymentMethod,
  pName,
  preparedBy,
  setInvoice,
  setPaper,
  openPartyEntries,
}: Props) {
  const [productId, setProductId] = useRecoverableState("sales.product-filter", "All");
  const [productQuery, setProductQuery] = useRecoverableState("sales.product-query", "");
  const [sort, setSort] = useRecoverableState<TableSort>("sales.sort", null);
  const productPage = useServerCollection<Product>({ collection: "products", query: productQuery, pageSize: 15 });
  const result = useServerCollection<Trade>({ collection: "invoices", module: "Sales", query, from, to, status, paymentMethod, productId: productId === "All" ? "" : productId, sortBy: sort?.column, sortDirection: sort?.direction, pageSize: 20 });
  const selectedInvoices = result.records;
  const selectedLines = selectedInvoices.flatMap(trade => trade.lines.map(line => ({ trade, line })));
  return (
    <>
      <div className="filters"><GlassSelect aria-label="Filter sales by product" value={productId} onValueChange={setProductId}><option value="All">All products</option>{productPage.records.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</GlassSelect><input type="search" aria-label="Search products for sales filter" placeholder="Search products…" value={productQuery} onChange={event => setProductQuery(event.target.value)} /><ServerPagination page={productPage.page} pageCount={productPage.pageCount} count={productPage.count} pageSize={productPage.pageSize} setPage={productPage.setPage} /></div>
      <div className="period-tabs">
        {["All time", "Today", "This week", "This month"].map((label) => (
          <button
            key={label}
            className={
              (label === "All time" && !from && !to) ||
              (label === "Today" && from === today() && to === today())
                ? "selected"
                : ""
            }
            onClick={() => {
              const date = new Date(`${today()}T12:00:00Z`);
              if (label === "All time") {
                setFrom("");
                setTo("");
                return;
              }
              if (label === "This week")
                date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
              if (label === "This month") date.setUTCDate(1);
              setFrom(
                label === "Today" ? today() : date.toISOString().slice(0, 10),
              );
              setTo(today());
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="stats-grid three">
        <Stat
          label="Net sales"
          value={money(result.aggregates?.revenue || 0)}
          detail="After discounts and returns, excluding tax"
          accent
        />
        <Stat
          label="Quantity sold"
          value={String(
            result.aggregates?.quantity || 0,
          )}
          detail="Original units on matching bills"
        />
        <Stat
          label="Sales records"
          value={String(result.count)}
          detail="Every bill is recorded as a sale"
        />
      </div>
      <section className="card">
        {result.error && <p className="form-error" role="alert">{result.error}</p>}
        <Table
          headers={[["Date / Invoice", "date"], ["Prepared by", "createdByName"], ["Customer", "contactName"], ["Product", "lineProduct"], ["Colour / GSM", "lineAttributes"], ["Quantity", "lineQty"], ["UOM", "lineUnit"], ["Selling price", "linePrice"], ["Allocated discount", "lineDiscount"], ["Line total before tax", "lineTotal"]].map(([label, key]) => <SortableHeader key={key + label} label={label} column={key} sort={sort} setSort={setSort} />)}
          headerSortDirections={["date", "createdByName", "contactName", "lineProduct", "lineAttributes", "lineQty", "lineUnit", "linePrice", "lineDiscount", "lineTotal"].map(key => sort?.column === key ? (sort.direction === "asc" ? "ascending" : "descending") : "none")}
          rows={selectedLines.map(({ trade: t, line: l }) => {
              const d = subtotal(t)
                ? round((t.discount * l.qty * l.price) / subtotal(t))
                : 0;
              return [
                <>
                  {t.date}
                  <small><button className="link" onClick={() => { setInvoice(t); setPaper("A4"); }}>{t.number}</button></small>
                </>,
                preparedBy(t.createdBy, t.createdByName),
                t.contactId && openPartyEntries
                  ? <button type="button" className="link" onClick={() => openPartyEntries(t.contactId!)}>{s.customers.find(contact => contact.id === t.contactId)?.name || "Customer"}</button>
                  : [t.walkInName, t.walkInCompany].filter(Boolean).join(" · ") || "Walk-in customer",
                pName(l.productId),
                (() => { const product = s.products.find(item => item.id === l.productId); return [product?.color, product?.gsm ? `${product.gsm} GSM` : ""].filter(Boolean).join(" · ") || "—"; })(),
                l.qty,
                l.unit || s.products.find((p) => p.id === l.productId)?.unit || "piece",
                <span>{money(l.price)}{l.price < l.cost && <><br /><Badge tone="amber">Below cost</Badge></>}</span>,
                money(d),
                money(l.qty * l.price - d),
              ];
            })}
        />
        <ServerPagination page={result.page} pageCount={result.pageCount} count={result.count} pageSize={result.pageSize} setPage={result.setPage} />
      </section>
    </>
  );
}
