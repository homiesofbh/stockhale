/**
 * Shared client-safe platform administration constants.
 */
export const PLATFORM_ADMIN_EMAIL = "homiesbridge@gmail.com";

export function isPlatformAdminEmail(emailAddress: string): boolean {
  return emailAddress.trim().toLowerCase() === PLATFORM_ADMIN_EMAIL;
}
