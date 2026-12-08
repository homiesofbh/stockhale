"use client";
import { Badge, ServerPagination, SortableHeader, Stat, Table, type TableSort } from "@/components/stockwell/ui";
import { money, type Movement, type Product, type ProductionRun, type Store, type Trade } from "@/lib/stockwell/model";
import { ArrowDownLeft, ArrowUpRight, Package, ReceiptText } from "lucide-react";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";

type Props = { s: Store; product: Product; openStockReport?: () => void; canAccessParty: (kind: "Customer" | "Supplier") => boolean; openPartyEntries?: (kind: "Customer" | "Supplier", contactId: string) => void };
function contactName(s: Store, trade: Trade, kind: "purchase" | "sale") {
  const collection = kind === "purchase" ? s.suppliers : s.customers;
  return collection.find((contact) => contact.id === trade.contactId)?.name ||
    (kind === "sale" ? trade.walkInCompany || trade.walkInName || "Walk-in customer" : "Supplier not assigned");
}
export function ProductDetailView({ s, product, openStockReport, canAccessParty, openPartyEntries }: Props) {
  const [movementSort, setMovementSort] = useRecoverableState<TableSort>(`product.${product.id}.movement-sort`, null);
  const [purchaseSort, setPurchaseSort] = useRecoverableState<TableSort>(`product.${product.id}.purchase-sort`, null);
  const [saleSort, setSaleSort] = useRecoverableState<TableSort>(`product.${product.id}.sale-sort`, null);
  const movementPage = useServerCollection<Movement>({ collection: "movements", productId: product.id, sortBy: movementSort?.column, sortDirection: movementSort?.direction, pageSize: 25 });
  const productPage = useServerCollection<Product>({ collection: "products", query: product.id, pageSize: 1 });
  const currentStock = Number((productPage.records[0] as (Product & { currentStock?: number }) | undefined)?.currentStock ?? 0);
  const purchasePage = useServerCollection<Trade>({ collection: "purchases", module: "Inventory", productId: product.id, sortBy: purchaseSort?.column, sortDirection: purchaseSort?.direction, pageSize: 20 });
  const salePage = useServerCollection<Trade>({ collection: "invoices", module: "Inventory", productId: product.id, sortBy: saleSort?.column, sortDirection: saleSort?.direction, pageSize: 20 });
  const outputPage = useServerCollection<ProductionRun>({ collection: "productionRuns", module: "Inventory", productId: product.id, productRole: "output", pageSize: 20 });
  const usagePage = useServerCollection<ProductionRun>({ collection: "productionRuns", module: "Inventory", productId: product.id, productRole: "use", pageSize: 20 });
  const movements = movementPage.records;
  const purchases = purchasePage.records;
  const sales = salePage.records;
  const productionOutput = outputPage.records;
  const productionUse = usagePage.records;
  const lineFor = (trade: Trade) => trade.lines.find((l) => l.productId === product.id);
  const partyName = (trade: Trade, kind: "Customer" | "Supplier") => {
    const name = contactName(s, trade, kind === "Supplier" ? "purchase" : "sale");
    const contactId = trade.contactId;
    return contactId && canAccessParty(kind) && openPartyEntries
      ? <button type="button" className="link" onClick={() => openPartyEntries(kind, contactId)}>{name}</button>
      : name;
  };
  const supplierNames = (product.supplierIds || []).map(id => {
    const supplier = s.suppliers.find(item => item.id === id);
    if (!supplier) return null;
    return canAccessParty("Supplier") && openPartyEntries
      ? <button key={id} type="button" className="link" onClick={() => openPartyEntries("Supplier", id)}>{supplier.name}</button>
      : <span key={id}>{supplier.name}</span>;
  }).filter(Boolean);
  return <div className="product-detail">
    <section className="product-detail-hero"><div className="product-detail-title"><span className="product-icon"><Package size={20} /></span><div><span className="eyebrow">Inventory item</span><h3>{product.name}</h3><p>{product.sku}{product.barcode ? ` · ${product.barcode}` : ""}</p></div></div><Badge tone={currentStock <= product.low ? "amber" : "green"}>{currentStock <= product.low ? "Low stock" : "In stock"}</Badge></section>
    <div className="product-detail-stats"><Stat label="Current stock" value={`${currentStock} ${product.unit || "piece"}`} detail="Available now" accent /><Stat label="Cost price" value={money(product.cost)} detail="Current average cost" /><Stat label="Selling price" value={money(product.price)} detail="Current list price" /><Stat label="Stock value" value={money(currentStock * product.cost)} detail="At cost price" /></div>
    <section className="product-detail-grid"><div className="product-detail-panel"><div className="section-head"><div><h3>Item details</h3><p>Attributes used to identify and search this item.</p></div></div><dl className="detail-list"><div><dt>Colour</dt><dd>{product.color || "—"}</dd></div><div><dt>GSM</dt><dd>{product.gsm ? `${product.gsm} GSM` : "—"}</dd></div><div><dt>Category</dt><dd>{product.category || "—"}</dd></div><div><dt>Packing / location / size</dt><dd>{[product.packing, product.store, product.size].filter(Boolean).join(" · ") || "—"}</dd></div><div><dt>Suppliers</dt><dd>{supplierNames.length ? supplierNames.map((supplier, index) => <span key={index}>{index ? ", " : ""}{supplier}</span>) : "—"}</dd></div><div><dt>Maximum stock</dt><dd>{product.maximum ?? "—"}</dd></div></dl></div><div className="product-detail-panel"><div className="section-head"><div><h3>Latest activity</h3><p>Most recent purchase, production, and sale for this item.</p></div></div><div className="detail-activity"><div><ArrowDownLeft size={16} /><span>Last purchased</span><b>{purchases[0] ? <>{purchases[0].date} · {partyName(purchases[0], "Supplier")}</> : "No purchase recorded"}</b></div>{productionOutput.length > 0 && <div><Package size={16} /><span>Last produced</span><b>{productionOutput[0].date} · {product.unit || "piece"} · {productionOutput[0].reference}</b></div>}{productionUse.length > 0 && <div><ArrowUpRight size={16} /><span>Last used in production</span><b>{productionUse[0].date} · {productionUse[0].reference}</b></div>}<div><ArrowUpRight size={16} /><span>Last sold</span><b>{sales[0] ? <>{sales[0].date} · {partyName(sales[0], "Customer")}</> : "No sale recorded"}</b></div></div></div></section>
    <section className="product-detail-panel"><div className="section-head"><div><h3>Stock history</h3><p>Every quantity change affecting this item.</p></div>{openStockReport && <button className="secondary-button" onClick={openStockReport}>Open stock report</button>}</div><Table headers={[["Date", "date"], ["Movement", "type"], ["Quantity", "qty"], ["Reference", "reference"], ["Reason", "reason"]].map(([label, key]) => <SortableHeader key={key} label={label} column={key} sort={movementSort} setSort={setMovementSort} />)} headerSortDirections={["date", "type", "qty", "reference", "reason"].map(key => movementSort?.column === key ? (movementSort.direction === "asc" ? "ascending" : "descending") : "none")} rows={movements.map((m) => [m.date, <span className="movement-type"><span>{m.qty > 0 ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}</span>{m.type}</span>, <Badge tone={m.qty > 0 ? "green" : "amber"}>{m.qty > 0 ? "+" : ""}{m.qty} {product.unit || "piece"}</Badge>, m.reference || "—", m.reason || "—"])} empty="No stock history for this item" /><ServerPagination page={movementPage.page} pageCount={movementPage.pageCount} count={movementPage.count} pageSize={movementPage.pageSize} setPage={movementPage.setPage} /></section>
    <section className="product-detail-grid"><div className="product-detail-panel"><div className="section-head"><div><h3>Purchasing details</h3><p>Supplier and quantity received.</p></div></div><Table headers={[["Date", "date"], ["Supplier", "contactName"], ["Qty", "lineQty"], ["Cost", "linePrice"]].map(([label, key]) => <SortableHeader key={key} label={label} column={key} sort={purchaseSort} setSort={setPurchaseSort} />)} headerSortDirections={["date", "contactName", "lineQty", "linePrice"].map(key => purchaseSort?.column === key ? (purchaseSort.direction === "asc" ? "ascending" : "descending") : "none")} rows={purchases.map((t) => { const l = lineFor(t); return [t.date, partyName(t, "Supplier"), `${l?.qty ?? 0} ${product.unit || "piece"}`, money(l?.price ?? 0)]; })} empty="No purchases recorded" /><ServerPagination page={purchasePage.page} pageCount={purchasePage.pageCount} count={purchasePage.count} pageSize={purchasePage.pageSize} setPage={purchasePage.setPage} /></div><div className="product-detail-panel"><div className="section-head"><div><h3>Sales details</h3><p>Which party received the item.</p></div></div><Table headers={[["Date", "date"], ["Party", "contactName"], ["Invoice", "number"], ["Qty", "lineQty"]].map(([label, key]) => <SortableHeader key={key} label={label} column={key} sort={saleSort} setSort={setSaleSort} />)} headerSortDirections={["date", "contactName", "number", "lineQty"].map(key => saleSort?.column === key ? (saleSort.direction === "asc" ? "ascending" : "descending") : "none")} rows={sales.map((t) => { const l = lineFor(t); return [t.date, partyName(t, "Customer"), <span className="movement-type"><ReceiptText size={14} />{t.number}</span>, `${l?.qty ?? 0} ${product.unit || "piece"}`]; })} empty="No sales recorded" /><ServerPagination page={salePage.page} pageCount={salePage.pageCount} count={salePage.count} pageSize={salePage.pageSize} setPage={salePage.setPage} /></div></section>
  </div>;
}
