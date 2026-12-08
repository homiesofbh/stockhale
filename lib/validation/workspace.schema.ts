import { v, type Infer } from "./schema";

export const WORKSPACE_COLLECTIONS = [
  "products",
  "customers",
  "suppliers",
  "purchases",
  "invoices",
  "movements",
  "payments",
  "expenses",
  "returns",
  "partners",
  "bankVouchers",
  "journals",
  "chequeEvents",
  "productionRuns",
  "recipes",
  "dailyCloses",
  "accounts",
  "financialAccounts",
  "accountDirectory",
  "paymentHistory",
  "chequeRegister",
  "partnerLedger",
  "activityLog",
  "financialTransactions",
  "walkInReview",
  "dashboardSummary",
] as const;

export type WorkspaceCollectionName = (typeof WORKSPACE_COLLECTIONS)[number];

export const collectionQuerySchema = v.object({
  collection: v.enum(WORKSPACE_COLLECTIONS, "Invalid collection."),
  module: v.string().default(""),
  query: v.string().default(""),
  secondaryQuery: v.string().default(""),
  productId: v.string().default(""),
  productRole: v.string().default(""),
  actor: v.string().default(""),
  moduleFilter: v.string().default(""),
  week: v.string().default(""),
  head: v.string().default(""),
  accountId: v.string().default(""),
  bankOnly: v.boolean().default(false),
  secondaryFrom: v.string().default(""),
  secondaryTo: v.string().default(""),
  from: v.string().default(""),
  to: v.string().default(""),
  category: v.string().default("All"),
  status: v.string().default("All"),
  paymentMethod: v.string().default("All"),
  snapshotDate: v.string().default(""),
  sortBy: v.string().default(""),
  sortDirection: v.enum(["asc", "desc"] as const).default("asc"),
  contactId: v.string().default(""),
  postedOnly: v.boolean().default(false),
  noContactOnly: v.boolean().default(false),
  unpaidOnly: v.boolean().default(false),
  forwardableOnly: v.boolean().default(false),
  tradeId: v.string().default(""),
  productIds: v.array(v.string()).default([]),
  page: v.coerceNumber().default(1),
  pageSize: v.coerceNumber().default(25),
});

export type CollectionQueryInput = Infer<typeof collectionQuerySchema>;

export const reportQuerySchema = v.object({
  query: v.string().default(""),
  from: v.string().default(""),
  to: v.string().default(""),
  status: v.string().default("All"),
  paymentMethod: v.string().default("All"),
  report: v.string().default("Billing report"),
  reportContact: v.string().default(""),
  reportProduct: v.string().default(""),
  reportCategory: v.string().default("All categories"),
  manufacturer: v.boolean().default(false),
  sortBy: v.string().default(""),
  sortDirection: v.enum(["asc", "desc"] as const).default("asc"),
  page: v.coerceNumber().default(1),
  pageSize: v.coerceNumber().default(25),
  all: v.boolean().default(false),
});

export type ReportQueryInput = Infer<typeof reportQuerySchema>;

export const workspacePostEnvelopeSchema = v.record();

export const previewGuideScreenSchema = v.enum([
  "opening-stock",
  "stock-history",
  "customer-accounts",
  "daily-closing",
  "low-stock",
  "returns",
] as const);

export type PreviewGuideScreen = Infer<typeof previewGuideScreenSchema>;

export function parseCollectionSearchParams(params: URLSearchParams): CollectionQueryInput {
  return collectionQuerySchema.parse({
    collection: params.get("collection") || "",
    module: params.get("module") || "",
    query: params.get("q") || "",
    secondaryQuery: params.get("q2") || "",
    productId: params.get("productId") || "",
    productRole: params.get("productRole") || "",
    actor: params.get("actor") || "",
    moduleFilter: params.get("moduleFilter") || "",
    week: params.get("week") || "",
    head: params.get("head") || "",
    accountId: params.get("accountId") || "",
    bankOnly: params.get("bankOnly") === "1",
    secondaryFrom: params.get("from2") || "",
    secondaryTo: params.get("to2") || "",
    from: params.get("from") || "",
    to: params.get("to") || "",
    category: params.get("category") || "All",
    status: params.get("status") || "All",
    paymentMethod: params.get("paymentMethod") || "All",
    snapshotDate: params.get("snapshotDate") || "",
    sortBy: params.get("sortBy") || "",
    sortDirection: params.get("sortDirection") === "desc" ? "desc" : "asc",
    contactId: params.get("contactId") || "",
    postedOnly: params.get("postedOnly") === "1",
    noContactOnly: params.get("noContactOnly") === "1",
    unpaidOnly: params.get("unpaidOnly") === "1",
    forwardableOnly: params.get("forwardableOnly") === "1",
    tradeId: params.get("tradeId") || "",
    productIds: (params.get("productIds") || "").split(",").filter(Boolean).slice(0, 5000),
    page: Number(params.get("page") || 1),
    pageSize: Number(params.get("pageSize") || 25),
  });
}

export function parseReportSearchParams(params: URLSearchParams): ReportQueryInput {
  return reportQuerySchema.parse({
    query: params.get("q") || "",
    from: params.get("from") || "",
    to: params.get("to") || "",
    status: params.get("status") || "All",
    paymentMethod: params.get("paymentMethod") || "All",
    report: params.get("name") || "Billing report",
    reportContact: params.get("contact") || "",
    reportProduct: params.get("product") || "",
    reportCategory: params.get("category") || "All categories",
    manufacturer: params.get("manufacturer") === "1",
    sortBy: params.get("sortBy") || "",
    sortDirection: params.get("sortDirection") === "desc" ? "desc" : "asc",
    page: Number(params.get("page") || 1),
    pageSize: Number(params.get("pageSize") || 25),
    all: params.get("all") === "1",
  });
}
