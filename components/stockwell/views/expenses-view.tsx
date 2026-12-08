"use client";
import { Table } from "@/components/stockwell/ui";
import { attachmentDownloadUrl, scheduleAttachmentDeletion } from "@/lib/stockwell/attachment-client";
import { useState } from "react";
import { ArrowDown, ArrowDownUp, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { money, type Attachment, type Expense, type Store } from "@/lib/stockwell/model";
type Props = {
  s: Store;
  inRange: (date: string) => boolean;
  matches: (...values: unknown[]) => boolean;
  category: string;
  open: (name: string) => void;
  owner: boolean;
  memberName: (id?: string, name?: string) => string;
  commit: (next: Store, message: string) => Promise<unknown>;
  workspaceId: string;
  actorId: string;
  onEdit: (expense: Expense) => void;
};
export function ExpensesView({ s, inRange, matches, category, open, owner, memberName, commit, workspaceId, actorId, onEdit }: Props) {
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [sort, setSort] = useState<{ key: string; direction: "asc" | "desc" }>({ key: "date", direction: "desc" });
  async function removeExpense(expense: Expense) {
    if (!owner || deleting || !confirm(`Delete expense from ${expense.date} for ${money(expense.amount)}? This cannot be undone.`)) return;
    setError("");
    setDeleting(true);
    try {
      for (const attachment of expense.attachments || []) {
        if (attachment.status === "uploaded") await scheduleAttachmentDeletion({ workspaceId, actorId, key: attachment.key });
      }
      await commit({ ...s, expenses: s.expenses.filter(item => item.id !== expense.id) }, "Expense deleted.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "The expense could not be deleted. Check your connection and try again.");
    } finally {
      setDeleting(false);
    }
  }
  const links = (attachments: Attachment[] = [], expenseId = "") => <div className="attachment-links">{attachments.map(a => <span className="attachment-link-item" key={a.id}><button className="link" onClick={async () => { try { window.open(await attachmentDownloadUrl(a.key), "_blank", "noopener,noreferrer"); } catch (e) { setError(e instanceof Error ? e.message : "The attachment could not be opened. Check your connection and try again."); } }}>{a.name}</button>{owner && <button className="link" onClick={async () => { if (!confirm("Delete this attachment?")) return; try { await scheduleAttachmentDeletion({ workspaceId, actorId, key: a.key }); await commit({ ...s, expenses: s.expenses.map(e => e.id === expenseId ? { ...e, attachments: (e.attachments || []).filter(x => x.id !== a.id) } : e) }, "Attachment removed. Cleanup will finish after sync."); } catch (e) { setError(e instanceof Error ? e.message : "The attachment could not be removed. Check your connection and try again."); } }}>Delete</button>}</span>)}</div>;
  const visibleExpenses = s.expenses.filter(
    (e) => inRange(e.date) && (category === "All" || e.category === category) && matches(e.category, e.notes, e.head),
  );
  const total = visibleExpenses.reduce((n, e) => n + e.amount, 0);
  const columnValues: Record<string, (expense: Expense) => string | number> = {
    id: expense => expense.id,
    date: expense => expense.date,
    addedBy: expense => memberName(expense.createdBy, expense.createdByName),
    category: expense => expense.category,
    head: expense => expense.head,
    amount: expense => expense.amount,
    method: expense => expense.method,
    notes: expense => expense.notes || "",
    attachments: expense => (expense.attachments || []).map(item => item.name).join(", "),
  };
  const sortedExpenses = visibleExpenses.slice().reverse().sort((a, b) => {
    const left = columnValues[sort.key](a), right = columnValues[sort.key](b);
    const compared = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
    if (compared) return sort.direction === "asc" ? compared : -compared;
    const recency = (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || "") || b.id.localeCompare(a.id);
    return sort.key === "date" && sort.direction === "asc" ? -recency : recency;
  });
  const sortLabel = (key: string, label: string) => {
    const active = sort.key === key;
    const Icon = active ? sort.direction === "asc" ? ArrowUp : ArrowDown : ArrowDownUp;
    return <button type="button" className="table-sort-button" data-sort-direction={active ? sort.direction === "asc" ? "ascending" : "descending" : "none"} onClick={() => setSort(current => ({ key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc" }))} aria-label={`Sort by ${label} ${active && sort.direction === "asc" ? "descending" : "ascending"}`}>{label}<Icon size={14} aria-hidden="true" /></button>;
  };
  return (
    <>
      <section className="inventory-value-summary expense-total-summary" aria-label="Expense total in view">
        <div><span className="eyebrow">Selected records</span><h2>Total expenses in view</h2><p>Based on the current date, category, and search filters.</p></div>
        <div className="inventory-value-amount"><strong>{money(total)}</strong><span>{visibleExpenses.length} expense {visibleExpenses.length === 1 ? "entry" : "entries"}</span></div>
      </section>
      <div className="sub-actions">
        <button
          className="secondary-button"
          onClick={() => open("Expense category")}
        >
          Expense categories
        </button>
      </div>
      <section className="card">
        {error && <p className="form-error" role="alert">{error}</p>}
        <Table
          headers={[
            sortLabel("id", "Expense"),
            sortLabel("date", "Date"),
            sortLabel("addedBy", "Added by"),
            sortLabel("category", "Category"),
            sortLabel("head", "Account head"),
            sortLabel("amount", "Amount"),
            sortLabel("method", "Paid from"),
            sortLabel("notes", "Notes"),
            sortLabel("attachments", "Attachments"),
            ...(owner ? ["Actions"] : []),
          ]}
          rows={sortedExpenses
            .map((e) => [
              e.id,
              e.date,
              memberName(e.createdBy, e.createdByName),
              e.category,
              e.head,
              money(e.amount),
              e.method,
              e.notes || "—",
              links(e.attachments, e.id),
              ...(owner ? [<div className="table-row-actions"><button type="button" className="icon-button" onClick={() => onEdit(e)} aria-label={`Edit expense from ${e.date}`} title="Edit"><Pencil size={16} /></button><button type="button" className="icon-button danger" disabled={deleting} onClick={() => void removeExpense(e)} aria-label={`Delete expense from ${e.date}`} title="Delete"><Trash2 size={14} /></button></div>] : []),
            ])}
        />
      </section>
    </>
  );
}
