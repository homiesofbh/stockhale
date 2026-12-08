"use client";
import { descriptions, type Module } from "@/components/stockwell/navigation";
import { GlassSelect } from "@/components/stockwell/glass-select";
import { ServerPagination, Table } from "@/components/stockwell/ui";
import { useWorkspace } from "@/lib/stockwell/use-workspace";
import type { Workspace } from "@/lib/stockwell/workspace";
import { getChangedRecordIdentities, getFirstRecordTarget, getRecordTargets } from "@/lib/stockwell/audit-target";
import { activityRecordSummary } from "@/lib/stockwell/notification-format";
import { X } from "lucide-react";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";
type Props = {
  workspace: ReturnType<typeof useWorkspace>;
  account: Workspace;
  setNotice: Dispatch<SetStateAction<string>>;
  setModule: Dispatch<SetStateAction<Module>>;
  notificationReturn: RefObject<Module>;
  openRecord: (event: Workspace["audit"][number]) => void;
};
export function NotificationsView({
  workspace,
  account,
  setNotice,
  setModule,
  notificationReturn,
  openRecord,
}: Props) {
  const [actorFilter, setActorFilter] = useRecoverableState("notifications.actor-filter", "All users");
  const [moduleFilter, setModuleFilter] = useRecoverableState("notifications.module-filter", "All modules");
  const [from, setFrom] = useRecoverableState("notifications.from", "");
  const [to, setTo] = useRecoverableState("notifications.to", "");
  const activity = useServerCollection<Workspace["audit"][number]>({ collection: "activityLog", actor: actorFilter === "All users" ? "" : actorFilter, moduleFilter: moduleFilter === "All modules" ? "" : moduleFilter, from, to, pageSize: 25 });
  const actors = (activity.meta?.actors as string[] | undefined) || [];
  const modules = (activity.meta?.modules as string[] | undefined) || [];
  const entries = activity.records;
  return (
    <section className="settings-page">
      <div className="page-heading">
        <div>
          <h1>Notifications & activity logs</h1>
          <p>Who changed what, with action and sync times.</p>
          <button
            onClick={() =>
              void workspace
                .action({
                  action: "read",
                  event: account.audit[0]?.id,
                })
                .catch((e) => setNotice(e.message))
            }
          >
            Mark notifications read
          </button>
        </div>
        <button
          className="icon-button"
          aria-label="Close notifications"
          onClick={() => setModule(notificationReturn.current)}
        >
          <X size={22} />
        </button>
      </div>
      <div className="filters">
        <GlassSelect aria-label="Filter activity by user" value={actorFilter} onValueChange={setActorFilter}><option>All users</option>{actors.map(actor => <option key={actor}>{actor}</option>)}</GlassSelect>
        <GlassSelect aria-label="Filter activity by module" value={moduleFilter} onValueChange={setModuleFilter}><option>All modules</option>{modules.map(module => <option key={module}>{module}</option>)}</GlassSelect>
        <label className="field"><span>From date</span><input type="date" value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
        <label className="field"><span>To date</span><input type="date" value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
      </div>
      <Table
        headers={["Who", "Module", "Action", "When", "Email"]}
        rows={entries.map((a) => {
          const openableTargets = getRecordTargets(a.records, a.module);
          const firstTarget = getFirstRecordTarget(a.records, a.module);
          const changedRecords = getChangedRecordIdentities(a.records).flatMap(identity => {
            const rawCollection = Reflect.get(account.store, identity.collection);
            const collection = Array.isArray(rawCollection) ? rawCollection : [];
            const record = collection.find(
              (candidate): candidate is Record<string, unknown> =>
                Boolean(candidate) && typeof candidate === "object" && Reflect.get(candidate, "id") === identity.id,
            );
            const target = openableTargets.find(item => item.collection === identity.collection && item.id === identity.id);
            return record ? [{ ...identity, target, record }] : [];
          });
          return [
          a.actor,
          a.module,
          <div><span>{a.action} {a.module in descriptions && <button className="link" onClick={() => setModule(a.module as Module)}>View module</button>}</span>
            {changedRecords.map(target => {
              const displayId = String(target.record.number || target.record.name || `ID ${target.id.slice(0, 8)}`);
              const summary = activityRecordSummary(target.record, account.store);
              return target.target
                ? <button type="button" key={`${target.collection}:${target.id}`} className="link" onClick={() => openRecord({ ...a, records: `${target.collection}: updated ${target.id} (current record)` })}>
                    Open {target.label}: {displayId}{summary && <small>{summary}</small>}
                  </button>
                : <small key={`${target.collection}:${target.id}`}>{target.label}: {displayId}{summary && <> · {summary}</>}</small>;
            })}
            {!changedRecords.length && firstTarget && <button className="link" onClick={() => openRecord(a)}>Open {firstTarget.label}</button>}
            <details><summary>View record changes</summary><pre className="audit-details">{a.records.length > 12000 ? `${a.records.slice(0, 12000)}… (details truncated)` : a.records}</pre></details>
          </div>,
          <div key={a.id}>
            {new Date(a.occurredAt).toLocaleString()}
            <small>Synced {new Date(a.receivedAt).toLocaleString()}</small>
          </div>,
          a.emailStatus,
        ]; })}
      />
      {activity.error && <p className="form-error" role="alert">{activity.error}</p>}
      <ServerPagination page={activity.page} pageCount={activity.pageCount} count={activity.count} pageSize={activity.pageSize} setPage={activity.setPage} />
    </section>
  );
}
