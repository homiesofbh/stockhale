import { executeSql, queryOne, runInTransaction } from "./db-helpers";
import type { PoolClient } from "pg";

export type AttachmentMemberRow = {
  owner: string;
  modules: string;
};

type AttachmentsColumnRow = {
  attachments: unknown;
};

type ReservedBytesRow = {
  bytes: string | number;
  previous_size?: string | number;
};

export function attachmentRecordTypeMeta(type: string): {
  collection: "expenses" | "purchases" | "";
  moduleName: "Expenses" | "Purchases" | "";
} {
  if (type === "expense") return { collection: "expenses", moduleName: "Expenses" };
  if (type === "purchase") return { collection: "purchases", moduleName: "Purchases" };
  return { collection: "", moduleName: "" };
}

export async function findAttachmentMember(
  workspaceId: string,
  userId: string,
): Promise<{ role: "owner" | "member"; modules: string[] } | undefined> {
  const row = await queryOne<AttachmentMemberRow>(
    'SELECT w.owner,m.modules FROM workspaces w JOIN members m ON m.workspace=w.id WHERE w.id=$1 AND m."user"=$2',
    workspaceId,
    userId,
  );
  if (!row) return undefined;
  const parsed: unknown = JSON.parse(row.modules || "[]");
  const allowedModules = Array.isArray(parsed)
    ? parsed.filter((item): item is string => typeof item === "string")
    : [];
  return {
    role: row.owner === userId ? "owner" : "member",
    modules: allowedModules,
  };
}

export async function isAttachmentKeyReferenced(
  workspaceId: string,
  key: string,
  modules: string[],
  role: string,
): Promise<boolean> {
  const parts = key.split("/");
  if (parts.length !== 4 || parts[0] !== workspaceId || !parts.every(Boolean)) {
    return false;
  }
  const { collection, moduleName } = attachmentRecordTypeMeta(parts[1]);
  if (!collection || (role !== "owner" && !modules.includes(moduleName))) {
    return false;
  }
  const result = await executeSql(
    "SELECT 1 FROM workspace_records WHERE workspace=$1 AND collection=$2 AND record_id=$3 AND (record->'attachments')::jsonb @> $4::jsonb LIMIT 1",
    [workspaceId, collection, parts[2], JSON.stringify([{ key }])],
  );
  return Boolean(result.rowCount);
}

export async function canDeleteAttachmentKey(
  workspaceId: string,
  key: string,
  modules: string[],
  role: string,
): Promise<boolean> {
  const parts = key.split("/");
  if (parts.length !== 4 || parts[0] !== workspaceId || !parts.every(Boolean)) {
    return false;
  }
  const { collection, moduleName } = attachmentRecordTypeMeta(parts[1]);
  if (!collection || (role !== "owner" && !modules.includes(moduleName))) {
    return false;
  }
  const record = await queryOne<AttachmentsColumnRow>(
    "SELECT record->'attachments' AS attachments FROM workspace_records WHERE workspace=$1 AND collection=$2 AND record_id=$3",
    workspaceId,
    collection,
    parts[2],
  );
  const attachments = record?.attachments;
  const attachmentExists =
    Array.isArray(attachments) &&
    attachments.some(
      (item) =>
        Boolean(item) &&
        typeof item === "object" &&
        (item as { key?: unknown }).key === key,
    );
  return !attachmentExists || role === "owner";
}

export async function runAttachmentQuotaTransaction<T>(
  workspaceId: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return runInTransaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `stockwell:attachment-quota:${workspaceId}`,
    ]);
    await db.query("DELETE FROM attachment_upload_reservations WHERE expires <= $1", [
      Date.now(),
    ]);
    return fn(db);
  });
}

export async function getReservedAttachmentBytes(
  db: PoolClient,
  workspaceId: string,
  excludeKey: string,
): Promise<{ otherBytes: number; previousSize: number }> {
  const reserved = await db.query<ReservedBytesRow>(
    "SELECT COALESCE(SUM(size) FILTER (WHERE object_key<>$2), 0)::bigint AS bytes, COALESCE(MAX(size) FILTER (WHERE object_key=$2), 0)::bigint AS previous_size FROM attachment_upload_reservations WHERE workspace=$1",
    [workspaceId, excludeKey],
  );
  return {
    otherBytes: Number(reserved.rows[0]?.bytes ?? 0),
    previousSize: Number(reserved.rows[0]?.previous_size ?? 0),
  };
}

export async function upsertAttachmentReservation(
  db: PoolClient,
  workspaceId: string,
  key: string,
  size: number,
  expiresAt: number,
): Promise<void> {
  await db.query(
    "INSERT INTO attachment_upload_reservations(workspace, object_key, size, expires) VALUES($1,$2,$3,$4) ON CONFLICT(object_key) DO UPDATE SET size=GREATEST(attachment_upload_reservations.size, EXCLUDED.size), expires=EXCLUDED.expires",
    [workspaceId, key, size, expiresAt],
  );
}
