"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ROUTES } from "@/lib/config/routes";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Admin route error:", error);
  }, [error]);

  return (
    <main className="trial-lock" role="alert">
      <section>
        <span className="section-eyebrow">ADMINISTRATION ERROR</span>
        <h1>Unable to load administration</h1>
        <p>Retry loading the admin console or return to your workspace.</p>
        <div className="row gap-2">
          <button type="button" className="primary" onClick={reset}>
            Try again
          </button>
          <Link className="trial-contact" href={ROUTES.workspace}>
            Back to workspace
          </Link>
        </div>
      </section>
    </main>
  );
}
