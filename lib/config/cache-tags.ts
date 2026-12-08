/**
 * Centralized Next.js cache tags for server-side caching and on-demand revalidation.
 */
import { revalidatePath, revalidateTag } from "next/cache";
import { ROUTES } from "./routes";

export const CACHE_TAGS = {
  publicTestimonials: "public-testimonials",
  adminOverview: "admin-overview",
  adminTestimonials: "admin-testimonials",
  workspaceSnapshot: (workspaceId: string) => `workspace:${workspaceId}:snapshot`,
} as const;

export function revalidatePublicTestimonials(): void {
  revalidateTag(CACHE_TAGS.publicTestimonials, "max");
  revalidatePath(ROUTES.home);
}

export function revalidateAdminData(): void {
  revalidateTag(CACHE_TAGS.adminOverview, "max");
  revalidateTag(CACHE_TAGS.adminTestimonials, "max");
  revalidatePath(ROUTES.workspaceAdmin);
}
