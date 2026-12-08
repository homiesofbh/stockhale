/**
 * Server-to-client DTOs for workspace endpoints, collections, and snapshots.
 * Raw PostgreSQL rows are never sent directly across the server-client boundary.
 */
import type { Store } from "@/lib/stockwell/model";
import type { Audit, Member } from "@/lib/stockwell/workspace";

export type SessionUserDto = {
  id: string;
  name: string;
  email: string;
};

export type TrialAccessDto = {
  startedAt: string | null;
  endsAt: string | null;
  active: boolean;
  planActive: boolean;
  planExpiresAt: string | null;
};

export type WorkspaceSnapshotDto = {
  id: string;
  name: string;
  businessType: "retail" | "manufacturer" | null;
  image: string;
  timeZone?: string;
  revision: number;
  store: Store;
  member: Member;
  members: Member[];
  audit: Audit[];
  readEvent: string;
  emailConfigured: boolean;
  trial: TrialAccessDto;
  locked: boolean;
};

export type WorkspaceRevisionDto = {
  id: string;
  revision: number;
  locked: boolean;
};

export type WorkspaceDetailsDto = {
  members: Member[];
  audit: Audit[];
};

export type CollectionPageDto<T = unknown> = {
  records: T[];
  count: number;
  page: number;
  pageSize: number;
  aggregates?: Record<string, unknown>;
  meta?: Record<string, unknown>;
};
