import Link from "next/link";
import { ROUTES } from "@/lib/config/routes";

export default function NotFound() {
  return (
    <main className="trial-lock">
      <section>
        <span className="section-eyebrow">404 · NOT FOUND</span>
        <h1>We could not find that page</h1>
        <p>
          The page you requested may have moved or is no longer available.
        </p>
        <div className="row gap-2">
          <Link className="trial-contact" href={ROUTES.home}>
            Back to StockHale
          </Link>
          <Link className="trial-contact" href={ROUTES.workspace}>
            Open workspace
          </Link>
        </div>
      </section>
    </main>
  );
}
