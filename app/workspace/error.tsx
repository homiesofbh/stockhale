"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ROUTES } from "@/lib/config/routes";

export default function WorkspaceError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Workspace route error:", error);
  }, [error]);

  return (
    <main className="trial-lock" role="alert">
      <section>
        <span className="section-eyebrow">WORKSPACE ERROR</span>
        <h1>Could not load your workspace</h1>
        <p>
          Your local changes remain stored on this device. Retry loading or sign
          in again.
        </p>
        <div className="row gap-2">
          <button type="button" className="primary" onClick={reset}>
            Retry workspace
          </button>
          <Link className="trial-contact" href={ROUTES.signIn}>
            Sign in
          </Link>
        </div>
      </section>
    </main>
  );
}
