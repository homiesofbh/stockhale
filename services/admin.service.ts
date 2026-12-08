import {
  applyWorkspaceSubscriptionCancellation,
  applyWorkspaceSubscriptionRenewal,
  applyWorkspaceSubscriptionUpdate,
  clearPendingRenewalReminders,
  findAllTestimonialsForAdmin,
  findApprovedTestimonials,
  findWorkspaceSubscription,
  insertTestimonial,
  queryAdminOverviewData,
  replaceRenewalReminderEvent,
  reviewPendingTestimonial,
  type AdminWorkspaceRow,
} from "@/lib/dal/admin.repository";
import { runReadOnlyTransaction } from "@/lib/dal/db-helpers";
import { findWorkspaceByUserId } from "@/lib/dal/workspace.repository";
import {
  ADMIN_PLANS,
  type AdminOverviewDto,
  type AdminTestimonialDto,
  type AdminWorkspaceDto,
  type PlanPriceDto,
  type PublicTestimonialDto,
  type SubscriptionUpdateDto,
} from "@/lib/dto/admin.dto";
import type { SessionUserDto } from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";
import {
  cancelSubscriptionSchema,
  renewSubscriptionSchema,
  reviewTestimonialSchema,
  submitTestimonialSchema,
  updateSubscriptionSchema,
} from "@/lib/validation/admin.schema";
import { requirePlatformAdmin } from "./auth.service";
import { computeTrialAccess, requireWorkspaceAccess, requireWorkspaceOwner } from "./workspace-access";

const PKR_PRICES: Record<string, [number, number]> = {
  Starter: [999, 9990],
  Growth: [2499, 24990],
  Business: [5999, 59990],
  Pro: [5999, 59990],
  Enterprise: [0, 0],
};

const USD_MONTHLY: Record<string, number> = {
  Starter: 12,
  Growth: 29,
  Business: 69,
  Pro: 69,
};

const USD_YEARLY: Record<string, number> = {
  Starter: 120,
  Growth: 290,
  Business: 690,
  Pro: 690,
};

export function planPrice(country: string | null, subscription: string): PlanPriceDto {
  const [pkrMonthly, pkrYearly] = PKR_PRICES[subscription] || [0, 0];
  const isPakistan = country === "PK";
  return {
    currency: isPakistan ? "PKR" : "USD",
    monthly: isPakistan ? pkrMonthly : USD_MONTHLY[subscription] || 0,
    yearly: isPakistan ? pkrYearly : USD_YEARLY[subscription] || 0,
  };
}

function toIsoOrNull(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapAdminWorkspace(item: AdminWorkspaceRow): AdminWorkspaceDto {
  const countryCode = item.country_code?.trim() || null;
  const trialStartedIso = toIsoOrNull(item.trial_started_at);
  return {
    id: item.id,
    name: item.name,
    owner: {
      id: item.owner_id,
      name: item.owner_name,
      email: item.owner_email,
    },
    subscription: item.subscription,
    accountCreatedAt:
      item.owner_created_at instanceof Date
        ? item.owner_created_at.toISOString()
        : String(item.owner_created_at),
    trialStartedAt: trialStartedIso,
    planActive: Boolean(item.plan_active),
    planActivatedAt: toIsoOrNull(item.plan_activated_at),
    planExpiresAt: toIsoOrNull(item.plan_expires_at),
    accessRevokedAt: toIsoOrNull(item.access_revoked_at),
    locked: computeTrialAccess(item).locked,
    trialEndsAt: item.trial_started_at
      ? new Date(new Date(item.trial_started_at).getTime() + 72 * 60 * 60 * 1000).toISOString()
      : null,
    countryCode,
    price: planPrice(countryCode, item.subscription),
    memberCount: Number(item.member_count),
    workforceEmailCount: Number(item.workforce_email_count),
    usage: {
      products: Number(item.product_count),
      sales: Number(item.sales_count),
      purchases: Number(item.purchase_count),
      customers: Number(item.customer_count),
      suppliers: Number(item.supplier_count),
      activity: Number(item.activity_count),
      revision: Number(item.revision),
    },
    lastActivityAt: item.last_activity_at,
  };
}

export async function adminOverview(
  user: SessionUserDto,
  options: {
    query?: string;
    subscription?: string;
    sort?: string;
    direction?: string;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<AdminOverviewDto> {
  requirePlatformAdmin(user);
  return runReadOnlyTransaction(async () => {
    const term = (options.query || "").trim().slice(0, 160);
    const subscription = options.subscription || "All";
    const direction = options.direction === "desc" ? "DESC" : "ASC";
    const pageSize = Math.max(1, Math.min(50, Math.floor(options.pageSize || 10)));
    const page = Math.max(1, Math.floor(options.page || 1));
    const offset = (page - 1) * pageSize;

    const data = await queryAdminOverviewData({
      term,
      subscription,
      sort: options.sort || "alphabetical",
      direction,
      pageSize,
      offset,
    });

    return {
      plans: ADMIN_PLANS,
      totals: data.totals,
      filteredCount: data.filteredCount,
      page,
      pageSize,
      workspaces: data.workspaces.map(mapAdminWorkspace),
    };
  });
}

export async function updateAdminSubscription(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<SubscriptionUpdateDto> {
  requirePlatformAdmin(user);
  const parsed = updateSubscriptionSchema.parse({
    workspaceId: body.workspaceId,
    subscription: body.subscription,
    term: body.term === "monthly" || body.term === "yearly" ? body.term : null,
  });
  const term = parsed.term ?? null;
  if (parsed.subscription !== "Free" && !term) {
    throw new AppError("Choose a monthly or yearly plan term.", 400);
  }
  const current = await findWorkspaceSubscription(parsed.workspaceId);
  if (!current) {
    throw new AppError("Workspace not found.", 404);
  }
  if (
    parsed.subscription !== "Free" &&
    current.plan_active &&
    parsed.subscription !== current.subscription
  ) {
    throw new AppError("Cancel the active plan before changing its plan.", 409);
  }
  const updated = await applyWorkspaceSubscriptionUpdate(
    parsed.workspaceId,
    parsed.subscription,
    term,
  );
  if (!updated) {
    throw new AppError("Workspace not found.", 404);
  }
  if (updated.plan_active && updated.plan_expires_at) {
    await replaceRenewalReminderEvent({
      workspaceId: parsed.workspaceId,
      subscription: updated.subscription,
      expiresAt: new Date(updated.plan_expires_at),
    });
  } else {
    await clearPendingRenewalReminders(parsed.workspaceId);
  }
  return {
    ok: true,
    workspaceId: parsed.workspaceId,
    subscription: updated.subscription,
    planActive: Boolean(updated.plan_active),
    planExpiresAt: updated.plan_expires_at,
    appliedAt: new Date().toISOString(),
  };
}

export async function renewAdminSubscription(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<SubscriptionUpdateDto> {
  requirePlatformAdmin(user);
  const parsed = renewSubscriptionSchema.parse(body);
  const updated = await applyWorkspaceSubscriptionRenewal(
    parsed.workspaceId,
    parsed.term,
  );
  if (!updated || !updated.plan_expires_at) {
    throw new AppError(
      "This plan is active already or no paid plan is selected.",
      409,
    );
  }
  const expiresAt = new Date(updated.plan_expires_at);
  await replaceRenewalReminderEvent({
    workspaceId: parsed.workspaceId,
    subscription: updated.subscription,
    expiresAt,
  });
  return {
    ok: true,
    workspaceId: parsed.workspaceId,
    subscription: updated.subscription,
    planActive: true,
    planExpiresAt: expiresAt.toISOString(),
  };
}

export async function cancelAdminSubscription(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<SubscriptionUpdateDto> {
  requirePlatformAdmin(user);
  const { workspaceId } = cancelSubscriptionSchema.parse(body);
  const cancelled = await applyWorkspaceSubscriptionCancellation(workspaceId);
  if (!cancelled) {
    throw new AppError("No active plan found for this workspace.", 409);
  }
  return {
    ok: true,
    workspaceId,
    subscription: "Free",
    planActive: false,
    appliedAt: new Date().toISOString(),
  };
}

export async function publicTestimonials(): Promise<{
  testimonials: PublicTestimonialDto[];
}> {
  const rows = await findApprovedTestimonials();
  return {
    testimonials: rows.map((row) => ({
      id: row.id,
      name: row.name,
      business: row.business,
      quote: row.quote,
      rating: Number(row.rating),
    })),
  };
}

export async function submitTestimonial(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<{ ok: true }> {
  const parsed = submitTestimonialSchema.parse(body);
  const w = await findWorkspaceByUserId(user.id);
  if (!w) throw new AppError("Workspace unavailable.", 400);
  requireWorkspaceAccess(w);
  requireWorkspaceOwner(w, user);
  await insertTestimonial({
    workspaceId: w.id,
    ownerId: user.id,
    name: parsed.name,
    business: parsed.business,
    quote: parsed.quote,
    rating: parsed.rating,
  });
  return { ok: true };
}

export async function adminTestimonials(
  user: SessionUserDto,
): Promise<{ testimonials: AdminTestimonialDto[] }> {
  requirePlatformAdmin(user);
  const rows = await findAllTestimonialsForAdmin();
  return {
    testimonials: rows.map((row) => ({
      id: row.id,
      name: row.name,
      business: row.business,
      quote: row.quote,
      rating: Number(row.rating),
      status: row.status,
      createdAt:
        row.createdAt instanceof Date
          ? row.createdAt.toISOString()
          : String(row.createdAt),
      workspaceName: row.workspaceName,
      ownerEmail: row.ownerEmail,
    })),
  };
}

export async function reviewTestimonial(
  user: SessionUserDto,
  body: Record<string, unknown>,
): Promise<{ ok: true }> {
  requirePlatformAdmin(user);
  const parsed = reviewTestimonialSchema.parse(body);
  const updated = await reviewPendingTestimonial({
    id: parsed.id,
    status: parsed.status,
    reviewerId: user.id,
  });
  if (!updated) {
    throw new AppError("This testimonial is no longer pending.", 409);
  }
  return { ok: true };
}
