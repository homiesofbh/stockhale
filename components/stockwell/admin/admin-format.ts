import type { AdminWorkspaceDto } from "@/lib/dto/admin.dto";

export type AdminTone = "green" | "amber" | "neutral";

export type AdminWorkspaceSort =
  | "alphabetical"
  | "accountCreated"
  | "planActivated"
  | "planExpires"
  | "subscription";

const PRICES: Record<"PKR" | "USD", Record<string, [number, number]>> = {
  PKR: {
    Starter: [999, 9990],
    Growth: [2499, 24990],
    Business: [5999, 59990],
    Pro: [5999, 59990],
  },
  USD: {
    Starter: [12, 120],
    Growth: [29, 290],
    Business: [69, 690],
    Pro: [69, 690],
  },
};

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export function formatAdminDate(value: string | Date | null | undefined): string {
  return value ? dateFormatter.format(new Date(value)) : "Not recorded";
}

export function formatPlanLabel(plan: string, countryCode: string | null): string {
  if (plan === "Free") return "Free · no paid access";
  if (plan === "Enterprise") return "Enterprise · custom";

  const currency = countryCode === "PK" ? "PKR" : "USD";
  const [monthly, yearly] = PRICES[currency][plan] ?? [0, 0];
  const name = plan === "Pro" ? "Pro (legacy)" : plan;

  return `${name} · ${currency} ${monthly.toLocaleString()}/mo · ${yearly.toLocaleString()}/yr`;
}

export function getWorkspaceAccessBadge(item: AdminWorkspaceDto): {
  label: string;
  tone: AdminTone;
} {
  if (item.planActive) return { label: "Active", tone: "green" };

  if (item.locked) {
    const trialExpired =
      Boolean(item.trialEndsAt) && Date.now() >= Date.parse(item.trialEndsAt || "");
    return {
      label: trialExpired ? "Trial expired · locked" : "Access revoked · locked",
      tone: "amber",
    };
  }

  if (item.trialStartedAt) return { label: "Trial active", tone: "neutral" };
  return { label: "Legacy access", tone: "neutral" };
}
