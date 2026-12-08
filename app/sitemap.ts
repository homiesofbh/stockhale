import type { MetadataRoute } from "next";
import { ROUTES } from "@/lib/config/routes";
import { absoluteSiteUrl } from "@/lib/seo/site-url";
import { workflowPages } from "@/lib/seo/workflow-content";

const publicRoutes = [
  "",
  ROUTES.aboutUs,
  ROUTES.contactUs,
  ROUTES.howToUse,
  ROUTES.inventoryManagement,
  ROUTES.billingInventory,
  ROUTES.guides,
  ROUTES.templates,
  ...workflowPages.map((page) => page.path),
  ROUTES.pricing,
  ROUTES.privacyPolicy,
  ROUTES.termsAndConditions,
];

export default function sitemap(): MetadataRoute.Sitemap {
  return publicRoutes.map((route) => ({
    url: absoluteSiteUrl(route),
    changeFrequency: route === "" ? "weekly" : "monthly",
    priority:
      route === ""
        ? 1
        : route === ROUTES.inventoryManagement || route === ROUTES.billingInventory
          ? 0.8
          : 0.6,
  }));
}
