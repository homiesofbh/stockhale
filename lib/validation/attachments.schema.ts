import { ALLOWED_ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES } from "@/lib/stockwell/attachments";
import { v, type Infer } from "./schema";

const INVALID_ATTACHMENT_MESSAGE =
  "Invalid attachment. Use a PDF, JPG, PNG, or WEBP file up to 5 MB.";

export const attachmentRecordTypeSchema = v.enum(
  ["expense", "purchase"] as const,
  INVALID_ATTACHMENT_MESSAGE,
);

export const attachmentContentTypeSchema = v.enum(
  ALLOWED_ATTACHMENT_TYPES,
  INVALID_ATTACHMENT_MESSAGE,
);

export const attachmentUploadPolicySchema = v.object(
  {
    recordType: attachmentRecordTypeSchema,
    recordId: v
      .string(INVALID_ATTACHMENT_MESSAGE)
      .min(1, INVALID_ATTACHMENT_MESSAGE)
      .max(128, INVALID_ATTACHMENT_MESSAGE),
    name: v.string(INVALID_ATTACHMENT_MESSAGE).max(255, INVALID_ATTACHMENT_MESSAGE),
    contentType: attachmentContentTypeSchema,
    size: v
      .number(INVALID_ATTACHMENT_MESSAGE)
      .int(INVALID_ATTACHMENT_MESSAGE)
      .min(1, INVALID_ATTACHMENT_MESSAGE)
      .max(MAX_ATTACHMENT_BYTES, INVALID_ATTACHMENT_MESSAGE),
    workspaceId: v.unknown(),
    actorId: v.unknown(),
    attachmentId: v.unknown(),
  },
  INVALID_ATTACHMENT_MESSAGE,
);

export const restoreBackupAttachmentSchema = v.object(
  {
    action: v.literal("restore-backup-attachment"),
    key: v.string("This backup attachment has invalid workspace, type, size, or integrity details."),
    size: v
      .number("This backup attachment has invalid workspace, type, size, or integrity details.")
      .int("This backup attachment has invalid workspace, type, size, or integrity details.")
      .min(1, "This backup attachment has invalid workspace, type, size, or integrity details.")
      .max(MAX_ATTACHMENT_BYTES, "This backup attachment has invalid workspace, type, size, or integrity details."),
    contentType: v.enum(
      ALLOWED_ATTACHMENT_TYPES,
      "This backup attachment has invalid workspace, type, size, or integrity details.",
    ),
    sha256: v
      .string("This backup attachment has invalid workspace, type, size, or integrity details.")
      .regex(
        /^[a-f0-9]{64}$/,
        "This backup attachment has invalid workspace, type, size, or integrity details.",
      ),
  },
  "This backup attachment has invalid workspace, type, size, or integrity details.",
);

export const deleteAttachmentSchema = v.object({
  key: v.string(
    "You cannot delete this attachment. Check your module access and whether the file is already attached to a saved record.",
  ),
  unreferencedOnly: v.boolean().optional(),
  module: v.string().optional(),
});

export type AttachmentUploadPolicyInput = Infer<typeof attachmentUploadPolicySchema>;
export type RestoreBackupAttachmentInput = Infer<typeof restoreBackupAttachmentSchema>;
export type DeleteAttachmentInput = Infer<typeof deleteAttachmentSchema>;
