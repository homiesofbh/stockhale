import type { TrialAccessDto, SessionUserDto } from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";

export type TrialAccessFields = {
  trial_started_at: string | Date | null;
  plan_active: boolean | null;
  plan_expires_at: string | Date | null;
  access_revoked_at: string | Date | null;
};

export function computeTrialAccess(w: TrialAccessFields): {
  trial: TrialAccessDto;
  locked: boolean;
} {
  const startedAt = w.trial_started_at
    ? new Date(w.trial_started_at).toISOString()
    : null;
  const endsAt = startedAt
    ? new Date(Date.parse(startedAt) + 72 * 60 * 60 * 1000).toISOString()
    : null;
  const revoked = Boolean(w.access_revoked_at);
  const expired = Boolean(endsAt && Date.now() >= Date.parse(endsAt));
  const planExpired = Boolean(
    w.plan_expires_at && Date.now() >= new Date(w.plan_expires_at).getTime(),
  );
  const locked = revoked || (expired && !w.plan_active) || planExpired;
  return {
    trial: {
      startedAt,
      endsAt,
      active: !locked && !w.plan_active,
      planActive: Boolean(w.plan_active),
      planExpiresAt: w.plan_expires_at
        ? new Date(w.plan_expires_at).toISOString()
        : null,
    },
    locked,
  };
}

export function accessExpiredMessage(w: Pick<TrialAccessFields, "plan_expires_at">): string {
  return w.plan_expires_at && Date.now() >= new Date(w.plan_expires_at).getTime()
    ? "Your plan has expired. Contact the StockHale team for further assistance."
    : "Your trial has expired. Contact the StockHale team for further assistance.";
}

export function requireWorkspaceAccess(w: TrialAccessFields): void {
  if (computeTrialAccess(w).locked) {
    throw new AppError(accessExpiredMessage(w), 402, "PLAN_EXPIRED");
  }
}

export function requireWorkspaceOwner(
  w: { owner: string },
  user: Pick<SessionUserDto, "id">,
): void {
  if (w.owner !== user.id) {
    throw new AppError("Only the workspace owner can do this.", 403);
  }
}
