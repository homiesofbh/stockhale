"use client";

import Link from "next/link";
import { CONTACT_LINKS, ROUTES } from "@/lib/config/routes";

export function WorkspaceLoadingView() {
  return (
    <div className="loading">
      StockHale<span>Opening your workspace…</span>
    </div>
  );
}

export function NoModulesAssignedView({ onSignOut }: { onSignOut: () => void }) {
  return (
    <div className="loading">
      No modules assigned.<span>Ask your workspace owner for access.</span>
      <button onClick={onSignOut}>Sign out</button>
    </div>
  );
}

export function WorkspaceSignedOutView() {
  return (
    <div className="loading">
      StockHale<Link href={ROUTES.signIn}>Sign in to open your workspace</Link>
    </div>
  );
}

export function WaitingForBusinessSetupView() {
  return (
    <main className="business-setup-shell">
      <section className="business-setup-card">
        <span className="section-eyebrow">WORKSPACE SETUP</span>
        <h1>Waiting for your workspace owner</h1>
        <p>
          The owner needs to finish the one-time business setup before the team
          can start using this workspace.
        </p>
      </section>
    </main>
  );
}

export function WorkspaceLockedView({
  isPlatformAdmin,
  alertRole = false,
  onSignOut,
}: {
  isPlatformAdmin: boolean;
  alertRole?: boolean;
  onSignOut: () => void;
}) {
  if (isPlatformAdmin && !alertRole) {
    return (
      <div className="trial-lock">
        <section>
          <span className="section-eyebrow">ADMINISTRATION</span>
          <h1>Workspace access paused</h1>
          <p>
            Your workspace plan has expired. Open administration to review plans
            and restore access.
          </p>
          <Link className="pricing-action" href={ROUTES.workspaceAdmin}>
            Open administration
          </Link>
          <button onClick={onSignOut}>Sign out</button>
        </section>
      </div>
    );
  }
  return (
    <div className="trial-lock">
      <section role={alertRole ? "alert" : undefined}>
        <span className="section-eyebrow">WORKSPACE ACCESS PAUSED</span>
        <h1>Plan expired</h1>
        <p>
          Your plan has expired. Contact the StockHale team for further
          assistance.
        </p>
        <a className="trial-contact" href={CONTACT_LINKS.renewPlanEmail}>
          Contact StockHale team
        </a>
        <button onClick={onSignOut}>Sign out</button>
      </section>
    </div>
  );
}
