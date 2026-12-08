import { betterAuth, type BetterAuthOptions } from "better-auth";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { PostgresDialect } from "kysely";
import { scryptSync, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import {
  getCanonicalAuthUrl,
  getEmailConfig,
  getEnv,
  isEmailDeliveryConfigured,
  isPublicSignupDisabled,
} from "../config/env";
import { ROUTES } from "../config/routes";
import { AppError } from "../errors";
import { db } from "./database";

function passwordResetDeliveryConfigured(): boolean {
  return isEmailDeliveryConfigured();
}

async function sendPasswordResetEmail({
  email,
  token,
}: {
  email: string;
  token: string;
}) {
  const baseURL = getCanonicalAuthUrl();
  const emailConfig = getEmailConfig();
  if (!baseURL || !emailConfig) {
    throw new AppError("Password reset email is not configured.", 503);
  }
  const resetURL = new URL(ROUTES.resetPassword, baseURL);
  resetURL.searchParams.set("token", token);
  const url = resetURL.href;
  const htmlURL = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${emailConfig.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: emailConfig.from,
      to: [email],
      subject: "Reset your StockHale password",
      text: `Reset your StockHale password: ${url}\n\nThis link expires in one hour and can only be used once. If you did not request a reset, you can safely ignore this email.`,
      html: `<p>Reset your StockHale password:</p><p><a href="${htmlURL}">Reset password</a></p><p>This link expires in one hour and can only be used once. If you did not request a reset, you can safely ignore this email.</p>`,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Password reset email could not be sent.");
}

function createAuth(database: BetterAuthOptions["database"], allowTeamSignup = false) {
  const env = getEnv();
  const secret = env.BETTER_AUTH_SECRET;
  const baseURL = getCanonicalAuthUrl();
  if (!secret || secret.length < 32 || !baseURL) {
    throw new AppError(
      "Authentication is not configured. Set BETTER_AUTH_SECRET (at least 32 characters) and BETTER_AUTH_URL.",
      503,
    );
  }
  return betterAuth({
    appName: "StockHale",
    secret,
    baseURL,
    trustedOrigins: [new URL(baseURL).origin],
    database,
    user: { modelName: "users" },
    account: { modelName: "auth_accounts" },
    verification: { modelName: "auth_verifications" },
    session: {
      modelName: "auth_sessions",
      // 400 days is the browser maximum for persistent cookies (RFC 6265bis).
      // Combined with updateAge (24h), active sessions roll forward indefinitely
      // until the user explicitly signs out or clears browser cookies/cache.
      expiresIn: 400 * 86400,
      updateAge: 86400,
      cookieCache: { enabled: false },
    },
    emailAndPassword: {
      enabled: true,
      // Better Auth blocks its sign-up API when public signup is disabled.
      // Invited team members use a separately scoped instance that permits signup.
      disableSignUp: isPublicSignupDisabled() && !allowTeamSignup,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, token }) => {
        // Do not hold the response open for a mail provider. Better Auth has
        // already created the short-lived, single-use verification token.
        void sendPasswordResetEmail({ email: user.email, token }).catch(
          (error) => console.error("Password reset email failed:", error),
        );
      },
      password: {
        hash: hashPassword,
        // Preserve passwords when importing the previous SQLite database.
        verify: async ({ hash, password }) => {
          if (/^stockwell-legacy:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash)) {
            const [, salt, key] = hash.split(":");
            return timingSafeEqual(
              scryptSync(password, salt, 64),
              Buffer.from(key, "hex"),
            );
          }
          return verifyPassword({ hash, password });
        },
      },
    },
    advanced: {
      cookiePrefix: "stockwell",
      defaultCookieAttributes: { httpOnly: true, sameSite: "strict" },
    },
  });
}

export { passwordResetDeliveryConfigured };

export function getAuth(client?: PoolClient, allowTeamSignup = false) {
  if (!client) return createAuth(db());
  // Account, credential, session and workspace creation share one transaction.
  // The outer transaction owns this connection and its release/commit lifecycle.
  const scopedClient = new Proxy(client, {
    get(target, key) {
      if (key === "release") return () => {};
      const value = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return createAuth({
    dialect: new PostgresDialect({
      pool: {
        options: {},
        connect: async () => scopedClient,
        end: async () => {},
      },
    }),
    type: "postgres",
    transaction: false,
  }, allowTeamSignup);
}
