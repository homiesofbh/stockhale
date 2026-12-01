import { backupChecksum, validateRecoveryBackup, type AttachmentBackup, type RecoveryBackup } from "./recovery";
import type { Cache } from "./workspace";

export const BACKUP_WEEK = 7 * 24 * 60 * 60 * 1000;
export const BACKUP_REMINDER = 60 * 60 * 1000;
export const backupKey = (workspace: string, user: string) =>
  `stockwell.backup.${workspace}.${user}`;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
function u16(view: DataView, offset: number, value?: number) { if (value !== undefined) view.setUint16(offset, value, true); return view.getUint16(offset, true); }
function u32(view: DataView, offset: number, value?: number) { if (value !== undefined) view.setUint32(offset, value, true); return view.getUint32(offset, true); }
function concatenate(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0)); let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

/** Create a stored ZIP archive without adding a runtime dependency. */
export function createBackupArchive(entries: Record<string, Uint8Array>) {
  const names = Object.keys(entries);
  if (!names.length || names.length > 65_535) throw new Error("This backup archive has an unsupported number of files.");
  const local: Uint8Array[] = [], central: Uint8Array[] = []; let offset = 0, centralSize = 0;
  for (const name of names) {
    const nameBytes = encoder.encode(name), data = entries[name];
    if (!name || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..") || nameBytes.length > 65_535 || data.length > 0xffffffff) throw new Error("This backup contains an invalid or oversized file entry.");
    const crc = crc32(data), header = new Uint8Array(30 + nameBytes.length), hv = new DataView(header.buffer);
    u32(hv, 0, 0x04034b50); u16(hv, 4, 20); u16(hv, 6, 0x0800); u16(hv, 8, 0); u32(hv, 14, crc); u32(hv, 18, data.length); u32(hv, 22, data.length); u16(hv, 26, nameBytes.length); header.set(nameBytes, 30);
    local.push(header, data);
    const directory = new Uint8Array(46 + nameBytes.length), dv = new DataView(directory.buffer);
    u32(dv, 0, 0x02014b50); u16(dv, 4, 20); u16(dv, 6, 20); u16(dv, 8, 0x0800); u16(dv, 10, 0); u32(dv, 16, crc); u32(dv, 20, data.length); u32(dv, 24, data.length); u16(dv, 28, nameBytes.length); u32(dv, 42, offset); directory.set(nameBytes, 46);
    central.push(directory); centralSize += directory.length; offset += header.length + data.length;
  }
  if (offset + centralSize + 22 > 0xffffffff) throw new Error("This backup archive is too large for the supported format.");
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  u32(ev, 0, 0x06054b50); u16(ev, 8, names.length); u16(ev, 10, names.length); u32(ev, 12, centralSize); u32(ev, 16, offset);
  return concatenate([...local, ...central, end]);
}

/** Read the stored ZIP format emitted above, rejecting unsafe paths and corrupt entries. */
export function readBackupArchive(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); let end = -1;
  for (let offset = Math.max(0, bytes.length - 65_557); offset <= bytes.length - 22; offset++) if (u32(view, offset) === 0x06054b50 && offset + 22 + u16(view, offset + 20) === bytes.length) end = offset;
  if (end < 0) throw new Error("This ZIP does not contain a supported StockHale backup directory.");
  if (u16(view, end + 4) !== 0 || u16(view, end + 6) !== 0 || u16(view, end + 8) !== u16(view, end + 10)) throw new Error("This backup archive uses an unsupported split or incomplete ZIP format.");
  const count = u16(view, end + 10), directorySize = u32(view, end + 12), directoryOffset = u32(view, end + 16);
  if (directoryOffset + directorySize > end) throw new Error("This backup archive has an invalid directory.");
  const entries: Record<string, Uint8Array> = {}; let offset = directoryOffset;
  for (let index = 0; index < count; index++) {
    if (u32(view, offset) !== 0x02014b50) throw new Error("This backup archive contains an invalid file directory.");
    const flags = u16(view, offset + 8), method = u16(view, offset + 10), crc = u32(view, offset + 16), compressedSize = u32(view, offset + 20), size = u32(view, offset + 24);
    const nameLength = u16(view, offset + 28), extraLength = u16(view, offset + 30), commentLength = u16(view, offset + 32), localOffset = u32(view, offset + 42);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (flags !== 0x0800 || method !== 0 || compressedSize !== size || !name || name.startsWith("/") || name.includes("\\") || name.split("/").includes("..") || Object.hasOwn(entries, name)) throw new Error("This backup archive contains an unsupported or unsafe file entry.");
    if (u32(view, localOffset) !== 0x04034b50) throw new Error("This backup archive contains a corrupt file entry.");
    const localNameLength = u16(view, localOffset + 26), localExtraLength = u16(view, localOffset + 28), dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    if (u16(view, localOffset + 6) !== flags || u16(view, localOffset + 8) !== method || decoder.decode(bytes.subarray(localOffset + 30, localOffset + 30 + localNameLength)) !== name || dataOffset + size > directoryOffset) throw new Error("This backup archive contains a mismatched or out-of-range file entry.");
    const data = bytes.slice(dataOffset, dataOffset + size);
    if (data.length !== size || crc32(data) !== crc) throw new Error("A file in this backup is incomplete or corrupted.");
    entries[name] = data; offset += 46 + nameLength + extraLength + commentLength;
  }
  if (offset !== directoryOffset + directorySize) throw new Error("This backup archive directory is incomplete.");
  return entries;
}

/** A missing or invalid timestamp means a first backup is due. */
export function backupDue(last: string | null, snoozed: string | null, now = Date.now()) {
  const downloaded = Number(last);
  const postponed = Number(snoozed);
  return (!last || !Number.isFinite(downloaded) || now - downloaded >= BACKUP_WEEK) &&
    (!snoozed || !Number.isFinite(postponed) || now >= postponed);
}

export async function createBackupWorkbook(cache: Cache) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  book.creator = "StockHale";
  book.created = new Date();
  const add = (name: string, records: unknown[]) => {
    const rows = records.map((record) => typeof record === "object" && record !== null
      ? record as Record<string, unknown> : { value: record });
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const sheet = book.addWorksheet(name);
    sheet.addRow(columns.length ? columns : ["No records"]);
    for (const row of rows) sheet.addRow(columns.map((column) => {
      const value = row[column];
      // Strings remain literal cells, never formulas. Nested fields are also preserved.
      const cell = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : value as string | number | boolean;
      return typeof cell === "string" && cell.length > 32767
        ? cell.slice(0, 32600) + "… (complete value in Backup snapshot sheet)" : cell;
    }));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.columns.forEach((column) => { column.width = 24; });
  };
  add("Workspace", [{ id: cache.workspace.id, name: cache.workspace.name,
    revision: cache.revision, version: cache.workspace.store.version,
    exportedAt: new Date().toISOString(), pendingChanges: cache.queue.length }]);
  for (const [name, records] of Object.entries(cache.workspace.store)) {
    if (Array.isArray(records)) add(name, records);
  }
  add("Purchase lines", cache.workspace.store.purchases.flatMap((trade) =>
    trade.lines.map((line) => ({ tradeId: trade.id, ...line }))));
  add("Invoice lines", cache.workspace.store.invoices.flatMap((trade) =>
    trade.lines.map((line) => ({ tradeId: trade.id, ...line }))));
  add("Team", cache.workspace.members);
  add("Audit", cache.workspace.audit);
  add("Pending changes", cache.queue);
  // Lossless, chunked snapshot avoids Excel's 32,767-character cell limit.
  const raw = JSON.stringify(cache);
  const chunks = [];
  for (let offset = 0; offset < raw.length; offset += 30000)
    chunks.push({ part: chunks.length + 1, json: raw.slice(offset, offset + 30000) });
  add("Backup snapshot", chunks);
  return book.xlsx.writeBuffer();
}

export async function completeBackup(cache: Cache): Promise<RecoveryBackup> {
  if (cache.workspace.member.role !== "owner") throw new Error("Only the workspace owner can export all data.");
  if (cache.queue.length) throw new Error("Sync pending changes before creating a complete restorable backup. Export pending changes separately if sync needs review.");
  const response = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "backup" }), cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Backup failed.");
  if (data.backup.revision !== cache.revision) throw new Error("Workspace changed. Sync and retry backup.");
  return validateRecoveryBackup(data.backup, cache.workspace.id);
}
const sha256 = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
function uploadedAttachments(backup: RecoveryBackup) {
  const all = [...backup.store.expenses, ...backup.store.purchases].flatMap(record => record.attachments || []).filter(file => file.status === "uploaded");
  return [...new Map(all.map(file => [file.key, file])).values()];
}
const COMPLETE_BACKUP_LIMIT = 150_000_000;

export async function createCompleteBackupArchive(cache: Cache) {
  const backup = await completeBackup(cache), entries: Record<string, Uint8Array> = {};
  let totalBytes = 0;
  const attachments: AttachmentBackup[] = [];
  for (const metadata of uploadedAttachments(backup)) {
    const response = await fetch(`/api/attachments?backup=1&key=${encodeURIComponent(metadata.key)}`, { cache: "no-store" });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error || "An attachment could not be read. The complete backup was stopped.");
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length !== metadata.size || totalBytes + bytes.length > COMPLETE_BACKUP_LIMIT) throw new Error("Uploaded attachments exceed the 150 MB full-backup limit.");
    totalBytes += bytes.length;
    attachments.push({ key: metadata.key, size: bytes.length, contentType: metadata.contentType, sha256: await sha256(bytes) });
    entries[`attachments/${metadata.key}`] = bytes;
  }
  backup.attachments = attachments;
  backup.checksum = await backupChecksum(backup);
  entries["stockhale-backup.json"] = encoder.encode(JSON.stringify(backup));
  const archive = createBackupArchive(entries);
  if (archive.length > COMPLETE_BACKUP_LIMIT) throw new Error("This full backup is larger than the 150 MB archive limit.");
  return archive;
}

export async function readCompleteBackupArchive(file: File, workspaceId: string) {
  if (file.size > COMPLETE_BACKUP_LIMIT) throw new Error("This full backup is larger than the 150 MB restore limit.");
  const entries = readBackupArchive(new Uint8Array(await file.arrayBuffer())), json = entries["stockhale-backup.json"];
  if (!json) throw new Error("This archive does not contain a StockHale recovery snapshot.");
  let backup: RecoveryBackup;
  try { backup = JSON.parse(decoder.decode(json)); }
  catch { throw new Error("The recovery snapshot inside this archive could not be read."); }
  backup = await validateRecoveryBackup(backup, workspaceId);
  const expected = new Set(["stockhale-backup.json", ...(backup.attachments || []).map(file => `attachments/${file.key}`)]);
  if (Object.keys(entries).length !== expected.size || Object.keys(entries).some(name => !expected.has(name))) throw new Error("The files in this archive do not match the recovery snapshot.");
  const files = new Map<string, Uint8Array>();
  for (const metadata of backup.attachments || []) {
    const bytes = entries[`attachments/${metadata.key}`];
    if (!bytes || bytes.length !== metadata.size || await sha256(bytes) !== metadata.sha256) throw new Error(`Attachment “${metadata.key.split("/").at(-1)}” is missing or failed its integrity check.`);
    files.set(metadata.key, bytes);
  }
  return { backup, files };
}

export async function restoreBackupAttachments(backup: RecoveryBackup, files: Map<string, Uint8Array>) {
  if ((backup.attachments || []).length !== files.size) throw new Error("The full backup is missing one or more attachment files.");
  for (const metadata of backup.attachments || []) {
    const bytes = files.get(metadata.key);
    if (!bytes || bytes.length !== metadata.size || await sha256(bytes) !== metadata.sha256) throw new Error("A backup attachment failed its integrity check. No workspace records were restored.");
    const response = await fetch("/api/attachments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore-backup-attachment", ...metadata }), cache: "no-store" });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "A backup attachment could not be prepared for restore.");
    if (!data.exists) {
      const uploaded = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": metadata.contentType, "If-None-Match": "*" }, body: new Blob([bytes], { type: metadata.contentType }) });
      if (!uploaded.ok) throw new Error("A backup attachment could not be restored. Workspace records have not yet been changed.");
    }
  }
}

export function downloadRecovery(backup: RecoveryBackup) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = `stockhale-backup-${backup.workspaceId}-${backup.exportedAt.replace(/[:.]/g, "-")}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export async function downloadBackup(cache: Cache) {
  if (cache.workspace.member.role !== "owner") throw new Error("Only the workspace owner can export all data.");
  const recovery = await completeBackup(cache);
  const data = await createBackupWorkbook({ ...cache, workspace: { ...cache.workspace, store: recovery.store, audit: recovery.audit }, recovery } as Cache);
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `stockhale-${cache.workspace.id}-${new Date().toISOString().replace(/[:.]/g, "-")}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function downloadCompleteBackup(cache: Cache) {
  if (cache.workspace.member.role !== "owner") throw new Error("Only the workspace owner can export all data.");
  if (cache.queue.length) throw new Error("Sync pending changes before creating a complete backup.");
  const bytes = await createCompleteBackupArchive(cache), url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
  const link = document.createElement("a"); link.href = url;
  link.download = `stockhale-complete-${cache.workspace.id}-${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
