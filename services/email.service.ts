import { getEmailConfig } from "@/lib/config/env";
import {
  claimDueRenewalReminders,
  claimWorkspaceDigestLease,
  findDigestEligibleWorkspaces,
  findPendingDigestEvents,
  markDigestRetrying,
  markDigestSent,
  markEventEmailRetrying,
  markEventEmailSent,
  releaseWorkspaceDigestLease,
} from "@/lib/dal/email-outbox.repository";

export function activityDigestDue(
  date: Date,
  timeZone: string,
): { date: string; due: boolean } {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((item) => item.type === type)?.value || "00";
  const localDate = `${part("year")}-${part("month")}-${part("day")}`;
  return {
    date: localDate,
    due: Number(part("hour")) * 60 + Number(part("minute")) >= 23 * 60 + 58,
  };
}

let delivering = false;

export async function deliverEmails(): Promise<void> {
  const emailConfig = getEmailConfig();
  if (!emailConfig) return;
  if (delivering) return;
  delivering = true;
  try {
    // Non-digest messages (currently plan reminders) retain immediate delivery.
    const dueReminders = await claimDueRenewalReminders(
      Date.now(),
      Date.now() + 120_000,
    );
    for (const item of dueReminders) {
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${emailConfig.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `stockwell/${item.id}`,
          },
          body: JSON.stringify({
            from: emailConfig.from,
            to: [item.email],
            subject: `${item.name}: ${item.action}`,
            text: `${item.actor}\n${item.module}: ${item.action}\nRecords: ${item.records}\nAction time: ${item.occurredAt}\nSynced: ${item.receivedAt}`,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error("Email provider rejected delivery");
        await markEventEmailSent(item.id);
      } catch {
        const backoff = Math.min(3_600_000, 30_000 * 2 ** Math.min(item.attempts, 7));
        await markEventEmailRetrying(item.id, Date.now() + backoff);
      }
    }

    const workspaces = await findDigestEligibleWorkspaces(Date.now());
    for (const workspace of workspaces) {
      const claimed = await claimWorkspaceDigestLease(
        workspace.id,
        Date.now() + 120_000,
        Date.now(),
      );
      if (!claimed) continue;

      const timeZone = workspace.time_zone || "UTC";
      const { date: today, due } = activityDigestDue(new Date(), timeZone);
      const dueDate = workspace.digestDate
        ? String(workspace.digestDate).slice(0, 10)
        : null;
      // Keep the 23:58 due window open through local midnight, and send each
      // date only once. A delayed scheduled tick must not lose the digest.
      if (!due || dueDate === today) {
        await releaseWorkspaceDigestLease(workspace.id);
        continue;
      }

      const events = await findPendingDigestEvents(workspace.id, Date.now());
      if (!events.length) {
        await releaseWorkspaceDigestLease(workspace.id);
        continue;
      }

      const ids = events.map((event) => event.id);
      const digestKey = `stockwell/digest/${workspace.id}/${today}`;
      try {
        const rows = events
          .map(
            (event) =>
              `• ${event.actor}\n  ${event.module}: ${event.action}\n  Records: ${event.records}\n  Action time: ${event.occurredAt}\n  Synced: ${event.receivedAt}`,
          )
          .join("\n\n");
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${emailConfig.apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": digestKey,
          },
          body: JSON.stringify({
            from: emailConfig.from,
            to: [workspace.email],
            subject: `${workspace.name}: daily activity summary (${today})`,
            text: `Activity for ${today} (${timeZone})\n\n${rows}`,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error("Email provider rejected delivery");
        await markDigestSent(workspace.id, ids, today);
      } catch {
        const attempts = Math.max(...events.map((event) => Number(event.attempts || 0)));
        const backoff = Math.min(3_600_000, 30_000 * 2 ** Math.min(attempts, 7));
        await markDigestRetrying(workspace.id, ids, Date.now() + backoff);
      }
    }
  } finally {
    delivering = false;
  }
}

export async function runScheduledEmailDrain(): Promise<void> {
  return deliverEmails();
}
