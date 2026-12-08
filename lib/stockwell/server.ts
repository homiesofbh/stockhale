/**
 * Backward-compatible server service facade.
 * Delegates all domain logic to `services/` and data access to `lib/dal/`.
 */
export { db } from "./database";
export {
  authenticate,
  authorize,
  logout,
  PLATFORM_ADMIN_EMAIL,
  requestPasswordReset,
  resetPassword,
} from "@/services/auth.service";
export {
  adminOverview,
  adminTestimonials,
  cancelAdminSubscription,
  publicTestimonials,
  renewAdminSubscription,
  reviewTestimonial,
  submitTestimonial,
  updateAdminSubscription,
} from "@/services/admin.service";
export {
  activityDigestDue,
  deliverEmails,
  runScheduledEmailDrain,
} from "@/services/email.service";
export {
  recordAudit,
  snapshot,
  workspaceDetails,
  workspaceReport,
  workspaceRevision,
} from "@/services/workspace.service";
export { workspaceCollection } from "@/services/workspace-collections.service";
export { mutate } from "@/services/workspace-mutations.service";
