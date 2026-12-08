import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { headers as nextHeaders } from "next/headers";
import { redirect } from "next/navigation";
import {
  isPlatformAdminEmail,
  PLATFORM_ADMIN_EMAIL,
} from "@/lib/config/admin";
import {
  getTrustedClientIpHeader,
  isProduction,
  isPublicSignupDisabled,
} from "@/lib/config/env";
import { ROUTES } from "@/lib/config/routes";
import { runInTransaction } from "@/lib/dal/db-helpers";
import {
  backfillWorkspaceCountry,
  consumeRateLimit,
  createWorkspace,
  deleteInviteByToken,
  deleteRateLimit,
  findInviteForSignup,
  insertWorkspaceMember,
} from "@/lib/dal/workspace.repository";
import type { SessionUserDto } from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";
import { getAuth, passwordResetDeliveryConfigured } from "@/lib/stockwell/auth";
import { withDatabase } from "@/lib/stockwell/database";
import { modules } from "@/lib/stockwell/workspace";
import {
  emailSchema,
  passwordSchema,
  requestPasswordResetSchema,
  requiredText,
  resetPasswordSchema,
} from "@/lib/validation/auth.schema";

export { isPlatformAdminEmail, PLATFORM_ADMIN_EMAIL };

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function trustedClientIp(request: Request): string | undefined {
  const header = getTrustedClientIpHeader();
  if (!/^[a-z0-9-]+$/i.test(header)) return undefined;
  const value = request.headers.get(header)?.trim();
  return value && isIP(value) ? value : undefined;
}

export function signupCountry(request: Request): string | null {
  const country = (
    request.headers.get("cf-ipcountry") ||
    request.headers.get("x-vercel-ip-country") ||
    ""
  )
    .trim()
    .toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : null;
}

export async function enforceRateLimit(
  key: string,
  maximum: number,
  windowMs: number,
): Promise<void> {
  const count = await consumeRateLimit(key, windowMs);
  if (count > maximum) {
    throw new AppError("Too many attempts. Try again later.", 429);
  }
}

export function requirePlatformAdmin(user: SessionUserDto): void {
  if (!isPlatformAdminEmail(user.email || "")) {
    throw new AppError("Admin access is restricted.", 403);
  }
}

export async function authorize(request: Request): Promise<{
  user: SessionUserDto;
  headers: Headers;
}> {
  const { response, headers } = await getAuth().api.getSession({
    headers: request.headers,
    returnHeaders: true,
    query: { disableCookieCache: true },
  });
  if (!response) {
    throw new AppError("Sign in to continue.", 401);
  }
  return {
    user: {
      id: response.user.id,
      name: response.user.name,
      email: response.user.email,
    },
    headers,
  };
}

export async function getServerSession(): Promise<SessionUserDto | null> {
  const requestHeaders = await nextHeaders();
  const session = await withDatabase(async () =>
    getAuth().api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    }),
  );
  if (!session) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
  };
}

export async function requireWorkspaceSession(): Promise<SessionUserDto> {
  const user = await getServerSession();
  if (!user) redirect(ROUTES.signIn);
  return user;
}

export async function requirePlatformAdminSession(): Promise<SessionUserDto> {
  const user = await requireWorkspaceSession();
  if (!isPlatformAdminEmail(user.email)) redirect(ROUTES.workspace);
  return user;
}

export async function authenticate(
  body: Record<string, unknown>,
  request: Request,
): Promise<{ user: SessionUserDto; headers: Headers }> {
  if (body.action === "signup" && isPublicSignupDisabled()) {
    throw new AppError("New account signup is currently unavailable.", 403);
  }
  const mail = emailSchema.parse(body.email);
  const password = passwordSchema.parse(body.password);
  const clientIp = trustedClientIp(request);
  if (!clientIp && isProduction()) {
    throw new AppError("Sign-in protection is unavailable for this request.", 503);
  }
  // Use the trusted edge address in production so an attacker cannot exhaust
  // another user's sign-in bucket by supplying only the victim's email.
  const key = clientIp ? `auth-ip:${sha256Hex(clientIp)}` : `auth:${mail}`;
  await enforceRateLimit(key, clientIp ? 100 : 20, 900_000);

  return runInTransaction(async (client) => {
    const auth = getAuth(client, body.action === "team-signup");
    if (body.action !== "signup" && body.action !== "team-signup") {
      const result = await auth.api.signInEmail({
        body: { email: mail, password, rememberMe: true },
        headers: request.headers,
        returnHeaders: true,
      });
      const countryCode = signupCountry(request);
      if (countryCode) {
        await backfillWorkspaceCountry(result.response.user.id, countryCode);
      }
      await deleteRateLimit(key);
      return {
        user: {
          id: result.response.user.id,
          name: result.response.user.name,
          email: result.response.user.email,
        },
        headers: result.headers,
      };
    }

    if (body.action === "team-signup" && !body.invite) {
      throw new AppError("Open the signup link provided by your workspace owner.", 400);
    }
    const name = requiredText(200).parse(body.name);
    const hasInvite = Boolean(body.invite);
    const storeName = hasInvite ? "" : requiredText(200).parse(body.storeName);
    const invite = hasInvite
      ? await findInviteForSignup(
          sha256Hex(requiredText(200).parse(body.invite)),
          mail,
          Date.now(),
        )
      : undefined;
    if (hasInvite && !invite) {
      throw new AppError("Invitation expired or does not match your email.", 400);
    }
    const result = await auth.api.signUpEmail({
      body: { email: mail, password, name },
      headers: request.headers,
      returnHeaders: true,
    });
    const user: SessionUserDto = {
      id: result.response.user.id,
      name: result.response.user.name,
      email: result.response.user.email,
    };
    if (invite) {
      await insertWorkspaceMember(invite.workspace, user.id, invite.modules);
      await deleteInviteByToken(invite.token);
    } else {
      await createWorkspace({
        id: randomUUID(),
        name: storeName,
        ownerId: user.id,
        countryCode: signupCountry(request),
        initialModules: modules,
      });
    }
    await deleteRateLimit(key);
    return { user, headers: result.headers };
  });
}

export async function requestPasswordReset(
  body: Record<string, unknown>,
  request: Request,
): Promise<{ ok: true }> {
  if (!passwordResetDeliveryConfigured()) {
    throw new AppError(
      "Password reset is unavailable until RESEND_API_KEY and RESEND_FROM are configured.",
      503,
    );
  }
  const { email: mail } = requestPasswordResetSchema.parse(body);
  const clientIp = trustedClientIp(request);
  if (!clientIp && isProduction()) {
    throw new AppError("Password reset protection is unavailable for this request.", 503);
  }
  if (clientIp) {
    await enforceRateLimit(`reset-ip:${sha256Hex(clientIp)}`, 20, 900_000);
  }
  await enforceRateLimit(`reset-email:${sha256Hex(mail)}`, 5, 3_600_000);
  await getAuth().api.requestPasswordReset({
    body: { email: mail },
    headers: request.headers,
  });
  // Do not reveal whether this address belongs to an account.
  return { ok: true };
}

export async function resetPassword(
  body: Record<string, unknown>,
  request: Request,
): Promise<{ ok: true }> {
  const { password, token } = resetPasswordSchema.parse(body);
  await getAuth().api.resetPassword({
    body: { newPassword: password, token },
    headers: request.headers,
  });
  return { ok: true };
}

export async function logout(request: Request): Promise<Headers> {
  const result = await getAuth().api.signOut({
    headers: request.headers,
    returnHeaders: true,
  });
  return result.headers;
}
