import { randomUUID } from "node:crypto";
import { emptyStore, normalizeStore, type Store } from "@/lib/stockwell/model";
import type { Audit, Member } from "@/lib/stockwell/workspace";
import { executeSql, queryMany, queryOne } from "./db-helpers";

export type WorkspaceRow = {
  id: string;
  name: string;
  owner: string;
  store: string;
  image: string;
  revision: number | string;
  records_ready: boolean;
  business_type: "retail" | "manufacturer" | null;
  time_zone: string | null;
  subscription: string;
  plan_active: boolean | null;
  plan_activated_at: string | Date | null;
  plan_expires_at: string | Date | null;
  trial_started_at: string | Date | null;
  access_revoked_at: string | Date | null;
  country_code: string | null;
};

export type WorkspaceRevisionRow = {
  id: string;
  revision: number | string;
  plan_active: boolean | null;
  plan_expires_at: string | Date | null;
  trial_started_at: string | Date | null;
  access_revoked_at: string | Date | null;
};

export type WorkspaceIdentityRow = {
  id: string;
  owner: string;
};

export type MemberModulesRow = {
  modules: string;
};

export type MemberWithUserRow = {
  id: string;
  name: string;
  email: string;
  modules: string;
};

export type EventRow = {
  id: string;
  actor: string;
  module: string;
  action: string;
  records: string;
  occurredAt: string;
  receivedAt: string;
  emailStatus: string;
  location: string;
};

export type InviteRow = {
  token: string;
  workspace: string;
  email: string;
  modules: string;
  expires: number | string;
};

export type LimitRow = {
  count: number;
};

export type WorkspaceRecordRow = {
  collection: string;
  record_id: string;
  ordinal: number;
  record: unknown;
};

export type ReadEventRow = {
  event: string;
};

export type CredentialRow = {
  password: string | null;
};

export type ExistingEventWorkspaceRow = {
  id: string;
  workspace: string;
};

export type RecoveryPointRow = {
  records: string;
};

export async function consumeRateLimit(
  key: string,
  windowMs: number,
): Promise<number> {
  const now = Date.now();
  await executeSql("DELETE FROM limits WHERE expires <= $1", [now]);
  const limit = await queryOne<LimitRow>(
    `INSERT INTO limits(key,count,expires) VALUES($1,1,$2)
     ON CONFLICT(key) DO UPDATE SET
       count=CASE WHEN limits.expires <= $3 THEN 1 ELSE limits.count+1 END,
       expires=CASE WHEN limits.expires <= $3 THEN $2 ELSE limits.expires END
     RETURNING count`,
    key,
    now + windowMs,
    now,
  );
  return Number(limit?.count ?? 0);
}

export async function deleteRateLimit(key: string): Promise<void> {
  await executeSql("DELETE FROM limits WHERE key=$1", [key]);
}

export async function findWorkspaceByUserId(
  userId: string,
  lock = false,
): Promise<WorkspaceRow | undefined> {
  return queryOne<WorkspaceRow>(
    'SELECT workspaces.* FROM workspaces JOIN members ON members.workspace=workspaces.id WHERE members."user"=$1' +
      (lock ? " FOR UPDATE OF workspaces" : ""),
    userId,
  );
}

export async function findWorkspaceRevisionByUserId(
  userId: string,
): Promise<WorkspaceRevisionRow | undefined> {
  return queryOne<WorkspaceRevisionRow>(
    'SELECT w.id,w.revision,w.plan_active,w.plan_expires_at,w.trial_started_at,w.access_revoked_at FROM workspaces w JOIN members m ON m.workspace=w.id WHERE m."user"=$1',
    userId,
  );
}

export async function findWorkspaceIdentityByUserId(
  userId: string,
): Promise<WorkspaceIdentityRow | undefined> {
  return queryOne<WorkspaceIdentityRow>(
    'SELECT id,owner FROM workspaces JOIN members ON members.workspace=workspaces.id WHERE members."user"=$1',
    userId,
  );
}

export async function findMemberModules(
  workspaceId: string,
  userId: string,
): Promise<string[]> {
  const record = await queryOne<MemberModulesRow>(
    'SELECT modules FROM members WHERE workspace=$1 AND "user"=$2',
    workspaceId,
    userId,
  );
  const parsed: unknown = JSON.parse(record?.modules || "[]");
  return Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === "string")
    : [];
}

export async function findWorkspaceMembers(
  workspaceId: string,
  ownerId: string,
): Promise<Member[]> {
  const rows = await queryMany<MemberWithUserRow>(
    'SELECT users.id,users.name,users.email,members.modules FROM users JOIN members ON members."user"=users.id WHERE members.workspace=$1',
    workspaceId,
  );
  return rows.map((item) => {
    const parsed: unknown = JSON.parse(item.modules || "[]");
    const allowedModules = Array.isArray(parsed)
      ? parsed.filter((m): m is string => typeof m === "string")
      : [];
    return {
      id: item.id,
      name: item.name,
      email: item.email,
      role: ownerId === item.id ? "owner" : "member",
      modules: allowedModules,
    };
  });
}

export async function findRecentAuditEvents(
  workspaceId: string,
  limit = 300,
): Promise<Audit[]> {
  const rows = await queryMany<EventRow>(
    'SELECT id,actor,module,action,records,"occurredAt","receivedAt","emailStatus",location FROM events WHERE workspace=$1 ORDER BY "receivedAt" DESC LIMIT $2',
    workspaceId,
    limit,
  );
  return rows.map(toAuditDto);
}

export async function findAllAuditEvents(workspaceId: string): Promise<Audit[]> {
  const rows = await queryMany<EventRow>(
    'SELECT id,actor,module,action,records,"occurredAt","receivedAt","emailStatus",location FROM events WHERE workspace=$1 ORDER BY "receivedAt" DESC,id DESC',
    workspaceId,
  );
  return rows.map(toAuditDto);
}

export function toAuditDto(row: EventRow): Audit {
  return {
    id: row.id,
    actor: row.actor,
    module: row.module,
    action: row.action,
    records: row.records,
    occurredAt: row.occurredAt,
    receivedAt: row.receivedAt,
    emailStatus: row.emailStatus,
    location: row.location,
  };
}

export async function findReadEvent(
  workspaceId: string,
  userId: string,
): Promise<string> {
  const row = await queryOne<ReadEventRow>(
    'SELECT event FROM reads WHERE workspace=$1 AND "user"=$2',
    workspaceId,
    userId,
  );
  return row?.event || "";
}

export async function upsertReadEvent(
  workspaceId: string,
  userId: string,
  eventId: string,
): Promise<void> {
  await executeSql(
    'INSERT INTO reads VALUES($1,$2,$3) ON CONFLICT(workspace,"user") DO UPDATE SET event=EXCLUDED.event',
    [workspaceId, userId, eventId],
  );
}

export async function insertAuditEvent(params: {
  id?: string;
  workspaceId: string;
  actorName: string;
  actorEmail: string;
  module: string;
  action: string;
  records: string;
  occurredAt?: string;
  location?: string;
}): Promise<void> {
  const location =
    typeof params.location === "string" && params.location.length <= 120
      ? params.location
      : "Unavailable";
  await executeSql(
    'INSERT INTO events(id,workspace,actor,module,action,records,"occurredAt","receivedAt",location) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [
      params.id || randomUUID(),
      params.workspaceId,
      `${params.actorName} <${params.actorEmail}>`,
      params.module,
      params.action,
      params.records,
      params.occurredAt || new Date().toISOString(),
      new Date().toISOString(),
      location,
    ],
  );
}

export async function hasWorkspaceEvent(
  eventId: string,
  workspaceId: string,
): Promise<boolean> {
  const found = await queryOne<{ id: string }>(
    "SELECT id FROM events WHERE id=$1 AND workspace=$2",
    eventId,
    workspaceId,
  );
  return Boolean(found);
}

export async function findEventsByIds(
  ids: string[],
): Promise<ExistingEventWorkspaceRow[]> {
  return queryMany<ExistingEventWorkspaceRow>(
    "SELECT id,workspace FROM events WHERE id=ANY($1::text[])",
    ids,
  );
}

export async function bulkInsertRestoredAuditEvents(
  workspaceId: string,
  events: Audit[],
): Promise<void> {
  for (let offset = 0; offset < events.length; offset += 500) {
    await executeSql(
      `INSERT INTO events(id,workspace,actor,module,action,records,"occurredAt","receivedAt","emailStatus",location)
       SELECT e.id,$1,e.actor,e.module,e.action,e.records,e."occurredAt",e."receivedAt",'sent',COALESCE(e.location,'Unavailable')
       FROM jsonb_to_recordset($2::jsonb) AS e(id text,actor text,module text,action text,records text,"occurredAt" text,"receivedAt" text,location text)`,
      [workspaceId, JSON.stringify(events.slice(offset, offset + 500))],
    );
  }
}

export async function findRecoveryPoint(
  eventId: string,
  workspaceId: string,
): Promise<RecoveryPointRow | undefined> {
  return queryOne<RecoveryPointRow>(
    "SELECT records FROM events WHERE id=$1 AND workspace=$2 AND action=ANY($3::text[])",
    eventId,
    workspaceId,
    ["Pre-restore safety snapshot", "Development cleanup pre-reset snapshot"],
  );
}

export async function findOwnerCredentialPassword(
  ownerId: string,
): Promise<string | null> {
  const account = await queryOne<CredentialRow>(
    'SELECT password FROM auth_accounts WHERE "userId"=$1 AND "providerId"=$2 LIMIT 1',
    ownerId,
    "credential",
  );
  return account?.password ?? null;
}

export async function isWorkspaceMember(
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const found = await queryOne<{ user: string }>(
    'SELECT "user" FROM members WHERE workspace=$1 AND "user"=$2',
    workspaceId,
    userId,
  );
  return Boolean(found);
}

export async function findInviteForSignup(
  tokenDigest: string,
  mail: string,
  now: number,
): Promise<InviteRow | undefined> {
  return queryOne<InviteRow>(
    "SELECT * FROM invites WHERE token=$1 AND email=$2 AND expires>$3 FOR UPDATE",
    tokenDigest,
    mail,
    now,
  );
}

export async function deleteInviteByToken(tokenDigest: string): Promise<void> {
  await executeSql("DELETE FROM invites WHERE token=$1", [tokenDigest]);
}

export async function replaceWorkspaceInvite(params: {
  tokenDigest: string;
  workspaceId: string;
  email: string;
  modules: string[];
  expires: number;
}): Promise<void> {
  await executeSql("DELETE FROM invites WHERE workspace=$1 AND email=$2", [
    params.workspaceId,
    params.email,
  ]);
  await executeSql("INSERT INTO invites VALUES($1,$2,$3,$4,$5)", [
    params.tokenDigest,
    params.workspaceId,
    params.email,
    JSON.stringify(params.modules),
    params.expires,
  ]);
}

export async function findUserByEmail(mail: string): Promise<{ id: string } | undefined> {
  return queryOne<{ id: string }>("SELECT id FROM users WHERE email=$1", mail);
}

export async function insertWorkspaceMember(
  workspaceId: string,
  userId: string,
  modulesJson: string,
): Promise<void> {
  await executeSql(
    'INSERT INTO members(workspace,"user",modules) VALUES($1,$2,$3)',
    [workspaceId, userId, modulesJson],
  );
}

export async function createWorkspace(params: {
  id: string;
  name: string;
  ownerId: string;
  countryCode: string | null;
  initialModules: readonly string[];
}): Promise<void> {
  await executeSql(
    "INSERT INTO workspaces(id,name,owner,store,trial_started_at,subscription,plan_active,country_code) VALUES($1,$2,$3,$4,NOW(),'Growth',FALSE,$5)",
    [
      params.id,
      params.name,
      params.ownerId,
      JSON.stringify(emptyStore()),
      params.countryCode,
    ],
  );
  await insertWorkspaceMember(
    params.id,
    params.ownerId,
    JSON.stringify(params.initialModules),
  );
}

export async function backfillWorkspaceCountry(
  ownerId: string,
  countryCode: string,
): Promise<void> {
  await executeSql(
    "UPDATE workspaces SET country_code=COALESCE(country_code,$1) WHERE owner=$2",
    [countryCode, ownerId],
  );
}

export async function incrementWorkspaceRevisionIfMatches(
  workspaceId: string,
  expectedRevision: number,
): Promise<boolean> {
  const result = await executeSql(
    "UPDATE workspaces SET revision=revision+1 WHERE id=$1 AND revision=$2",
    [workspaceId, expectedRevision],
  );
  return Boolean(result.rowCount);
}

export async function updateWorkspaceSettings(params: {
  workspaceId: string;
  name: string;
  image: string;
  timeZone: string;
}): Promise<void> {
  await executeSql(
    "UPDATE workspaces SET name=$1,image=$2,time_zone=$3 WHERE id=$4",
    [params.name, params.image, params.timeZone, params.workspaceId],
  );
}

export async function setWorkspaceBusinessType(
  workspaceId: string,
  businessType: "retail" | "manufacturer",
): Promise<void> {
  await executeSql(
    "UPDATE workspaces SET business_type=$1 WHERE id=$2 AND business_type IS NULL",
    [businessType, workspaceId],
  );
}

export async function updateMemberModules(
  workspaceId: string,
  userId: string,
  allowedModules: string[],
): Promise<boolean> {
  const result = await executeSql(
    'UPDATE members SET modules=$1 WHERE workspace=$2 AND "user"=$3',
    [JSON.stringify(allowedModules), workspaceId, userId],
  );
  return Boolean(result.rowCount);
}

function getCollectionValue(store: Partial<Store>, key: string): unknown {
  return (store as Record<string, unknown>)[key];
}

function recordIdentifier(record: unknown, ordinal: number): string {
  if (record && typeof record === "object") {
    const candidate = record as { id?: unknown; name?: unknown };
    if (candidate.id !== undefined && candidate.id !== null) {
      return String(candidate.id);
    }
    if (candidate.name !== undefined && candidate.name !== null) {
      return String(candidate.name);
    }
  }
  return `#${ordinal}`;
}

export async function loadWorkspaceStore(w: WorkspaceRow): Promise<Store> {
  if (!w.records_ready) return normalizeStore(JSON.parse(w.store));
  const records = await queryMany<WorkspaceRecordRow>(
    "SELECT collection,record_id,ordinal,record FROM workspace_records WHERE workspace=$1 ORDER BY collection,ordinal",
    w.id,
  );
  const store: Record<string, unknown> = { version: 1 };
  // An absent row means an empty collection, including configurable lists.
  // Applying emptyStore defaults here would resurrect deleted categories,
  // heads or units after a reload.
  for (const [key, value] of Object.entries(normalizeStore(emptyStore()))) {
    if (Array.isArray(value)) store[key] = [];
  }
  for (const item of records) {
    const existing = store[item.collection];
    if (Array.isArray(existing)) {
      existing.push(item.record);
    } else {
      store[item.collection] = [item.record];
    }
  }
  return normalizeStore({ ...emptyStore(), ...store, version: 1 } as Store);
}

export async function persistWorkspaceStore(
  w: WorkspaceRow,
  before: Store,
  store: Store,
  revision: number,
): Promise<void> {
  const entries: {
    collection: string;
    id: string;
    ordinal: number;
    record: unknown;
  }[] = [];
  const removed: { collection: string; id: string }[] = [];
  // Seed every record on the first write, including unchanged default lists.
  const baseline: Partial<Store> = w.records_ready ? before : { version: 1 };
  const collections = new Set([...Object.keys(baseline), ...Object.keys(store)]);

  const recordsById = (records: unknown) => {
    const result = new Map<string, { record: unknown; ordinal: number }>();
    if (!Array.isArray(records)) return result;
    records.forEach((record, ordinal) => {
      const base = recordIdentifier(record, ordinal);
      const id = result.has(base) ? `${base}#${ordinal}` : base;
      result.set(id, { record, ordinal });
    });
    return result;
  };

  for (const collection of collections) {
    const beforeRecords = recordsById(getCollectionValue(baseline, collection));
    const nextRecords = recordsById(getCollectionValue(store, collection));
    for (const [id] of beforeRecords) {
      if (!nextRecords.has(id)) removed.push({ collection, id });
    }
    for (const [id, next] of nextRecords) {
      const prior = beforeRecords.get(id);
      if (
        !prior ||
        prior.ordinal !== next.ordinal ||
        JSON.stringify(prior.record) !== JSON.stringify(next.record)
      ) {
        entries.push({ collection, id, ordinal: next.ordinal, record: next.record });
      }
    }
  }

  for (const entry of removed) {
    await executeSql(
      "DELETE FROM workspace_records WHERE workspace=$1 AND collection=$2 AND record_id=$3",
      [w.id, entry.collection, entry.id],
    );
  }
  if (entries.length) {
    await executeSql(
      `INSERT INTO workspace_records(workspace,collection,record_id,ordinal,record)
       SELECT $1,e.collection,e.record_id,e.ordinal,e.record FROM json_to_recordset($2::json)
       AS e(collection text,record_id text,ordinal integer,record json)
       ON CONFLICT(workspace,collection,record_id) DO UPDATE SET ordinal=EXCLUDED.ordinal,record=EXCLUDED.record
       WHERE workspace_records.ordinal IS DISTINCT FROM EXCLUDED.ordinal OR workspace_records.record::text IS DISTINCT FROM EXCLUDED.record::text`,
      [
        w.id,
        JSON.stringify(
          entries.map(({ collection, id, ordinal, record }) => ({
            collection,
            record_id: id,
            ordinal,
            record,
          })),
        ),
      ],
    );
  }
  await executeSql(
    "UPDATE workspaces SET revision=$1,records_ready=TRUE WHERE id=$2",
    [revision, w.id],
  );
}
