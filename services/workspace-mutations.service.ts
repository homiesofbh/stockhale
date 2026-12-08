import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { isDevelopment } from "@/lib/config/env";
import { runInTransaction } from "@/lib/dal/db-helpers";
import {
  bulkInsertRestoredAuditEvents,
  findAllAuditEvents,
  findEventsByIds,
  findOwnerCredentialPassword,
  findRecoveryPoint,
  findUserByEmail,
  hasWorkspaceEvent,
  incrementWorkspaceRevisionIfMatches,
  insertAuditEvent,
  isWorkspaceMember,
  loadWorkspaceStore,
  persistWorkspaceStore,
  replaceWorkspaceInvite,
  setWorkspaceBusinessType,
  updateMemberModules,
  updateWorkspaceSettings,
  upsertReadEvent,
} from "@/lib/dal/workspace.repository";
import type { SessionUserDto, WorkspaceSnapshotDto } from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";
import { validateAccounts } from "@/lib/stockwell/accounts";
import { validateBanks } from "@/lib/stockwell/bank-vouchers";
import { validateJournals } from "@/lib/stockwell/journals";
import { emptyStore, normalizeStore, type Store } from "@/lib/stockwell/model";
import { validateStore } from "@/lib/stockwell/operation-validation";
import { reopenDay } from "@/lib/stockwell/operations";
import {
  backupChecksum,
  validateRecoveryBackup,
  type RecoveryBackup,
} from "@/lib/stockwell/recovery";
import {
  applyStoreDelta,
  createStoreDelta,
  modules,
  prepareSyncChange,
  verifyChange,
  type StoreDelta,
} from "@/lib/stockwell/workspace";
import { emailSchema, requiredText } from "@/lib/validation/auth.schema";
import { isPlainObject } from "@/lib/validation/schema";
import { enforceRateLimit, sha256Hex } from "./auth.service";
import { requireWorkspaceAccess, requireWorkspaceOwner } from "./workspace-access";
import { getMemberRecord, readSnapshot, requireWorkspaceRow } from "./workspace.service";

function validTimeZone(value: unknown): string {
  if (typeof value !== "string" || value.length > 100) {
    throw new AppError("Choose a valid time zone.", 400);
  }
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
  } catch {
    throw new AppError("Choose a valid time zone.", 400);
  }
  return value;
}

function validateModules(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.some(
      (item) =>
        typeof item !== "string" ||
        !(modules as readonly string[]).includes(item),
    )
  ) {
    throw new AppError("Invalid permissions.", 400);
  }
  return [...new Set(value as string[])];
}

export type WorkspaceMutationResult =
  | {
      accepted: string[];
      revision: number;
      canonicalDelta: StoreDelta;
      workspaceId: string;
      needsSnapshot?: boolean;
    }
  | WorkspaceSnapshotDto
  | { backup: RecoveryBackup }
  | { invite: string }
  | Record<string, never>;

type SyncChangePayload = {
  id: string;
  actorId: string;
  occurredAt: string;
  module: string;
  action: string;
  location?: string;
  store?: Store;
  delta?: StoreDelta;
};

function parseSyncChange(raw: unknown): SyncChangePayload {
  if (!isPlainObject(raw)) {
    throw new AppError("Invalid sync change.", 400);
  }
  return {
    id: typeof raw.id === "string" ? raw.id : "",
    actorId: typeof raw.actorId === "string" ? raw.actorId : "",
    occurredAt: typeof raw.occurredAt === "string" ? raw.occurredAt : "",
    module: typeof raw.module === "string" ? raw.module : "",
    action: typeof raw.action === "string" ? raw.action : "",
    location: typeof raw.location === "string" ? raw.location : undefined,
    store: isPlainObject(raw.store) ? (raw.store as Store) : undefined,
    delta: isPlainObject(raw.delta) ? (raw.delta as StoreDelta) : undefined,
  };
}

export async function mutate(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<WorkspaceMutationResult> {
  return runInTransaction(async (): Promise<WorkspaceMutationResult> => {
    const w = await requireWorkspaceRow(user.id, true);
    const currentRevision = Number(w.revision);
    if (body.action !== "business-setup") requireWorkspaceAccess(w);

    if (body.action === "sync") {
      const m = await getMemberRecord(w, user);
      // The browser submits one ordered change at a time so every accepted
      // revision can be acknowledged before later snapshots are attempted.
      if (!Array.isArray(body.changes) || body.changes.length > 1) {
        throw new AppError("Invalid sync batch.", 400);
      }
      const accepted: string[] = [];
      let canonicalDelta: StoreDelta = {};
      const bodyRevision = Number(body.revision);
      if (body.changes.length === 1 && bodyRevision !== currentRevision) {
        const replay = parseSyncChange(body.changes[0]);
        if (
          replay.actorId === user.id &&
          (await hasWorkspaceEvent(replay.id, w.id))
        ) {
          return {
            accepted: [replay.id],
            revision: currentRevision,
            canonicalDelta: {},
            workspaceId: w.id,
            needsSnapshot: true,
          };
        }
        throw new AppError(
          "Records changed on the server. Export pending changes, then resolve the conflict before retrying.",
          409,
        );
      }
      const beforeStore = await loadWorkspaceStore(w);
      let store = beforeStore;
      let revision = currentRevision;
      for (const rawChange of body.changes) {
        const c = parseSyncChange(rawChange);
        if (c.actorId !== user.id) {
          throw new AppError(
            "Sign in as the user who created these pending changes.",
            403,
          );
        }
        if (await hasWorkspaceEvent(c.id, w.id)) {
          return {
            accepted: [c.id],
            revision: currentRevision,
            canonicalDelta: {},
            workspaceId: w.id,
            needsSnapshot: true,
          };
        }
        if (bodyRevision + accepted.length !== revision) {
          throw new AppError(
            "Records changed on the server. Export pending changes, then resolve the conflict before retrying.",
            409,
          );
        }
        if (m.role !== "owner" && !m.modules.includes(c.module)) {
          throw new AppError(
            "Module permission was revoked. Pending records are preserved.",
            403,
          );
        }
        if (c.module === "Production" && w.business_type !== "manufacturer") {
          throw new AppError(
            "Production is available only in manufacturer workspaces.",
            403,
          );
        }
        requiredText(200).parse(c.id);
        requiredText(300).parse(c.action);
        if (!Number.isFinite(Date.parse(c.occurredAt))) {
          throw new AppError("Invalid event time.", 400);
        }
        const submittedStore =
          c.delta && isPlainObject(c.delta)
            ? applyStoreDelta(store, c.delta)
            : c.store
              ? normalizeStore(c.store)
              : (() => {
                  throw new AppError("Invalid sync change.", 400);
                })();
        const validationStartedAt = Date.now();
        const { store: nextStore, records } = prepareSyncChange(
          store,
          { ...c, store: submittedStore },
          {
            actor: m,
            occurredAt: c.occurredAt,
            receivedAt: new Date().toISOString(),
            workspaceId: w.id,
          },
        );
        console.info("Workspace sync validation timing", {
          validationMs: Date.now() - validationStartedAt,
        });
        canonicalDelta = createStoreDelta(submittedStore, nextStore);
        await insertAuditEvent({
          id: c.id,
          workspaceId: w.id,
          actorName: user.name,
          actorEmail: user.email,
          module: c.module,
          action: c.action,
          records,
          occurredAt: c.occurredAt,
          location: c.location,
        });
        store = nextStore;
        revision++;
        accepted.push(c.id);
      }
      const writeStartedAt = Date.now();
      await persistWorkspaceStore(w, beforeStore, store, revision);
      console.info("Workspace sync write timing", {
        writeMs: Date.now() - writeStartedAt,
      });
      return { accepted, revision, canonicalDelta, workspaceId: w.id };
    }

    if (body.action === "reopen-day") {
      const m = await getMemberRecord(w, user);
      if (m.role !== "owner" && !m.modules.includes("Closing")) {
        throw new AppError("You do not have permission for Closing.", 403);
      }
      const password = requiredText(128).parse(body.password);
      await enforceRateLimit(
        `reopen-owner:${sha256Hex(w.owner)}:${sha256Hex(user.id)}`,
        5,
        900_000,
      );
      const storedPassword = await findOwnerCredentialPassword(w.owner);
      if (!storedPassword) {
        throw new AppError("The workspace owner has no password credential.", 400);
      }
      const legacy = /^stockwell-legacy:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(
        storedPassword,
      );
      const matches = legacy
        ? timingSafeEqual(
            scryptSync(password, legacy[1], 64),
            Buffer.from(legacy[2], "hex"),
          )
        : await verifyPassword({ hash: storedPassword, password });
      if (!matches) throw new AppError("Owner password is incorrect.", 400);
      const reason = requiredText(2000).parse(body.reason);
      const closingId = requiredText(200).parse(body.closingId);
      const before = await loadWorkspaceStore(w);
      const after = reopenDay(before, closingId, reason, {
        id: w.owner,
        role: "owner",
      });
      const occurredAt = new Date().toISOString();
      const records = verifyChange(before, after, "Closing", {
        actor: { id: w.owner, role: "owner", modules: [] },
        occurredAt,
        receivedAt: occurredAt,
      });
      const updated = await incrementWorkspaceRevisionIfMatches(
        w.id,
        currentRevision,
      );
      if (!updated) {
        throw new AppError("Workspace changed. Reload and try again.", 409);
      }
      await persistWorkspaceStore(w, before, after, currentRevision + 1);
      await insertAuditEvent({
        id: randomUUID(),
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Closing",
        action: "Daily close reopened with workspace owner password approval",
        records,
        occurredAt,
      });
      return readSnapshot(user);
    }

    if (body.action === "development-reset") {
      if (!isDevelopment()) {
        throw new AppError(
          "Development cleanup is available only on the development server.",
          403,
        );
      }
      const m = await getMemberRecord(w, user);
      if (m.role !== "owner") {
        throw new AppError(
          "Only the workspace owner can clear development records.",
          403,
        );
      }
      if (
        Array.isArray(body.confirmation) ||
        typeof body.confirmation !== "string" ||
        body.confirmation.length > 200 ||
        body.confirmation !== w.name
      ) {
        throw new AppError(
          "Type the exact workspace name to confirm development cleanup.",
          400,
        );
      }
      if (body.revision !== currentRevision) {
        throw new AppError(
          "Workspace changed. Reload and review cleanup again.",
          409,
        );
      }
      const before = await loadWorkspaceStore(w);
      const removed = Object.fromEntries(
        Object.entries(before).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.length : 0,
        ]),
      );
      const reason = `Development workspace records cleared by ${user.name} <${user.email}>.`;
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Development cleanup pre-reset snapshot",
        records: JSON.stringify({
          store: before,
          revision: currentRevision,
          savedAt: new Date().toISOString(),
          reason,
        }),
      });
      await persistWorkspaceStore(w, before, emptyStore(), currentRevision + 1);
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Development workspace records cleared",
        records: JSON.stringify({ removed, reason }),
      });
      return readSnapshot(user);
    }

    requireWorkspaceOwner(w, user);

    if (body.action === "backup" || body.action === "backup-recovery") {
      const audit = await findAllAuditEvents(w.id);
      const beforeStore = await loadWorkspaceStore(w);
      let store = beforeStore;
      if (body.action === "backup-recovery") {
        const eventId = requiredText(200).parse(body.eventId);
        const point = await findRecoveryPoint(eventId, w.id);
        if (!point) throw new AppError("Recovery point not found.", 400);
        const parsedPoint = JSON.parse(point.records) as { store: Store };
        store = parsedPoint.store;
      }
      const backup = {
        format: "stockwell-backup" as const,
        version: 1 as const,
        workspaceId: w.id,
        workspaceName: w.name,
        revision: currentRevision,
        exportedAt: new Date().toISOString(),
        store,
        audit,
        checksum: "",
      };
      backup.checksum = await backupChecksum(backup);
      return { backup };
    }

    if (body.action === "restore") {
      if (body.revision !== currentRevision) {
        throw new AppError(
          "Workspace changed. Reload and review the restore again.",
          409,
        );
      }
      if (body.confirmation !== w.name) {
        throw new AppError("Type the exact workspace name to confirm restore.", 400);
      }
      const reason = requiredText(2000).parse(body.reason);
      if (!isPlainObject(body.backup)) {
        throw new AppError("Invalid backup file.", 400);
      }
      const backup = await validateRecoveryBackup(
        body.backup as RecoveryBackup,
        w.id,
      );
      const beforeStore = await loadWorkspaceStore(w);
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Pre-restore safety snapshot",
        records: JSON.stringify({
          store: beforeStore,
          revision: currentRevision,
          savedAt: new Date().toISOString(),
          reason,
        }),
      });
      const existingAudit = await findEventsByIds(backup.audit.map((a) => a.id));
      if (existingAudit.some((a) => a.workspace !== w.id)) {
        throw new AppError("Backup audit ID belongs to another workspace.", 400);
      }
      const existingIds = new Set(existingAudit.map((a) => a.id));
      const missing = backup.audit.filter((a) => !existingIds.has(a.id));
      await bulkInsertRestoredAuditEvents(w.id, missing);
      await persistWorkspaceStore(w, beforeStore, backup.store, currentRevision + 1);
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Backup restored",
        records: JSON.stringify({
          reason,
          exportedAt: backup.exportedAt,
          restoredRevision: backup.revision,
          previousRevision: currentRevision,
        }),
      });
      return {};
    }

    if (body.action === "approve-offline-expense") {
      if (body.revision !== currentRevision) {
        throw new AppError(
          "Workspace changed before approval. Reload and review again.",
          409,
        );
      }
      const reason = requiredText(2000).parse(body.reason);
      if (!isPlainObject(body.change)) {
        throw new AppError(
          "Choose a pending expense from a current workspace member.",
          400,
        );
      }
      const c = parseSyncChange(body.change);
      if (
        c.module !== "Expenses" ||
        !c.store ||
        !(await isWorkspaceMember(w.id, c.actorId))
      ) {
        throw new AppError(
          "Choose a pending expense from a current workspace member.",
          400,
        );
      }
      if (await hasWorkspaceEvent(c.id, w.id)) {
        throw new AppError("This change was already accepted.", 400);
      }
      const nextStore = normalizeStore(c.store);
      const currentStore = await loadWorkspaceStore(w);
      const records = verifyChange(currentStore, nextStore, c.module, {
        actor: { id: c.actorId, role: "member" },
        occurredAt: c.occurredAt,
        receivedAt: new Date().toISOString(),
        allowLateExpense: true,
      });
      await insertAuditEvent({
        id: requiredText(200).parse(c.id),
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Expenses",
        action: "Approved offline expense",
        records: JSON.stringify({
          originalActor: c.actorId,
          reason,
          records,
        }),
        occurredAt: c.occurredAt,
      });
      await persistWorkspaceStore(w, currentStore, nextStore, currentRevision + 1);
      return {};
    }

    if (body.action === "import") {
      if (currentRevision !== 0) {
        throw new AppError(
          "Import is available only for a new empty workspace.",
          400,
        );
      }
      if (!isPlainObject(body.store)) {
        throw new AppError("Invalid legacy records.", 400);
      }
      const storeRecord = body.store;
      if (
        storeRecord.version !== 1 ||
        Object.keys(emptyStore()).some(
          (k) => k !== "version" && !Array.isArray(storeRecord[k]),
        )
      ) {
        throw new AppError("Invalid legacy records.", 400);
      }
      if (storeRecord.accounts !== undefined && !Array.isArray(storeRecord.accounts)) {
        throw new AppError("Invalid account records.", 400);
      }
      if (storeRecord.journals !== undefined && !Array.isArray(storeRecord.journals)) {
        throw new AppError("Invalid journal records.", 400);
      }
      const store = storeRecord as Store;
      validateStore(store);
      validateAccounts(store);
      validateJournals(store);
      if (
        storeRecord.bankVouchers !== undefined &&
        !Array.isArray(storeRecord.bankVouchers)
      ) {
        throw new AppError("Invalid bank voucher records.", 400);
      }
      validateBanks(store);
      await persistWorkspaceStore(w, await loadWorkspaceStore(w), store, 1);
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Imported previous browser records",
        records: "Legacy retail records imported",
      });
      return {};
    }

    if (body.action === "settings") {
      const name = requiredText(200).parse(body.name);
      const image = body.image || "";
      const timeZone =
        body.timeZone === undefined
          ? w.time_zone || "UTC"
          : validTimeZone(body.timeZone);
      if (
        typeof image !== "string" ||
        image.length > 700_000 ||
        (image &&
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image))
      ) {
        throw new AppError(
          "Choose a PNG, JPEG or WebP image under 500 KB.",
          400,
        );
      }
      await updateWorkspaceSettings({
        workspaceId: w.id,
        name,
        image,
        timeZone,
      });
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Store profile updated",
        records: `Store name: ${name}; image ${image ? "set" : "removed"}; daily digest time zone: ${timeZone}`,
      });
      return {};
    }

    if (body.action === "business-setup") {
      if (user.id !== w.owner) {
        throw new AppError(
          "Only the workspace owner can complete business setup.",
          403,
        );
      }
      if (w.business_type) {
        throw new AppError("Business type has already been selected.", 400);
      }
      if (body.businessType !== "retail" && body.businessType !== "manufacturer") {
        throw new AppError("Choose retail or manufacturer.", 400);
      }
      await setWorkspaceBusinessType(w.id, body.businessType);
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Business type selected",
        records:
          body.businessType === "manufacturer"
            ? "Manufacturer"
            : "Retail / other business",
      });
      return readSnapshot(user, {
        ...w,
        business_type: body.businessType,
      });
    }

    if (body.action === "invite" || body.action === "add-member") {
      const mail = emailSchema.parse(body.email);
      const allowed = validateModules(body.modules);
      if (!allowed.length) {
        throw new AppError("Select at least one module for the team member.", 400);
      }
      const existing = await findUserByEmail(mail);
      if (existing) {
        throw new AppError(
          "This email already has an account. Use a new email for this team member.",
          400,
        );
      }
      const token = randomBytes(32).toString("hex");
      await replaceWorkspaceInvite({
        tokenDigest: sha256Hex(token),
        workspaceId: w.id,
        email: mail,
        modules: allowed,
        expires: Date.now() + 7 * 86_400_000,
      });
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Team member added",
        records: `${mail}: ${allowed.join(", ")}`,
      });
      return { invite: token };
    }

    if (body.action === "permissions") {
      if (body.user === w.owner) {
        throw new AppError("Owner access cannot be removed.", 400);
      }
      const targetUserId = requiredText(200).parse(body.user);
      const allowed = validateModules(body.modules);
      const updated = await updateMemberModules(w.id, targetUserId, allowed);
      if (!updated) throw new AppError("Member not found.", 400);
      await insertAuditEvent({
        workspaceId: w.id,
        actorName: user.name,
        actorEmail: user.email,
        module: "Settings",
        action: "Module permissions updated",
        records: `${targetUserId}: ${allowed.join(", ")}`,
      });
      return {};
    }

    if (body.action === "read") {
      await upsertReadEvent(w.id, user.id, String(body.event || ""));
      return {};
    }

    if (body.action === "retry-email") {
      return {};
    }

    throw new AppError("Unknown action.", 400);
  });
}
