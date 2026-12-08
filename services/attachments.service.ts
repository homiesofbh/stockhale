import {
  DeleteObjectCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash, randomUUID } from "node:crypto";
import {
  canDeleteAttachmentKey,
  findAttachmentMember,
  getReservedAttachmentBytes,
  isAttachmentKeyReferenced,
  runAttachmentQuotaTransaction,
  upsertAttachmentReservation,
} from "@/lib/dal/attachments.repository";
import type {
  AttachmentDownloadDto,
  AttachmentRestoreDto,
  AttachmentUploadDto,
} from "@/lib/dto/attachments.dto";
import type { SessionUserDto } from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";
import {
  ALLOWED_ATTACHMENT_TYPES,
  ATTACHMENT_BUCKET,
  MAX_ATTACHMENT_BYTES,
  attachmentKey,
} from "@/lib/stockwell/attachments";
import {
  attachmentUploadPolicySchema,
  deleteAttachmentSchema,
  restoreBackupAttachmentSchema,
} from "@/lib/validation/attachments.schema";
import { recordAudit, workspaceRevision } from "./workspace.service";

const WORKSPACE_ATTACHMENT_QUOTA_BYTES = 100_000_000;
const RESERVATION_TTL_MS = 20 * 60 * 1000;
const TRIAL_LOCKED_MESSAGE = "Your 3-day trial has ended. Choose a plan to continue.";

function createS3Client(): S3Client {
  return new S3Client({ forcePathStyle: true });
}

function hasModuleAccess(
  member: { role: "owner" | "member"; modules: string[] },
  targetModule: string,
): boolean {
  return member.role === "owner" || member.modules.includes(targetModule);
}

function isS3NotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    name?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };
  return (
    candidate.$metadata?.httpStatusCode === 404 || candidate.name === "NoSuchKey"
  );
}

async function listWorkspaceStoredBytes(
  client: S3Client,
  workspaceId: string,
  checkKey?: string,
): Promise<{ storedBytes: number; alreadyStored: boolean }> {
  let storedBytes = 0;
  let alreadyStored = false;
  let continuationToken: string | undefined;
  do {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: ATTACHMENT_BUCKET,
        Prefix: `${workspaceId}/`,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of page.Contents || []) {
      if (checkKey && object.Key === checkKey) alreadyStored = true;
      storedBytes += object.Size || 0;
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);
  return { storedBytes, alreadyStored };
}

export async function handleAttachmentPost(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<AttachmentUploadDto | AttachmentRestoreDto> {
  const access = await workspaceRevision(user);
  if (access.locked) {
    throw new AppError(TRIAL_LOCKED_MESSAGE, 402);
  }

  if (body.action === "restore-backup-attachment") {
    return restoreBackupAttachment(user, access.id, body);
  }

  const parsed = attachmentUploadPolicySchema.parse(body);
  if (typeof parsed.workspaceId !== "string" || parsed.workspaceId !== access.id) {
    throw new AppError(
      "The active workspace changed. Select it again before uploading this attachment.",
      409,
    );
  }
  if (parsed.actorId !== undefined && parsed.actorId !== user.id) {
    throw new AppError(
      "Sign in to the workspace member who created this attachment.",
      403,
    );
  }
  const member = await findAttachmentMember(access.id, user.id);
  if (!member) throw new AppError("Workspace unavailable.", 400);

  const requiredModule = parsed.recordType === "expense" ? "Expenses" : "Purchases";
  if (!hasModuleAccess(member, requiredModule)) {
    throw new AppError("You do not have access to this module.", 403);
  }
  if (
    parsed.attachmentId !== undefined &&
    (typeof parsed.attachmentId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(parsed.attachmentId))
  ) {
    throw new AppError(
      "The attachment could not be identified. Choose the file again and retry.",
      400,
    );
  }

  const id =
    typeof parsed.attachmentId === "string" ? parsed.attachmentId : randomUUID();
  const key = attachmentKey(access.id, parsed.recordType, parsed.recordId, id);
  if (await isAttachmentKeyReferenced(access.id, key, member.modules, member.role)) {
    throw new AppError(
      "This attachment is already saved. Choose the file again.",
      409,
    );
  }

  const client = createS3Client();
  return runAttachmentQuotaTransaction(access.id, async (db) => {
    let storedBytes = 0;
    let alreadyStored = false;
    try {
      const listed = await listWorkspaceStoredBytes(client, access.id, key);
      storedBytes = listed.storedBytes;
      alreadyStored = listed.alreadyStored;
    } catch {
      throw new AppError(
        "Could not verify workspace attachment storage. Please retry.",
        400,
      );
    }
    if (alreadyStored) {
      throw new AppError(
        "This attachment is already saved. Choose the file again.",
        409,
      );
    }
    const { otherBytes, previousSize } = await getReservedAttachmentBytes(
      db,
      access.id,
      key,
    );
    if (
      storedBytes + otherBytes + Math.max(parsed.size, previousSize) >
      WORKSPACE_ATTACHMENT_QUOTA_BYTES
    ) {
      throw new AppError(
        "Workspace attachment storage limit reached (100 MB). Delete an existing attachment before uploading another.",
        413,
      );
    }
    await upsertAttachmentReservation(
      db,
      access.id,
      key,
      parsed.size,
      Date.now() + RESERVATION_TTL_MS,
    );
    const uploadUrl = await getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: ATTACHMENT_BUCKET,
        Key: key,
        ContentType: parsed.contentType,
        ContentLength: parsed.size,
        IfNoneMatch: "*",
      }),
      { expiresIn: 900 },
    );
    return { id, key, uploadUrl, expiresIn: 900 };
  });
}

async function restoreBackupAttachment(
  user: SessionUserDto,
  workspaceId: string,
  body: Record<string, unknown>,
): Promise<AttachmentRestoreDto> {
  const member = await findAttachmentMember(workspaceId, user.id);
  if (!member) throw new AppError("Workspace unavailable.", 400);
  if (member.role !== "owner") {
    throw new AppError(
      "Only the workspace owner can restore attachment files.",
      403,
    );
  }
  const parsed = restoreBackupAttachmentSchema.parse(body);
  const parts = parsed.key.split("/");
  const recordType =
    parts[1] === "expense" || parts[1] === "purchase" ? parts[1] : null;
  if (
    parts.length !== 4 ||
    parts[0] !== workspaceId ||
    !recordType ||
    !parts[2] ||
    parts[2].length > 128 ||
    !/^[0-9a-f-]{36}$/i.test(parts[3]) ||
    attachmentKey(workspaceId, recordType, parts[2], parts[3]) !== parsed.key
  ) {
    throw new AppError(
      "This backup attachment has invalid workspace, type, size, or integrity details.",
      400,
    );
  }

  const client = createS3Client();
  try {
    const current = await client.send(
      new GetObjectCommand({ Bucket: ATTACHMENT_BUCKET, Key: parsed.key }),
    );
    const bytes = await current.Body?.transformToByteArray();
    if (
      !bytes ||
      bytes.length !== parsed.size ||
      createHash("sha256").update(bytes).digest("hex") !== parsed.sha256 ||
      current.ContentType !== parsed.contentType
    ) {
      throw new AppError(
        "An existing attachment at this key differs from the backup. Restore stopped to avoid overwriting it.",
        409,
      );
    }
    return { exists: true };
  } catch (error) {
    if (!isS3NotFoundError(error)) throw error;
  }

  await runAttachmentQuotaTransaction(workspaceId, async (db) => {
    const { storedBytes } = await listWorkspaceStoredBytes(client, workspaceId);
    const { otherBytes } = await getReservedAttachmentBytes(
      db,
      workspaceId,
      parsed.key,
    );
    if (storedBytes + otherBytes + parsed.size > WORKSPACE_ATTACHMENT_QUOTA_BYTES) {
      throw new AppError(
        "Workspace attachment storage limit reached (100 MB). Delete an existing attachment before restoring this backup.",
        413,
      );
    }
    await upsertAttachmentReservation(
      db,
      workspaceId,
      parsed.key,
      parsed.size,
      Date.now() + RESERVATION_TTL_MS,
    );
  });

  const uploadUrl = await getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket: ATTACHMENT_BUCKET,
      Key: parsed.key,
      ContentType: parsed.contentType,
      ContentLength: parsed.size,
      IfNoneMatch: "*",
    }),
    { expiresIn: 900 },
  );
  return { uploadUrl, expiresIn: 900 };
}

export async function handleAttachmentGet(
  user: SessionUserDto,
  key: string,
  backup: boolean,
): Promise<
  | { kind: "json"; data: AttachmentDownloadDto }
  | { kind: "stream"; body: ReadableStream; contentLength: number }
> {
  const access = await workspaceRevision(user);
  if (access.locked) {
    throw new AppError(TRIAL_LOCKED_MESSAGE, 402);
  }
  const member = await findAttachmentMember(access.id, user.id);
  if (!member) throw new AppError("Workspace unavailable.", 400);
  if (!(await isAttachmentKeyReferenced(access.id, key, member.modules, member.role))) {
    throw new AppError("You do not have access to this attachment.", 403);
  }
  const client = createS3Client();
  if (backup) {
    if (member.role !== "owner") {
      throw new AppError(
        "Only the workspace owner can include attachment files in a backup.",
        403,
      );
    }
    const object = await client.send(
      new GetObjectCommand({ Bucket: ATTACHMENT_BUCKET, Key: key }),
    );
    const contentLength = object.ContentLength;
    if (
      !object.Body ||
      typeof contentLength !== "number" ||
      !Number.isInteger(contentLength) ||
      contentLength <= 0 ||
      contentLength > MAX_ATTACHMENT_BYTES ||
      !(ALLOWED_ATTACHMENT_TYPES as readonly string[]).includes(
        object.ContentType || "",
      )
    ) {
      throw new AppError(
        "An uploaded attachment is missing or has invalid size or type. The complete backup was stopped.",
        409,
      );
    }
    return {
      kind: "stream",
      body: object.Body.transformToWebStream(),
      contentLength,
    };
  }
  const downloadUrl = await getSignedUrl(
    client,
    new GetObjectCommand({ Bucket: ATTACHMENT_BUCKET, Key: key }),
    { expiresIn: 900 },
  );
  return { kind: "json", data: { downloadUrl, expiresIn: 900 } };
}

export async function handleAttachmentDelete(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<{ ok: true }> {
  const access = await workspaceRevision(user);
  if (access.locked) {
    throw new AppError(TRIAL_LOCKED_MESSAGE, 402);
  }
  const member = await findAttachmentMember(access.id, user.id);
  if (!member) throw new AppError("Workspace unavailable.", 400);
  const parsedResult = deleteAttachmentSchema.safeParse(body);
  if (!parsedResult.success) {
    throw new AppError(
      "You cannot delete this attachment. Check your module access and whether the file is already attached to a saved record.",
      403,
    );
  }
  const parsed = parsedResult.data;
  const referenced = await isAttachmentKeyReferenced(
    access.id,
    parsed.key,
    member.modules,
    member.role,
  );
  if (referenced && parsed.unreferencedOnly) {
    throw new AppError(
      "This attachment is already referenced by a saved record.",
      409,
    );
  }
  if (!(await canDeleteAttachmentKey(access.id, parsed.key, member.modules, member.role))) {
    throw new AppError(
      "You cannot delete this attachment. Check your module access and whether the file is already attached to a saved record.",
      403,
    );
  }
  await createS3Client().send(
    new DeleteObjectCommand({ Bucket: ATTACHMENT_BUCKET, Key: parsed.key }),
  );
  await recordAudit(
    user,
    parsed.module === "Purchases" ? "Purchases" : "Expenses",
    "Attachment deleted",
    parsed.key,
  );
  return { ok: true };
}
