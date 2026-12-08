"use client";
import { BarcodeInput } from "@/components/stockwell/barcode-input";
import { GlassSelect } from "@/components/stockwell/glass-select";
import { Field, NumericInput} from "@/components/stockwell/ui";
import { availableContactCreditSources, balance, findProductByCode, isSettledPayment, money, paid, recordPayment, recordReturn, roundQty, subtotal, today, total, uid, type Store, type Trade, type Product, type ReturnRecord } from "@/lib/stockwell/model";
import type { Dispatch, SetStateAction } from "react";
import { useState, type FormEvent } from "react";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";
import { ServerPagination } from "@/components/stockwell/ui";

type Props = {
  submit: (e: FormEvent<HTMLFormElement>, fn: (data: FormData) => void) => void;
  commit: (next: Store, message: string) => void;
  s: Store;
  text: (f: FormData, key: string) => string;
  returnKind: string;
  selectedTrade: string;
  setReturnKind: Dispatch<SetStateAction<string>>;
  setSelectedTrade: Dispatch<SetStateAction<string>>;
};

type RefundMode = "Refund payment" | "Adjust in ledger" | "Keep as advance";
type ReturnLineDraft = { id: string; productId: string; qty: string };

export function ReturnForm({
  submit,
  commit,
  s,
  text,
  returnKind,
  selectedTrade,
  setReturnKind,
  setSelectedTrade,
}: Props) {
  const [returnLines, setReturnLines] = useRecoverableState<ReturnLineDraft[]>("form.return.lines", [
    { id: uid(), productId: "", qty: "" },
  ]);
  const [scan, setScan] = useRecoverableState("form.return.scan", "");
  const [scanError, setScanError] = useState("");
  const [refundMode, setRefundMode] = useRecoverableState<RefundMode>("form.return.refund-mode", "Refund payment");
  const [tradeSearch, setTradeSearch] = useRecoverableState("form.return.trade-search", "");

  const trades = returnKind === "Sales return" ? s.invoices : s.purchases;
  const tradePage = useServerCollection<Trade>({ collection: returnKind === "Sales return" ? "invoices" : "purchases", module: returnKind === "Sales return" ? "Billing" : "Purchases", query: tradeSearch, postedOnly: true, pageSize: 15, enabled: returnKind !== "Damaged stock" });
  const productReturns = useServerCollection<ReturnRecord>({ collection: "returns", tradeId: selectedTrade, pageSize: 1, enabled: !!selectedTrade && returnKind !== "Damaged stock" });
  const postedTrades = tradePage.records;
  const selectedOriginalPage = useServerCollection<Trade>({ collection: returnKind === "Sales return" ? "invoices" : "purchases", module: returnKind === "Sales return" ? "Billing" : "Purchases", tradeId: selectedTrade, pageSize: 1, enabled: !!selectedTrade && returnKind !== "Damaged stock" });
  const selectedOriginal = selectedOriginalPage.records.find((t) => t.id === selectedTrade) || trades.find((t) => t.id === selectedTrade);
  const productPage = useServerCollection<Product>({ collection: "products", query: scan, productIds: returnKind === "Damaged stock" ? [] : selectedOriginal?.lines.map(line => line.productId) || [], pageSize: 100, enabled: returnKind === "Damaged stock" || !!selectedTrade });
  const eligible = productPage.records;
  const selectedLineProducts = new Set(returnLines.map((line) => line.productId).filter(Boolean));
  const availableProducts = (lineProductId: string) =>
    eligible.filter((p) => p.id === lineProductId || !selectedLineProducts.has(p.id));
  const originalParty = selectedOriginal?.contactId
    ? (returnKind === "Sales return" ? s.customers : s.suppliers).find((contact) => contact.id === selectedOriginal.contactId)?.name
    : "Walk-in customer";
  const hasLinkedParty = returnKind !== "Damaged stock" && !!selectedOriginal?.contactId;
  const previewRefund = (() => {
    if (!selectedOriginal || refundMode !== "Refund payment") return undefined;
    const lines = returnLines.filter(line => line.productId && Number(line.qty) > 0);
    if (!lines.length) return undefined;
    try {
      const previewStore = lines.reduce((next, line) => recordReturn(next, {
        id: `preview-${line.id}`, date: today(), kind: returnKind as "Sales return" | "Purchase return" | "Damaged stock",
        tradeId: selectedOriginal.id, productId: line.productId, qty: Number(line.qty), reason: "Preview", amount: 0, cost: 0,
      }), s);
      const value = previewStore.returns.slice(s.returns.length).reduce((sum, item) => sum + item.amount, 0);
      const credit = Math.min(value, Math.max(0, -balance(previewStore, selectedOriginal)));
      const applied = s.payments.filter(payment => payment.advanceApplication && payment.kind === (returnKind === "Sales return" ? "Customer" : "Supplier") && payment.contactId === selectedOriginal.contactId && payment.tradeId === selectedOriginal.id && isSettledPayment(payment))
        .reduce((sum, payment) => sum + payment.amount, 0);
      const originalPaid = paid(s, selectedOriginal);
      const restored = originalPaid > 0 ? Math.min(credit, Math.round(credit * applied / originalPaid * 100) / 100) : 0;
      return { total: credit, cash: Math.round((credit - restored) * 100) / 100, credit: restored };
    } catch { return undefined; }
  })();

  function scanProduct(code = scan) {
    try {
      const match = findProductByCode(productPage.records, code);
      if (!eligible.some((p) => p.id === match.id))
        throw new Error("Select an original transaction containing this product first.");
      if (returnLines.some((line) => line.productId === match.id)) {
        setScan("");
        setScanError("");
        return match.id;
      }
      setReturnLines((lines) => {
        const empty = lines.find((line) => !line.productId);
        return empty
          ? lines.map((line) => line.id === empty.id ? { ...line, productId: match.id } : line)
          : [...lines, { id: uid(), productId: match.id, qty: "" }];
      });
      setScan("");
      setScanError("");
      return match.id;
    } catch (error) {
      setScanError(error instanceof Error ? error.message : "Could not scan product.");
      return false;
    }
  }

  return (
    <form
      onSubmit={(e) =>
        submit(e, (f) => {
          const kind = returnKind as "Sales return" | "Purchase return" | "Damaged stock";
          const original = selectedTrade
            ? (kind === "Sales return" ? s.invoices : s.purchases).find(t => t.id === selectedTrade)
            : undefined;
          const lines = returnLines.filter((line) => line.productId);
          if (!lines.length) throw new Error("Select at least one product to return.");
          if (lines.some((line) => !Number.isFinite(Number(line.qty)) || Number(line.qty) <= 0)) {
            throw new Error("Enter a positive quantity for every selected product.");
          }
          const returned = lines.reduce((next, line) => recordReturn(next, {
            id: uid(),
            date: text(f, "date"),
            kind,
            tradeId: selectedTrade,
            productId: line.productId,
            qty: Number(line.qty),
            reason: text(f, "reason"),
            amount: 0,
            cost: 0,
          }), s);
          const returnValue = returned.returns
            .slice(s.returns.length)
            .reduce((sum, entry) => sum + entry.amount, 0);
          const credit = original ? Math.min(returnValue, Math.max(0, -balance(returned, original))) : 0;
          const originalContactId = original?.contactId || "";
          const hasParty = Boolean(original && originalContactId);
          // Walk-in (no contact) has no ledger to hold a credit, so it is always refunded.
          const canRefund = credit > 0 && (
            hasParty ? refundMode === "Refund payment" : true
          );
          const originalCreditApplied = original ? s.payments
            .filter(payment => payment.advanceApplication && payment.kind === (kind === "Sales return" ? "Customer" : "Supplier") && payment.contactId === original.contactId && payment.tradeId === original.id && isSettledPayment(payment))
            .reduce((sum, payment) => sum + payment.amount, 0) : 0;
          const originalPaid = original ? paid(s, original) : 0;
          const creditRestore = canRefund && hasParty && originalPaid > 0
            ? Math.min(credit, Math.round(credit * originalCreditApplied / originalPaid * 100) / 100)
            : 0;
          const cashRefund = Math.round((credit - creditRestore) * 100) / 100;
          const refundSources = original && hasParty && cashRefund > 0
            ? availableContactCreditSources(returned, kind === "Sales return" ? "Customer" : "Supplier", originalContactId)
                .filter(source => source.tradeId === original.id)
                .flatMap(source => source.amount > 0 ? [{ tradeId: source.tradeId, amount: Math.min(cashRefund, source.amount) }] : [])
            : [];
          let next = canRefund && original
            ? cashRefund > 0 && hasParty ? recordPayment(returned, {
              id: uid(), date: text(f, "date"), kind: kind === "Sales return" ? "Customer" : "Supplier",
              contactId: originalContactId, tradeId: "", accountLevel: true,
              refundSources, amount: -cashRefund, method: text(f, "refundMethod") || "Cash",
              head: kind === "Sales return" ? "Customer payments" : "Supplier payments",
              notes: `Automatic refund for return ${returned.returns.slice(s.returns.length).map(entry => entry.number).filter(Boolean).join(", ")}`,
            }) : cashRefund > 0 ? recordPayment(returned, {
              id: uid(),
              date: text(f, "date"),
              kind: kind === "Sales return" ? "Customer" : "Supplier",
              contactId: originalContactId,
              tradeId: original.id,
              amount: -cashRefund,
              method: text(f, "refundMethod") || "Cash",
              head: kind === "Sales return" ? "Customer payments" : "Supplier payments",
              notes: `Automatic refund for return ${returned.returns.slice(s.returns.length).map(entry => entry.number).filter(Boolean).join(", ")}`,
            }) : returned
            : returned;
          if (canRefund && creditRestore > 0 && original) {
            next = recordPayment(next, {
              id: uid(), date: text(f, "date"), kind: kind === "Sales return" ? "Customer" : "Supplier",
              contactId: originalContactId, tradeId: original.id, amount: -creditRestore,
              method: "Credit adjustment", head: kind === "Sales return" ? "Customer payments" : "Supplier payments",
              notes: `Return credit transferred to advance for ${original.number}`,
            });
            next = recordPayment(next, {
              id: uid(), date: text(f, "date"), kind: kind === "Sales return" ? "Customer" : "Supplier",
              contactId: originalContactId, tradeId: "", advance: true, amount: creditRestore,
              method: "Credit adjustment", head: kind === "Sales return" ? "Customer payments" : "Supplier payments",
              notes: `Return credit held as advance from ${original.number}`,
            });
          }
          const keepAsAdvance = credit > 0 && hasParty && refundMode === "Keep as advance";
          if (keepAsAdvance && original) {
            next = recordPayment(next, {
              id: uid(), date: text(f, "date"), kind: kind === "Sales return" ? "Customer" : "Supplier",
              contactId: originalContactId, tradeId: original.id, amount: -credit,
              method: "Credit adjustment", head: kind === "Sales return" ? "Customer payments" : "Supplier payments",
              notes: `Return credit transferred to advance for ${original.number}`,
            });
            next = recordPayment(next, {
              id: uid(), date: text(f, "date"), kind: kind === "Sales return" ? "Customer" : "Supplier",
              contactId: originalContactId, tradeId: "", advance: true, amount: credit,
              method: "Credit adjustment", head: kind === "Sales return" ? "Customer payments" : "Supplier payments",
              notes: `Return credit held as advance from ${original.number}`,
            });
          }
          commit(
            next,
            canRefund
              ? `Return recorded. ${money(cashRefund)} refunded${creditRestore > 0 ? ` and ${money(creditRestore)} restored to available credit` : ""}.`
              : credit > 0 && hasParty && keepAsAdvance
                ? `Return recorded. ${money(credit)} credit transferred to the party's available advances.`
                : credit > 0 && hasParty
                ? `Return recorded. ${money(credit)} credit left on the party ledger.`
                : "Return / damage recorded. Stock and balances updated.",
          );
        })
      }
    >
      <BarcodeInput value={scan} onChange={setScan} onScan={scanProduct}
        label="Return barcode scanner input" />
      {scanError && <p role="alert" className="form-error">{scanError}</p>}
      <div className="form-grid">
        <Field label="Type">
          <GlassSelect
            value={returnKind}
            onValueChange={(e) => {
              setReturnLines([{ id: uid(), productId: "", qty: "" }]);
              setScanError("");
              setRefundMode("Refund payment");
              setReturnKind(e);
              setSelectedTrade("");
              setTradeSearch("");
            }}
          >
            <option>Sales return</option>
            <option>Purchase return</option>
            <option>Damaged stock</option>
          </GlassSelect>
        </Field>
        <Field label="Date">
          <input type="date" name="date" required defaultValue={today()} min={returnKind === "Damaged stock" ? undefined : selectedOriginal?.date} />
        </Field>
        {returnKind !== "Damaged stock" && (
          <Field label="Original transaction">
            <div>
              <input
                type="search"
                list="return-trade-options"
                required
                placeholder="Search invoice or date…"
                value={tradeSearch}
                onChange={(e) => {
                  const next = e.target.value;
                  const match = postedTrades.find((t) => `${t.number} · ${t.date}` === next);
                  setTradeSearch(next);
                  setSelectedTrade(match?.id || "");
                  setReturnLines([{ id: uid(), productId: "", qty: "" }]);
                  setScanError("");
                }}
                aria-label="Search invoice or date"
              />
      <datalist id="return-trade-options">
                {postedTrades.map((t) => (
                  <option key={t.id} value={`${t.number} · ${t.date}`} />
                ))}
              </datalist>
      <ServerPagination page={tradePage.page} pageCount={tradePage.pageCount} count={tradePage.count} pageSize={tradePage.pageSize} setPage={tradePage.setPage} />
            </div>
          </Field>
        )}
        {selectedOriginal && (
          <div className="return-bill-details" aria-label="Original bill details">
            <div className="return-bill-heading">
              <div>
                <span>Original bill</span>
                <strong>{selectedOriginal.number}</strong>
              </div>
              <small>{selectedOriginal.date}</small>
            </div>
            <div className="return-bill-party">{originalParty || "Walk-in customer"}</div>
            <div className="return-bill-grid">
              <div><span>Subtotal</span><strong>{money(subtotal(selectedOriginal))}</strong></div>
              <div><span>Discount</span><strong>{money(selectedOriginal.discount)}</strong></div>
              <div><span>Tax</span><strong>{selectedOriginal.tax}%</strong></div>
              <div><span>Bill total</span><strong>{money(total(selectedOriginal))}</strong></div>
              <div><span>Paid</span><strong>{money(paid(s, selectedOriginal))}</strong></div>
              <div><span>Balance</span><strong>{money(balance(s, selectedOriginal))}</strong></div>
            </div>
          </div>
        )}
        <div className="return-lines" aria-label="Products to return">
      <div className="return-lines-heading">
            <span>Products to return</span>
            <small>{selectedOriginal ? `${eligible.length} product${eligible.length === 1 ? "" : "s"} from ${selectedOriginal.number}` : "Add one or more products"}</small>
          </div>
          {returnLines.map((line, index) => {
            const lineProduct = productPage.records.find((p) => p.id === line.productId) || s.products.find((p) => p.id === line.productId);
            const originalLines = selectedOriginal?.lines.filter((item) => item.productId === line.productId) || [];
            const originalQty = originalLines.reduce((sum, item) => sum + item.qty, 0);
            const lineReturnedQty = Number((productReturns.meta?.returnedByProduct as Record<string, number> | undefined)?.[line.productId] || 0);
            const lineRemainingQty = selectedOriginal && line.productId ? roundQty(Math.max(0, originalQty - lineReturnedQty)) : undefined;
            const lineUom = lineProduct?.unit || "piece";
            const linePrice = originalLines.reduce((sum, item) => sum + item.qty * item.price, 0) / (originalQty || 1);
            return (
              <div className="return-line" key={line.id}>
                <Field label={`Product ${index + 1}`}><div className="server-select-field">
                  <GlassSelect
                    required
                    value={line.productId}
                    onValueChange={(value) => {
                      setReturnLines((lines) => lines.map((item) => item.id === line.id ? { ...item, productId: value } : item));
                    }}
                  >
                    <option value="">Select product</option>
                    {availableProducts(line.productId).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.unit || "piece"}</option>)}
                  </GlassSelect>
                  <input type="search" aria-label={`Search products for line ${index + 1}`} placeholder="Search products…" value={scan} onChange={event => setScan(event.target.value)} />
                  <ServerPagination page={productPage.page} pageCount={productPage.pageCount} count={productPage.count} pageSize={productPage.pageSize} setPage={productPage.setPage} />
                </div></Field>
                <Field label={`Quantity (${lineUom})`}>
                  <NumericInput data-barcode-quantity={line.productId} min="0.001" max={lineRemainingQty} step="0.001" required value={line.qty} onChange={(e) => setReturnLines((lines) => lines.map((item) => item.id === line.id ? { ...item, qty: e.target.value } : item))} />
                </Field>
                <div className="return-detail">
                  {lineProduct && selectedOriginal ? <>
                    <span>Available from invoice</span>
                    <strong>{lineRemainingQty} {lineUom} · {money(linePrice)} each</strong>
                    <small>Returned so far: {lineReturnedQty} {lineUom}</small>
                  </> : <><span>Unit of measure</span><strong>{lineUom}</strong></>}
                </div>
                {returnLines.length > 1 && <button type="button" className="link return-line-remove" onClick={() => setReturnLines((lines) => lines.filter((item) => item.id !== line.id))}>Remove</button>}
              </div>
            );
          })}
          {eligible.length > returnLines.filter((line) => line.productId).length && <button type="button" className="secondary return-add-line" onClick={() => setReturnLines((lines) => [...lines, { id: uid(), productId: "", qty: "" }])}>+ Add another product</button>}
        </div>
        {hasLinkedParty && (
          <>
            <Field label="If payment is due back">
              <GlassSelect
                value={refundMode}
                onValueChange={(v) => setRefundMode(v as RefundMode)}
              >
                <option>Refund payment</option>
                <option>Adjust in ledger</option>
                <option>Keep as advance</option>
              </GlassSelect>
            </Field>
            {refundMode === "Refund payment" && (
              <>
                {previewRefund && previewRefund.total > 0 && <div className="field-help payment-advance-help" role="status">
                  <strong>Refund split before posting</strong>
                  <div>{money(previewRefund.cash)} returned by the selected method</div>
                  <div>{money(previewRefund.credit)} restored to available {returnKind === "Sales return" ? "customer" : "supplier"} credit</div>
                  <div>Total return credit: {money(previewRefund.total)}</div>
                </div>}
                <Field label="Refund method for cash portion">
                  <GlassSelect name="refundMethod" defaultValue="Cash">
                    <option>Cash</option>
                    <option>Bank</option>
                    {(s.financialAccounts || []).filter(a => a.active !== false).map(a => <option key={a.id}>{a.name}</option>)}
                  </GlassSelect>
                </Field>
              </>
            )}
          </>
        )}
        {returnKind !== "Damaged stock" && selectedOriginal && !selectedOriginal.contactId && (
          <Field label="Refund method (walk-in)">
            <GlassSelect name="refundMethod" defaultValue="Cash">
              <option>Cash</option>
              <option>Bank</option>
              {(s.financialAccounts || []).filter(a => a.active !== false).map(a => <option key={a.id}>{a.name}</option>)}
            </GlassSelect>
          </Field>
        )}
        <Field label="Reason / remarks">
          <input name="reason" required />
        </Field>
      </div>
      <p className="form-hint">
        Returns use the original transaction prices, proportional discounts, and
        taxes. Sales returns put stock back; purchase returns and damage remove
        stock. If a return creates a credit, refund it, leave it on this bill, or
        transfer it to the party's available advances. Walk-in returns are refunded.
      </p>
      <div className="form-foot">
        <button className="primary">Record return / damage</button>
      </div>
    </form>
  );
}
