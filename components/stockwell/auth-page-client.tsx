"use client";

import Link from "next/link";
import { useAuthForm } from "@/hooks/use-auth-form";
import { ROUTES } from "@/lib/config/routes";

export function AuthPageClient({
  signup = false,
  team = false,
  allowPublicSignup = true,
}: {
  signup?: boolean;
  team?: boolean;
  allowPublicSignup?: boolean;
}) {
  const {
    error,
    busy,
    invite,
    showPassword,
    setShowPassword,
    teamSignup,
    publicSignupUnavailable,
    submit,
  } = useAuthForm({ signup, team, allowPublicSignup });

  return (
    <main className="auth-shell">
      <section className="auth-intro">
        <Link className="brand marketing-brand" href={ROUTES.home}>
          <span className="brand-mark"><span>S</span></span>
          <span>STOCKHALE<span className="brand-dot">.</span></span>
        </Link>
        <span className="eyebrow">YOUR BUSINESS. IN GOOD ORDER.</span>
        <h1>
          {signup
            ? teamSignup
              ? "Your place on the team."
              : publicSignupUnavailable
                ? "New accounts are closed."
                : "A workspace for your business."
            : "Welcome back to your business."}
        </h1>
        <p>
          Inventory, production, sales, and your team — connected wherever your day takes you.
        </p>
      </section>
      <section className="auth-card">
        <h2>
          {signup
            ? teamSignup
              ? "Team member signup"
              : publicSignupUnavailable
                ? "Signup unavailable"
                : "Create your workspace"
            : "Sign in"}
        </h2>
        <p>
          {signup
            ? teamSignup
              ? "Use the email assigned by your workspace owner and create your own password."
              : publicSignupUnavailable
                ? "New account creation is currently unavailable. If you were invited to a workspace, open the signup link from your workspace owner."
                : "Enter your details to get started."
            : "Use your account to open StockHale."}
        </p>
        {!publicSignupUnavailable && (
          <form onSubmit={submit}>
            {signup && (
              <label className="field">
                <span>Your name</span>
                <input name="name" required maxLength={200} autoComplete="name" />
              </label>
            )}
            {signup && !team && !invite && (
              <label className="field">
                <span>Business name</span>
                <input name="storeName" required maxLength={200} />
              </label>
            )}
            <label className="field">
              <span>{teamSignup ? "Assigned email" : "Email"}</span>
              <input name="email" type="email" required autoComplete="email" />
            </label>
            <div className="field">
              <span>
                <label htmlFor="auth-password">Password</label>
              </span>
              <div className="auth-password-input">
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={signup ? 12 : 1}
                  maxLength={128}
                  autoComplete={signup ? "new-password" : "current-password"}
                />
                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-controls="auth-password"
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
            {signup && (
              <label className="field">
                <span>Confirm password</span>
                <input
                  name="confirmPassword"
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                />
              </label>
            )}
            {signup && <small>At least 12 characters.</small>}
            {signup && (
              <label className="auth-legal-consent">
                <input name="legalConsent" type="checkbox" required />
                <span>
                  I agree to the{" "}
                  <Link href={ROUTES.termsAndConditions} target="_blank" rel="noreferrer">
                    Terms &amp; Conditions
                  </Link>{" "}
                  and acknowledge the{" "}
                  <Link href={ROUTES.privacyPolicy} target="_blank" rel="noreferrer">
                    Privacy Policy
                  </Link>
                  .
                </span>
              </label>
            )}
            {team && !invite && (
              <p role="alert" className="form-error">
                Open the signup link provided by your workspace owner to join
                their workspace.
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy || (team && !invite)}>
              {busy
                ? "Please wait…"
                : signup
                  ? teamSignup
                    ? "Join workspace"
                    : "Create account"
                  : "Sign in"}
            </button>
          </form>
        )}
        {!publicSignupUnavailable && (
          <p>
            {signup
              ? "Already have an account?"
              : allowPublicSignup
                ? "New to StockHale?"
                : ""}{" "}
            {signup ? (
              <Link href={ROUTES.signIn}>Sign in</Link>
            ) : allowPublicSignup ? (
              <Link href={ROUTES.signUp}>Sign up</Link>
            ) : null}
          </p>
        )}
        {!signup && (
          <p>
            <Link href={ROUTES.forgotPassword}>Forgot your password?</Link>
          </p>
        )}
        {!team && !invite && (
          <p>
            <Link href={ROUTES.teamSignUp}>Team member signup</Link>
          </p>
        )}
      </section>
    </main>
  );
}
