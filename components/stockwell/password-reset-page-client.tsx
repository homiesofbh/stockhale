"use client";

import Link from "next/link";
import {
  useForgotPasswordForm,
  useResetPasswordForm,
} from "@/hooks/use-password-reset-form";
import { ROUTES } from "@/lib/config/routes";

export function ForgotPasswordPageClient() {
  const { busy, error, sent, submit } = useForgotPasswordForm();

  return (
    <AuthShell
      title="Reset your password"
      description="Enter your account email and we’ll send a reset link."
    >
      {sent ? (
        <p role="status">
          If an account matches that email, a password-reset link is on its way.
        </p>
      ) : (
        <form onSubmit={submit}>
          <label className="field">
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Sending…" : "Email reset link"}
          </button>
        </form>
      )}
      <p>
        <Link href={ROUTES.signIn}>Back to sign in</Link>
      </p>
    </AuthShell>
  );
}

export function ResetPasswordPageClient() {
  const { token, busy, error, complete, showPassword, setShowPassword, submit } =
    useResetPasswordForm();

  return (
    <AuthShell
      title="Choose a new password"
      description="Use at least 12 characters. Your other signed-in sessions will be closed."
    >
      {complete ? (
        <p role="status">
          Password updated. <Link href={ROUTES.signIn}>Sign in</Link> with your
          new password.
        </p>
      ) : (
        <form onSubmit={submit}>
          <label className="field">
            <span>New password</span>
            <div className="auth-password-input">
              <input
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
              <button
                type="button"
                className="auth-password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input
              name="confirmPassword"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || !token}>
            {busy ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
      {!complete && (
        <p>
          <Link href={ROUTES.forgotPassword}>Request a new link</Link>
        </p>
      )}
    </AuthShell>
  );
}

function AuthShell({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <main className="auth-shell">
      <section className="auth-intro">
        <Link className="brand marketing-brand" href={ROUTES.home}>
          <span className="brand-mark"><span>S</span></span>
          <span>STOCKHALE<span className="brand-dot">.</span></span>
        </Link>
        <span className="eyebrow">ACCOUNT SECURITY</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </section>
      <section className="auth-card">
        <h2>{title}</h2>
        {children}
      </section>
    </main>
  );
}
