"use server";

import {
  revalidateAdminData,
  revalidatePublicTestimonials,
} from "@/lib/config/cache-tags";
import type { SubscriptionUpdateDto } from "@/lib/dto/admin.dto";
import { actionErr, actionOk, AppError, type ActionResult } from "@/lib/errors";
import { withDatabase } from "@/lib/stockwell/database";
import {
  cancelSubscriptionSchema,
  renewSubscriptionSchema,
  reviewTestimonialSchema,
  updateSubscriptionSchema,
} from "@/lib/validation/admin.schema";
import {
  cancelAdminSubscription,
  renewAdminSubscription,
  reviewTestimonial,
  updateAdminSubscription,
} from "@/services/admin.service";
import { getServerSession, requirePlatformAdmin } from "@/services/auth.service";

async function requireAdminActor() {
  const user = await getServerSession();
  if (!user) throw new AppError("Sign in to continue.", 401);
  requirePlatformAdmin(user);
  return user;
}

export async function reviewTestimonialAction(input: {
  id: string;
  status: "approved" | "denied";
}): Promise<ActionResult<{ ok: true }>> {
  try {
    const parsed = reviewTestimonialSchema.parse(input);
    const user = await requireAdminActor();
    const result = await withDatabase(() => reviewTestimonial(user, parsed));
    revalidateAdminData();
    revalidatePublicTestimonials();
    return actionOk(result);
  } catch (error) {
    return actionErr(error, "Could not review testimonial.");
  }
}

export async function updateSubscriptionAction(input: {
  workspaceId: string;
  subscription: string;
  term?: "monthly" | "yearly" | null;
}): Promise<ActionResult<SubscriptionUpdateDto>> {
  try {
    const parsed = updateSubscriptionSchema.parse({
      workspaceId: input.workspaceId,
      subscription: input.subscription,
      term: input.term ?? null,
    });
    const user = await requireAdminActor();
    const result = await withDatabase(() =>
      updateAdminSubscription(user, parsed),
    );
    revalidateAdminData();
    return actionOk(result);
  } catch (error) {
    return actionErr(error, "Subscription could not be updated.");
  }
}

export async function renewSubscriptionAction(input: {
  workspaceId: string;
  term: "monthly" | "yearly";
}): Promise<ActionResult<SubscriptionUpdateDto>> {
  try {
    const parsed = renewSubscriptionSchema.parse(input);
    const user = await requireAdminActor();
    const result = await withDatabase(() =>
      renewAdminSubscription(user, parsed),
    );
    revalidateAdminData();
    return actionOk(result);
  } catch (error) {
    return actionErr(error, "Plan could not be renewed.");
  }
}

export async function cancelSubscriptionAction(input: {
  workspaceId: string;
}): Promise<ActionResult<SubscriptionUpdateDto>> {
  try {
    const parsed = cancelSubscriptionSchema.parse(input);
    const user = await requireAdminActor();
    const result = await withDatabase(() =>
      cancelAdminSubscription(user, parsed),
    );
    revalidateAdminData();
    return actionOk(result);
  } catch (error) {
    return actionErr(error, "Plan could not be cancelled.");
  }
}
