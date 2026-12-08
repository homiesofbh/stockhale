/**
 * Centralized, schema-validated environment configuration.
 * Preserves all existing environment variable names without changes.
 */
import { v, type Infer } from "@/lib/validation/schema";

const optionalTrimmedString = v
  .string()
  .transform((value) => value.trim())
  .optional();

const envSchema = v.object({
  NODE_ENV: v.enum(["development", "production", "test"]).default("development"),
  NEXT_RUNTIME: optionalTrimmedString,
  VERCEL: optionalTrimmedString,
  DATABASE_URL: optionalTrimmedString,
  BETTER_AUTH_SECRET: optionalTrimmedString,
  BETTER_AUTH_URL: optionalTrimmedString,
  STOCKWELL_ORIGIN: optionalTrimmedString,
  RESEND_API_KEY: optionalTrimmedString,
  RESEND_FROM: optionalTrimmedString,
  DISABLE_PUBLIC_SIGNUP: optionalTrimmedString,
  EMAIL_DRAIN_SECRET: optionalTrimmedString,
  STOCKHALE_TRUSTED_CLIENT_IP_HEADER: optionalTrimmedString,
  NEXT_PUBLIC_SITE_URL: optionalTrimmedString,
});

export type AppEnv = Infer<typeof envSchema>;

function readRawEnv(): Record<string, unknown> {
  return {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_RUNTIME: process.env.NEXT_RUNTIME,
    VERCEL: process.env.VERCEL,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
    STOCKWELL_ORIGIN: process.env.STOCKWELL_ORIGIN,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    RESEND_FROM: process.env.RESEND_FROM,
    DISABLE_PUBLIC_SIGNUP: process.env.DISABLE_PUBLIC_SIGNUP,
    EMAIL_DRAIN_SECRET: process.env.EMAIL_DRAIN_SECRET,
    STOCKHALE_TRUSTED_CLIENT_IP_HEADER: process.env.STOCKHALE_TRUSTED_CLIENT_IP_HEADER,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  };
}

/**
 * Reads and validates current process environment variables.
 * Evaluated dynamically so tests mutating `process.env` at runtime are respected.
 */
export function getEnv(): AppEnv {
  return envSchema.parse(readRawEnv());
}

export function isProduction(): boolean {
  return getEnv().NODE_ENV === "production";
}

export function isDevelopment(): boolean {
  return getEnv().NODE_ENV === "development";
}

export function isPublicSignupDisabled(): boolean {
  return getEnv().DISABLE_PUBLIC_SIGNUP === "true";
}

export function getCanonicalAuthUrl(): string | undefined {
  const env = getEnv();
  return env.BETTER_AUTH_URL || env.STOCKWELL_ORIGIN || undefined;
}

export function isEmailDeliveryConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.RESEND_API_KEY && env.RESEND_FROM);
}

export function getEmailConfig(): { apiKey: string; from: string } | null {
  const env = getEnv();
  if (!env.RESEND_API_KEY || !env.RESEND_FROM) return null;
  return { apiKey: env.RESEND_API_KEY, from: env.RESEND_FROM };
}

export function getTrustedClientIpHeader(): string {
  return getEnv().STOCKHALE_TRUSTED_CLIENT_IP_HEADER || "x-forwarded-for";
}

export function getConfiguredSiteUrl(): string {
  return getEnv().NEXT_PUBLIC_SITE_URL || "https://stockhale.app";
}
