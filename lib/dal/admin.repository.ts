import { randomUUID } from "node:crypto";
import type { AdminPlan } from "@/lib/dto/admin.dto";
import { executeSql, queryMany, queryOne } from "./db-helpers";

export type AdminWorkspaceRow = {
  id: string;
  name: string;
  subscription: string;
  revision: number | string;
  trial_started_at: string | Date | null;
  plan_active: boolean | null;
  plan_activated_at: string | Date | null;
  plan_expires_at: string | Date | null;
  country_code: string | null;
  access_revoked_at: string | Date | null;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  owner_created_at: string | Date;
  product_count: number | string;
  purchase_count: number | string;
  customer_count: number | string;
  supplier_count: number | string;
  member_count: number | string;
  workforce_email_count: number | string;
  activity_count: number | string;
  last_activity_at: string | null;
  sales_count: number | string;
};

export type PublicTestimonialRow = {
  id: string;
  name: string;
  business: string;
  quote: string;
  rating: number | string;
};

export type AdminTestimonialRow = PublicTestimonialRow & {
  status: string;
  createdAt: string | Date;
  workspaceName: string;
  ownerEmail: string;
};

export type SubscriptionStatusRow = {
  subscription: string;
  plan_active: boolean | null;
};

export type SubscriptionUpdatedRow = {
  id: string;
  subscription: string;
  plan_active?: boolean | null;
  plan_expires_at: string | Date | null;
};

type CountRow = { count: number | string };

const SORT_COLUMNS: Record<string, string> = {
  alphabetical: "w.name",
  accountCreated: 'u."createdAt"',
  planActivated: "w.plan_activated_at",
  planExpires: "w.plan_expires_at",
  subscription: "w.subscription",
};

export async function queryAdminOverviewData(params: {
  term: string;
  subscription: string;
  sort: string;
  direction: "ASC" | "DESC";
  pageSize: number;
  offset: number;
}): Promise<{
  filteredCount: number;
  workspaces: AdminWorkspaceRow[];
  totals: { users: number; workspaces: number; workforceEmails: number };
}> {
  const sortColumn = SORT_COLUMNS[params.sort] || "w.name";
  const predicates = [
    "($1 = '' OR w.name ILIKE '%' || $1 || '%' OR u.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%' OR w.id ILIKE '%' || $1 || '%')",
    "($2 = 'All' OR w.subscription = $2)",
  ];
  const where = predicates.join(" AND ");
  const filterArgs = [params.term, params.subscription];

  const [countRow, workspaces, usersRow, workspacesRow, workforceRow] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspaces w JOIN users u ON u.id=w.owner WHERE ${where}`,
      ...filterArgs,
    ),
    queryMany<AdminWorkspaceRow>(
      `SELECT w.id, w.name, w.subscription, w.revision, w.trial_started_at, w.plan_active, w.plan_activated_at, w.plan_expires_at, w.country_code, w.access_revoked_at, u.id AS owner_id, u.name AS owner_name, u.email AS owner_email, u."createdAt" AS owner_created_at,
        (SELECT COUNT(*)::int FROM workspace_records r WHERE r.workspace=w.id AND r.collection='products') AS product_count,
        (SELECT COUNT(*)::int FROM workspace_records r WHERE r.workspace=w.id AND r.collection='purchases') AS purchase_count,
        (SELECT COUNT(*)::int FROM workspace_records r WHERE r.workspace=w.id AND r.collection='customers') AS customer_count,
        (SELECT COUNT(*)::int FROM workspace_records r WHERE r.workspace=w.id AND r.collection='suppliers') AS supplier_count,
        (SELECT COUNT(*)::int FROM members m WHERE m.workspace=w.id) AS member_count,
        (SELECT COUNT(*)::int FROM users workforce JOIN members wm ON wm."user"=workforce.id WHERE wm.workspace=w.id AND wm."user"<>w.owner AND workforce.email <> '') AS workforce_email_count,
        (SELECT COUNT(*)::int FROM events e WHERE e.workspace=w.id) AS activity_count,
        (SELECT MAX(e."receivedAt") FROM events e WHERE e.workspace=w.id AND COALESCE(e.action,'') <> 'Plan renewal reminder') AS last_activity_at,
        (SELECT COUNT(*)::int FROM events e WHERE e.workspace=w.id AND e.action ILIKE '%sale%') AS sales_count
       FROM workspaces w JOIN users u ON u.id=w.owner WHERE ${where} ORDER BY ${sortColumn} ${params.direction} NULLS LAST, w.id ${params.direction} LIMIT $3 OFFSET $4`,
      ...filterArgs,
      params.pageSize,
      params.offset,
    ),
    queryOne<CountRow>("SELECT COUNT(*)::int AS count FROM users"),
    queryOne<CountRow>("SELECT COUNT(*)::int AS count FROM workspaces"),
    queryOne<CountRow>(
      'SELECT COUNT(*)::int AS count FROM users workforce JOIN members wm ON wm."user"=workforce.id JOIN workspaces w ON w.id=wm.workspace WHERE wm."user"<>w.owner AND workforce.email <> \'\'',
    ),
  ]);

  return {
    filteredCount: Number(countRow?.count || 0),
    workspaces,
    totals: {
      users: Number(usersRow?.count || 0),
      workspaces: Number(workspacesRow?.count || 0),
      workforceEmails: Number(workforceRow?.count || 0),
    },
  };
}

export async function findWorkspaceSubscription(
  workspaceId: string,
): Promise<SubscriptionStatusRow | undefined> {
  return queryOne<SubscriptionStatusRow>(
    "SELECT subscription, plan_active FROM workspaces WHERE id=$1",
    workspaceId,
  );
}

export async function applyWorkspaceSubscriptionUpdate(
  workspaceId: string,
  subscription: AdminPlan,
  term: "monthly" | "yearly" | null,
): Promise<SubscriptionUpdatedRow | undefined> {
  const result = await executeSql<SubscriptionUpdatedRow>(
    `UPDATE workspaces
     SET subscription=$1,
         plan_active=($1 <> 'Free'),
         plan_activated_at=CASE WHEN $1='Free' THEN NULL ELSE COALESCE(plan_activated_at,NOW()) END,
         plan_expires_at=CASE WHEN $1='Free' THEN NULL ELSE CASE WHEN plan_active AND plan_expires_at > NOW() THEN plan_expires_at ELSE NOW() + CASE WHEN $3='yearly' THEN INTERVAL '1 year' ELSE INTERVAL '1 month' END END END,
         access_revoked_at=CASE WHEN $1='Free' THEN NOW() ELSE NULL END
     WHERE id=$2
     RETURNING id, subscription, plan_active, plan_expires_at`,
    [subscription, workspaceId, term],
  );
  return result.rows[0];
}

export async function applyWorkspaceSubscriptionRenewal(
  workspaceId: string,
  term: "monthly" | "yearly",
): Promise<SubscriptionUpdatedRow | undefined> {
  const result = await executeSql<SubscriptionUpdatedRow>(
    `UPDATE workspaces
     SET plan_active=TRUE,
         plan_activated_at=COALESCE(plan_activated_at,NOW()),
         plan_expires_at=NOW() + CASE WHEN $2='yearly' THEN INTERVAL '1 year' ELSE INTERVAL '1 month' END,
         access_revoked_at=NULL
     WHERE id=$1 AND subscription <> 'Free' AND plan_active=FALSE
     RETURNING id, subscription, plan_expires_at`,
    [workspaceId, term],
  );
  return result.rows[0];
}

export async function applyWorkspaceSubscriptionCancellation(
  workspaceId: string,
): Promise<boolean> {
  const result = await executeSql<{ id: string }>(
    "UPDATE workspaces SET subscription='Free', plan_active=FALSE, plan_expires_at=NOW(), access_revoked_at=NOW() WHERE id=$1 AND plan_active=TRUE RETURNING id",
    [workspaceId],
  );
  return Boolean(result.rowCount);
}

export async function replaceRenewalReminderEvent(params: {
  workspaceId: string;
  subscription: string;
  expiresAt: Date;
}): Promise<void> {
  await executeSql(
    `DELETE FROM events
     WHERE workspace=$1 AND action='Plan renewal reminder' AND "emailStatus" <> 'sent'`,
    [params.workspaceId],
  );
  await executeSql(
    `INSERT INTO events(id,workspace,actor,module,action,records,"occurredAt","receivedAt","emailStatus","nextAttempt")
     VALUES($1,$2,$3,'Billing','Plan renewal reminder',$4,$5,$5,'queued',$6)`,
    [
      randomUUID(),
      params.workspaceId,
      "StockHale <alerts@stockhale.app>",
      `${params.subscription} plan expires at ${params.expiresAt.toISOString()}. Renew your plan to keep access active.`,
      new Date().toISOString(),
      Math.max(0, params.expiresAt.getTime() - 24 * 60 * 60 * 1000),
    ],
  );
}

export async function clearPendingRenewalReminders(workspaceId: string): Promise<void> {
  await executeSql(
    `DELETE FROM events
     WHERE workspace=$1 AND action='Plan renewal reminder' AND "emailStatus" <> 'sent'`,
    [workspaceId],
  );
}

export async function findApprovedTestimonials(): Promise<PublicTestimonialRow[]> {
  return queryMany<PublicTestimonialRow>(
    `SELECT id, name, business, quote, rating FROM testimonials WHERE status='approved' ORDER BY "reviewedAt" DESC, "createdAt" DESC LIMIT 12`,
  );
}

export async function insertTestimonial(params: {
  workspaceId: string;
  ownerId: string;
  name: string;
  business: string;
  quote: string;
  rating: number;
}): Promise<void> {
  await executeSql(
    `INSERT INTO testimonials(id, workspace, owner, name, business, quote, rating, status) VALUES($1,$2,$3,$4,$5,$6,$7,'pending')`,
    [
      randomUUID(),
      params.workspaceId,
      params.ownerId,
      params.name,
      params.business,
      params.quote,
      params.rating,
    ],
  );
}

export async function findAllTestimonialsForAdmin(): Promise<AdminTestimonialRow[]> {
  return queryMany<AdminTestimonialRow>(
    `SELECT t.id, t.name, t.business, t.quote, t.rating, t.status, t."createdAt", w.name AS "workspaceName", u.email AS "ownerEmail" FROM testimonials t JOIN workspaces w ON w.id=t.workspace JOIN users u ON u.id=t.owner ORDER BY CASE WHEN t.status='pending' THEN 0 ELSE 1 END, t."createdAt" DESC`,
  );
}

export async function reviewPendingTestimonial(params: {
  id: string;
  status: "approved" | "denied";
  reviewerId: string;
}): Promise<boolean> {
  const result = await executeSql<{ id: string }>(
    `UPDATE testimonials SET status=$1, "reviewedAt"=NOW(), "reviewedBy"=$2 WHERE id=$3 AND status='pending' RETURNING id`,
    [params.status, params.reviewerId, params.id],
  );
  return Boolean(result.rowCount);
}
