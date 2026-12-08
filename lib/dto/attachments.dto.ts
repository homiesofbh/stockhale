/**
 * Server-to-client DTOs for attachment storage endpoints.
 */

export type AttachmentUploadDto = {
  id: string;
  key: string;
  uploadUrl: string;
  expiresIn: number;
};

export type AttachmentRestoreDto =
  | { exists: true }
  | { uploadUrl: string; expiresIn: number };

export type AttachmentDownloadDto = {
  downloadUrl: string;
  expiresIn: number;
};
