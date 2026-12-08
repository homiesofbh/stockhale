"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ROUTES } from "@/lib/config/routes";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <main className="trial-lock" role="alert">
      <section>
        <span className="section-eyebrow">SOMETHING WENT WRONG</span>
        <h1>Unable to load this page</h1>
        <p>
          An unexpected error interrupted this screen. You can retry without
          losing saved records.
        </p>
        <div className="row gap-2">
          <button type="button" className="primary" onClick={reset}>
            Try again
          </button>
          <Link className="trial-contact" href={ROUTES.home}>
            Return home
          </Link>
        </div>
      </section>
    </main>
  );
}
