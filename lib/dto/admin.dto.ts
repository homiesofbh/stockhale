/**
 * Server-to-client DTOs for platform administration and public testimonials.
 */

export const ADMIN_PLANS = [
  "Free",
  "Starter",
  "Growth",
  "Business",
  "Pro",
  "Enterprise",
] as const;

export type AdminPlan = (typeof ADMIN_PLANS)[number];

export type PlanPriceDto = {
  currency: "PKR" | "USD";
  monthly: number;
  yearly: number;
};

export type AdminWorkspaceUsageDto = {
  products: number;
  sales: number;
  purchases: number;
  customers: number;
  suppliers: number;
  activity: number;
  revision: number;
};

export type AdminWorkspaceDto = {
  id: string;
  name: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
  subscription: string;
  accountCreatedAt: string;
  trialStartedAt: string | null;
  planActive: boolean;
  planActivatedAt: string | null;
  planExpiresAt: string | null;
  accessRevokedAt: string | null;
  locked: boolean;
  trialEndsAt: string | null;
  countryCode: string | null;
  price: PlanPriceDto;
  memberCount: number;
  workforceEmailCount: number;
  usage: AdminWorkspaceUsageDto;
  lastActivityAt: string | null;
};

export type AdminOverviewDto = {
  plans: readonly AdminPlan[];
  totals: {
    users: number;
    workspaces: number;
    workforceEmails: number;
  };
  filteredCount: number;
  page: number;
  pageSize: number;
  workspaces: AdminWorkspaceDto[];
};

export type PublicTestimonialDto = {
  id: string;
  name: string;
  business: string;
  quote: string;
  rating: number;
};

export type AdminTestimonialDto = PublicTestimonialDto & {
  status: string;
  createdAt: string;
  workspaceName: string;
  ownerEmail: string;
};

export type SubscriptionUpdateDto = {
  ok: true;
  workspaceId: string;
  subscription: string;
  planActive: boolean;
  planExpiresAt?: string | Date | null;
  appliedAt?: string;
};
