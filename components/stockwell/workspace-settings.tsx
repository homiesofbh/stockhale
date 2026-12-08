"use client";
import Image from "next/image";
import { Check, Copy, Link2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { modules, type Workspace } from "@/lib/stockwell/workspace";
import type { Cache } from "@/lib/stockwell/workspace";
import { orderedUnits, type Store } from "@/lib/stockwell/model";
import { WorkspaceBackup } from "@/components/stockwell/workspace-backup";
import { workspaceRequest } from "@/lib/stockwell/workspace-request";
import type { Audit } from "@/lib/stockwell/workspace";
import { ROUTES } from "@/lib/config/routes";
import type { RecoveryBackup } from "@/lib/stockwell/recovery";
import { useRecoverableState } from "./ui-state-recovery";

type WorkspaceActionResponse = {
  invite?: string;
  backup?: RecoveryBackup;
};

const TIME_ZONES = Intl.supportedValuesOf("timeZone");

export function WorkspaceSettings({
  workspace,
  action,
  cache,
  store,
  commitStore,
}: {
  workspace: Workspace;
  action: (body: unknown) => Promise<WorkspaceActionResponse>;
  cache: Cache;
  store: Store;
  commitStore: (store: Store) => void;
}) {
  const [name, setName] = useRecoverableState("settings.workspace-name", workspace.name),
    [image, setImage] = useRecoverableState<string | undefined>("settings.workspace-image", workspace.image),
    [timeZone, setTimeZone] = useState(workspace.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [invite, setInvite] = useState(""),
    [busy, setBusy] = useState(false),
    [copied, setCopied] = useState(false);
  const inviteInput = useRef<HTMLInputElement>(null);
  const [unitName, setUnitName] = useRecoverableState("settings.unit-name", "");
  const [timeZoneSearch, setTimeZoneSearch] = useState("");
  const [timeZonePickerOpen, setTimeZonePickerOpen] = useState(false);
  const [members, setMembers] = useState(workspace.members);
  const [audit, setAudit] = useState<Audit[]>(workspace.audit);
  const [detailsLoading, setDetailsLoading] = useState(!workspace.members.length);
  const timeZoneSearchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    void workspaceRequest(undefined, undefined, { details: true }).then((details: { members: Workspace["members"]; audit: Audit[] }) => {
      if (active) { setMembers(details.members); setAudit(details.audit); }
    }).catch(() => {
      if (active) setError("Could not load team and audit details. Reopen Settings to retry.");
    }).finally(() => { if (active) setDetailsLoading(false); });
    return () => { active = false; };
  }, [workspace.id]);
  const filteredTimeZones = TIME_ZONES.filter((zone) =>
    zone.toLocaleLowerCase().includes(timeZoneSearch.trim().toLocaleLowerCase()),
  );
  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(invite);
      setCopied(true);
    } catch {
      setCopied(false);
      inviteInput.current?.focus();
      inviteInput.current?.select();
      setNotice("Link selected. Copy it to share with your team member.");
    }
  }
  async function run(body: unknown) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action(body);
      setNotice("Workspace updated.");
      if (result.invite) {
        setCopied(false);
        setInvite(`${location.origin}${ROUTES.teamSignUp}?invite=${encodeURIComponent(result.invite)}`);
        setNotice("Team member added. Share the setup link so they can create their password.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }
  function permissions(f: HTMLFormElement) {
    return new FormData(f).getAll("modules");
  }
  return (
    <section className="settings-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORKSPACE OWNER</span>
          <h1>Settings</h1>
          <p>Your business profile and your team’s access.</p>
        </div>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="settings-grid">
        <section className="panel">
          <h2>Business profile</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run({ action: "settings", name, image, timeZone });
            }}
          >
            <label className="field">
              <span>Business name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={200}
              />
            </label>
            <label className="field">
              <span>Business image (optional · up to 500 KB)</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 500000) {
                    setError("Choose an image under 500 KB.");
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => setImage(String(reader.result));
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            <label className="field">
              <span>Daily activity digest time zone</span>
              <div className="time-zone-picker">
                <button
                  type="button"
                  className="time-zone-picker-trigger"
                  aria-haspopup="listbox"
                  aria-expanded={timeZonePickerOpen}
                  onClick={() => {
                    setTimeZonePickerOpen((open) => !open);
                    setTimeZoneSearch("");
                    requestAnimationFrame(() => timeZoneSearchInput.current?.focus());
                  }}
                >
                  {timeZone}<span aria-hidden="true">⌄</span>
                </button>
                {timeZonePickerOpen && (
                  <div className="time-zone-picker-menu">
                    <input
                      ref={timeZoneSearchInput}
                      value={timeZoneSearch}
                      onChange={(event) => setTimeZoneSearch(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") setTimeZonePickerOpen(false);
                      }}
                      placeholder="Search time zones…"
                      aria-label="Search time zones"
                    />
                    <div role="listbox" aria-label="Available time zones">
                      {filteredTimeZones.map((zone) => (
                        <button
                          type="button"
                          role="option"
                          aria-selected={zone === timeZone}
                          key={zone}
                          onClick={() => {
                            setTimeZone(zone);
                            setTimeZonePickerOpen(false);
                            setTimeZoneSearch("");
                          }}
                        >{zone}</button>
                      ))}
                      {filteredTimeZones.length === 0 && <p>No matching time zones</p>}
                    </div>
                  </div>
                )}
              </div>
              <small>The activity summary is sent daily at 11:58 PM in this time zone. Choose your business’s local time zone.</small>
            </label>
            {image && (
              <div className="store-image-preview">
                <Image src={image} alt="Business image preview" width={72} height={72} unoptimized />
                <button type="button" onClick={() => setImage("")}>
                  Remove image
                </button>
              </div>
            )}
            <button className="primary" disabled={busy}>
              Save business profile
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>Add a team member</h2>
          <p>
            Assign their email and select the modules they can use. They will sign up with that email and choose their own password.
          </p>
          <form
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              void run({
                action: "add-member",
                email: new FormData(e.currentTarget).get("email"),
                modules: permissions(e.currentTarget),
              });
            }}
          >
            <label className="field">
              <span>Member email</span>
              <input type="email" name="email" required />
            </label>
            <div className="permission-grid">
              {modules.filter((m) => m !== "Closing" && m !== "Employees" && (m !== "Production" || workspace.businessType === "manufacturer")).map((m) => (
                <label key={m}>
                  <input type="checkbox" name="modules" value={m} />
                  {m}
                </label>
              ))}
            </div>
            <button disabled={busy} className="primary">
              Add team member
            </button>
          </form>
          {invite && (
            <section className="team-signup-link" aria-label="Team member signup link">
              <div className="team-signup-link-heading">
                <span className="team-link-icon"><Link2 size={18} /></span>
                <div><h3>Member signup link</h3><p>Share with the assigned member · expires in 7 days</p></div>
              </div>
              <div className="team-signup-link-controls">
                <input ref={inviteInput} aria-label="Member signup link" readOnly value={invite} onFocus={(e) => e.target.select()} />
                <button type="button" className="secondary-button" onClick={() => void copyInvite()}>
                  {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy link"}
                </button>
              </div>
              <small role="status">{copied ? "Link copied. Ready to share." : "The member uses their assigned email and creates their own password."}</small>
            </section>
          )}
        </section>
      </div>
      <section className="panel">
        <h2>Team authority</h2>
        {detailsLoading ? <p>Loading team…</p> : members.map((m) => (
          <form
            className="member-authority"
            key={m.id}
            onSubmit={(e) => {
              e.preventDefault();
              void run({
                action: "permissions",
                user: m.id,
                modules: permissions(e.currentTarget),
              });
            }}
          >
            <h3>
              {m.name}{" "}
              <small>
                {m.email} · {m.role}
              </small>
            </h3>
            {m.role === "owner" ? (
              <p>Full workspace authority.</p>
            ) : (
              <>
                <div className="permission-grid">
                  {modules.filter((module) => module !== "Closing").map((module) => (
                    <label key={module}>
                      <input
                        type="checkbox"
                        name="modules"
                        value={module}
                        defaultChecked={m.modules.includes(module)}
                      />
                      {module}
                    </label>
                  ))}
                </div>
                <button disabled={busy}>Save permissions</button>
              </>
            )}
          </form>
        ))}
      </section>
      <WorkspaceBackup action={action} cache={cache} settings audit={audit} />
      <section className="panel">
        <h2>Units of measure (UOM)</h2>
        <p>Manage the units available when creating products, including textile units such as yards.</p>
        <form className="form-grid uom-form" onSubmit={e => {
          e.preventDefault();
          const unit = unitName.trim().toLowerCase();
          if (!unit || (store.units || []).some(existing => existing.trim().toLowerCase() === unit)) return;
          commitStore({ ...store, units: [...(store.units || []), unit] });
          setUnitName(""); setNotice("Measurement unit added.");
        }}>
          <label className="field"><span>New UOM</span><input value={unitName} onChange={e => setUnitName(e.target.value)} placeholder="e.g. yard, roll, bundle" maxLength={40} required /></label>
          <button className="primary">Add unit</button>
        </form>
        <div className="uom-list">{orderedUnits(store.units).map(unit => <span key={unit} className="badge">{unit}</span>)}</div>
      </section>
      <section className="panel">
        <h2>Previous browser records</h2>
        <p>
          Import records from the earlier StockHale version into a new empty
          workspace. The original browser copy is retained.
        </p>
        <button
          disabled={busy || workspace.revision !== 0}
          onClick={() => {
            const raw = localStorage.getItem("stockwell.retail.v1");
            if (!raw) {
              setError("No previous records found in this browser.");
              return;
            }
            try {
              void run({ action: "import", store: JSON.parse(raw) });
            } catch {
              setError("Previous records could not be read.");
            }
          }}
        >
          Import previous records
        </button>
      </section>
      <section className="panel">
        <h2>Email notifications</h2>
        <p>
          {workspace.emailConfigured
            ? `Resend is configured. Record changes are grouped into one daily email at 11:58 PM (${timeZone}).`
            : "Resend is not configured yet. Set RESEND_API_KEY and RESEND_FROM on the server. Alerts are kept in the email outbox."}
        </p>
        <button
          disabled={busy}
          onClick={() => void run({ action: "retry-email" })}
        >
          Retry due email notifications
        </button>
      </section>
    </section>
  );
}
