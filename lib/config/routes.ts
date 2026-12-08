/**
 * Centralized application routes and API endpoints.
 * Do not modify paths — public URL and API contracts must remain identical.
 */

export const ROUTES = {
  home: "/",
  featuresAnchor: "/#features",
  whoItsForAnchor: "/#who-its-for",
  aboutUs: "/about-us",
  contactUs: "/contact-us",
  pricing: "/pricing",
  howToUse: "/how-to-use",
  inventoryManagement: "/inventory-management",
  billingInventory: "/billing-inventory",
  customerSupplierAccounts: "/customer-supplier-accounts",
  dailyCashClosing: "/daily-cash-closing",
  guides: "/guides",
  templates: "/templates",
  stocktakeSheetTemplate: "/templates/stocktake-sheet",
  privacyPolicy: "/privacy-policy",
  termsAndConditions: "/terms-and-conditions",
  signIn: "/sign-in",
  signUp: "/sign-up",
  teamSignUp: "/team-sign-up",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  workspace: "/workspace",
  workspaceAdmin: "/workspace/admin",
  sitemap: "/sitemap.xml",
} as const;

export const API_ROUTES = {
  workspace: "/api/workspace",
  attachments: "/api/attachments",
  emailDrain: "/api/internal/email-drain",
} as const;

export const CONTACT_LINKS = {
  supportEmail: "mailto:hello@stockhale.app",
  renewPlanEmail: "mailto:hello@stockhale.app?subject=Renew%20StockHale%20plan",
  bridgeHomies: "https://bridgehomies.com",
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];
