import type { MetadataRoute } from "next";
import { ROUTES } from "@/lib/config/routes";
import { absoluteSiteUrl } from "@/lib/seo/site-url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: ROUTES.home, disallow: [ROUTES.workspace, "/api/"] },
      { userAgent: "Googlebot", allow: ROUTES.home, disallow: [ROUTES.workspace, "/api/"] },
    ],
    sitemap: absoluteSiteUrl(ROUTES.sitemap),
  };
}
