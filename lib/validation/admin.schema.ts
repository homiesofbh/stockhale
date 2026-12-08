import { ADMIN_PLANS } from "@/lib/dto/admin.dto";
import { v, type Infer } from "./schema";
import { requiredText } from "./auth.schema";

export const adminSortSchema = v.enum([
  "alphabetical",
  "accountCreated",
  "planActivated",
  "planExpires",
  "subscription",
] as const);

export const adminOverviewQuerySchema = v.object({
  query: v.string().default(""),
  subscription: v.string().default("All"),
  sort: v.string().default("alphabetical"),
  direction: v.string().default("asc"),
  page: v.coerceNumber().default(1),
  pageSize: v.coerceNumber().default(10),
});

export const updateSubscriptionSchema = v.object({
  workspaceId: requiredText(200),
  subscription: v.enum(ADMIN_PLANS, "Choose a valid subscription."),
  term: v.enum(["monthly", "yearly"] as const).nullable().optional(),
});

export const renewSubscriptionSchema = v.object({
  workspaceId: requiredText(200),
  term: v.enum(["monthly", "yearly"] as const, "Choose a monthly or yearly renewal term."),
});

export const cancelSubscriptionSchema = v.object({
  workspaceId: requiredText(200),
});

export const submitTestimonialSchema = v.object({
  quote: requiredText(1200),
  name: requiredText(120),
  business: v
    .unknown()
    .transform((value) => (typeof value === "string" ? value.trim().slice(0, 160) : "")),
  rating: v
    .coerceNumber("Choose a rating from 1 to 5.")
    .int("Choose a rating from 1 to 5.")
    .min(1, "Choose a rating from 1 to 5.")
    .max(5, "Choose a rating from 1 to 5."),
});

export const reviewTestimonialSchema = v.object({
  id: requiredText(100),
  status: v.enum(["approved", "denied"] as const, "Choose approve or deny."),
});

export type AdminOverviewQuery = Infer<typeof adminOverviewQuerySchema>;
export type UpdateSubscriptionInput = Infer<typeof updateSubscriptionSchema>;
export type RenewSubscriptionInput = Infer<typeof renewSubscriptionSchema>;
export type CancelSubscriptionInput = Infer<typeof cancelSubscriptionSchema>;
export type SubmitTestimonialInput = Infer<typeof submitTestimonialSchema>;
export type ReviewTestimonialInput = Infer<typeof reviewTestimonialSchema>;

export function parseAdminOverviewSearchParams(params: URLSearchParams): AdminOverviewQuery {
  return adminOverviewQuerySchema.parse({
    query: params.get("q") || "",
    subscription: params.get("subscription") || "All",
    sort: params.get("sort") || "alphabetical",
    direction: params.get("direction") || "asc",
    page: Number(params.get("page") || 1),
    pageSize: Number(params.get("pageSize") || 10),
  });
}
