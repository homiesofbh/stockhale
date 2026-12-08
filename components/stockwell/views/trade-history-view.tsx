"use client";
import { ServerPagination, Table } from "@/components/stockwell/ui";
import { money, type Attachment, type Product, type Trade } from "@/lib/stockwell/model";
import type { JSX } from "react";
import { attachmentDownloadUrl } from "@/lib/stockwell/attachment-client";
import { useState } from "react";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { TradeItemValues } from "@/components/stockwell/trade-item-values";
type Props = {
  module: "Purchases" | "Billing";
  query: string;
  from: string;
  to: string;
  status: string;
  paymentMethod: string;
  basicHeaders: string[];
  products: Product[];
  tradeRows: (list: Trade[], supplier?: boolean) => (string | JSX.Element)[][];
  openProduct?: (productId: string) => void;
};
export function TradeHistoryView({
  module,
  query,
  from,
  to,
  status,
  paymentMethod,
  basicHeaders,
  products,
  tradeRows,
  openProduct,
}: Props) {
  const [error, setError] = useState("");
  const result = useServerCollection<Trade>({ collection: module === "Billing" ? "invoices" : "purchases", module, query, from, to, status, paymentMethod, pageSize: 25 });
  const invoices = module === "Billing" ? result.records : [];
  const purchases = module === "Purchases" ? result.records : [];
  const productsById = new Map(products.map(product => [product.id, product]));
  const purchaseRows = purchases.map(p => {
    const row = tradeRows([p], true)[0] || [];
    const items = p.lines.map(line => {
      const product = productsById.get(line.productId);
      return { productId: line.productId, name: product?.name || "Unknown product", quantity: line.qty, unit: line.unit || product?.unit || "piece", gsm: product?.gsm ?? "—", rate: money(line.price), total: money(line.qty * line.price - (line.discount || 0)) };
    });
    const values = (label: string, key: "quantity" | "unit" | "gsm" | "rate" | "total") => <TradeItemValues label={label} values={items.map(item => ({ productId: item.productId, product: item.name, value: item[key] }))} onProduct={openProduct} />;
    row.splice(3, 2, values("Quantity", "quantity"), values("UOM", "unit"));
    row.splice(5, 0, values("GSM", "gsm"), values("Line total", "total"));
    return [...row, links(p.attachments)];
  });
  const links = (attachments: Attachment[] = []) => <>{attachments.map(a => <button key={a.id} className="link" onClick={async () => { try { window.open(await attachmentDownloadUrl(a.key), "_blank", "noopener,noreferrer"); } catch (e) { setError(e instanceof Error ? e.message : "Could not open attachment."); } }}>{a.name}</button>)}</>;
  return (
    <>
      <div className="sub-actions mt-4 mx-2">
        <span>
          {result.count} records
        </span>
        <span className="muted">
          Posting updates stock and balances; drafts have no effect
        </span>
      </div>
      <section className="card">
        {error && <p className="form-error" role="alert">{error}</p>}
        {result.error && <p className="form-error" role="alert">{result.error}</p>}
        <Table
          headers={
            module === "Billing"
              ? basicHeaders
              : [
                  "Purchase",
                  "Supplier",
                  "Quantity",
                  "UOM",
                  "GSM",
                  "Line totals",
                  "Net total",
                  "Status",
                  "Paid",
                  "Balance",
                  "Attachments",
                  "",
                ]
          }
          rows={
            module === "Billing"
              ? tradeRows(invoices)
              : purchaseRows
          }
        />
        <ServerPagination page={result.page} pageCount={result.pageCount} count={result.count} pageSize={result.pageSize} setPage={result.setPage} />
      </section>
    </>
  );
}
