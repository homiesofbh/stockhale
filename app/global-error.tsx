"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ROUTES } from "@/lib/config/routes";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled root error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body>
        <main className="trial-lock" role="alert">
          <section>
            <span className="section-eyebrow">APPLICATION ERROR</span>
            <h1>StockHale ran into an unexpected problem</h1>
            <p>
              Please retry the page. If the issue persists, return to the home
              page or sign in again.
            </p>
            <div className="row gap-2">
              <button type="button" className="primary" onClick={reset}>
                Retry
              </button>
              <Link className="trial-contact" href={ROUTES.home}>
                Go home
              </Link>
            </div>
          </section>
        </main>
      </body>
    </html>
  );
}
