import { executeSql, queryMany, queryOne } from "./db-helpers";

export type ClaimedReminderEventRow = {
  id: string;
  workspace: string;
  actor: string;
  module: string;
  action: string;
  records: string;
  occurredAt: string;
  receivedAt: string;
  attempts: number;
  email: string;
  name: string;
};

export type DigestWorkspaceRow = {
  id: string;
  name: string;
  owner: string;
  time_zone: string | null;
  digestDate: string | Date | null;
  email: string;
};

export type DigestEventRow = {
  id: string;
  actor: string;
  module: string;
  action: string;
  records: string;
  occurredAt: string;
  receivedAt: string;
  attempts: number | string | null;
};

export async function claimDueRenewalReminders(
  now: number,
  nextAttempt: number,
): Promise<ClaimedReminderEventRow[]> {
  return queryMany<ClaimedReminderEventRow>(
    `WITH due AS (
       SELECT id FROM events WHERE "emailStatus" <> 'sent' AND "nextAttempt" <= $1
         AND action='Plan renewal reminder' ORDER BY "receivedAt" LIMIT 10 FOR UPDATE SKIP LOCKED
     ), claimed AS (
       UPDATE events SET "nextAttempt"=$2 FROM due WHERE events.id=due.id RETURNING events.*
     )
     SELECT claimed.*, users.email, workspaces.name FROM claimed
     JOIN workspaces ON claimed.workspace=workspaces.id JOIN users ON workspaces.owner=users.id`,
    now,
    nextAttempt,
  );
}

export async function markEventEmailSent(eventId: string): Promise<void> {
  await executeSql('UPDATE events SET "emailStatus"=\'sent\' WHERE id=$1', [eventId]);
}

export async function markEventEmailRetrying(
  eventId: string,
  nextAttempt: number,
): Promise<void> {
  await executeSql(
    'UPDATE events SET "emailStatus"=\'retrying\',attempts=attempts+1,"nextAttempt"=$1 WHERE id=$2',
    [nextAttempt, eventId],
  );
}

export async function findDigestEligibleWorkspaces(
  now: number,
): Promise<DigestWorkspaceRow[]> {
  return queryMany<DigestWorkspaceRow>(
    `SELECT w.id,w.name,w.owner,w.time_zone,w."digestDate",u.email
     FROM workspaces w JOIN users u ON w.owner=u.id
     WHERE w."digestLease" <= $1 AND EXISTS (SELECT 1 FROM events e WHERE e.workspace=w.id AND e."emailStatus" <> 'sent' AND e."nextAttempt" <= $1 AND e.action NOT IN ('Plan renewal reminder','Pre-restore safety snapshot'))
     ORDER BY w.id LIMIT 20`,
    now,
  );
}

export async function claimWorkspaceDigestLease(
  workspaceId: string,
  leaseUntil: number,
  now: number,
): Promise<boolean> {
  const claimed = await queryOne<{ id: string }>(
    'UPDATE workspaces SET "digestLease"=$1 WHERE id=$2 AND "digestLease" <= $3 RETURNING id',
    leaseUntil,
    workspaceId,
    now,
  );
  return Boolean(claimed);
}

export async function releaseWorkspaceDigestLease(workspaceId: string): Promise<void> {
  await executeSql('UPDATE workspaces SET "digestLease"=0 WHERE id=$1', [workspaceId]);
}

export async function findPendingDigestEvents(
  workspaceId: string,
  now: number,
): Promise<DigestEventRow[]> {
  return queryMany<DigestEventRow>(
    `SELECT id,actor,module,action,records,"occurredAt","receivedAt",attempts FROM events
     WHERE workspace=$1 AND "emailStatus" <> 'sent' AND "nextAttempt" <= $2 AND action NOT IN ('Plan renewal reminder','Pre-restore safety snapshot')
     ORDER BY "receivedAt",id LIMIT 500`,
    workspaceId,
    now,
  );
}

export async function markDigestSent(
  workspaceId: string,
  eventIds: string[],
  digestDate: string,
): Promise<void> {
  await executeSql(
    'UPDATE events SET "emailStatus"=\'sent\' WHERE id=ANY($1::text[])',
    [eventIds],
  );
  await executeSql(
    'UPDATE workspaces SET "digestDate"=$1,"digestLease"=0 WHERE id=$2',
    [digestDate, workspaceId],
  );
}

export async function markDigestRetrying(
  workspaceId: string,
  eventIds: string[],
  nextAttempt: number,
): Promise<void> {
  await executeSql(
    'UPDATE events SET "emailStatus"=\'retrying\',attempts=attempts+1,"nextAttempt"=$1 WHERE id=ANY($2::text[])',
    [nextAttempt, eventIds],
  );
  await releaseWorkspaceDigestLease(workspaceId);
}
