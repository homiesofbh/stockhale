import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CONTACT_LINKS, ROUTES } from "@/lib/config/routes";

export function MarketingFooter() {
  return (
    <footer className="marketing-footer">
      <div className="footer-invitation">
        <span className="section-eyebrow">YOUR STORE. IN GOOD ORDER.</span>
        <div>
          <h2>
            A clearer view.
            <br />
            A better day at work.
          </h2>
          <Link className="marketing-cta" href={ROUTES.signUp}>
            Create your workspace <ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="footer-main">
        <div className="footer-brand-col">
          <Link className="brand marketing-brand" href={ROUTES.home}>
            <span className="brand-mark">
              <span>S</span>
            </span>
            <span>
              STOCKHALE<span className="brand-dot">.</span>
            </span>
          </Link>
          <p>Good business starts with a clear view.</p>
          <span className="footer-location">
            <span className="live-dot" aria-hidden="true" /> Made for
            independent retail
          </span>
        </div>

        <nav className="footer-links" aria-label="Footer">
          <div>
            <b>Explore</b>
            <Link href={ROUTES.featuresAnchor}>Platform</Link>
            <Link href={ROUTES.inventoryManagement}>Retail inventory</Link>
            <Link href={ROUTES.billingInventory}>Billing + stock</Link>
            <Link href={ROUTES.customerSupplierAccounts}>Customer + supplier accounts</Link>
            <Link href={ROUTES.dailyCashClosing}>Daily cash closing</Link>
            <Link href={ROUTES.whoItsForAnchor}>Who it’s for</Link>
          </div>
          <div>
            <b>Get started</b>
            <Link href={ROUTES.howToUse}>How to use</Link>
            <Link href={ROUTES.guides}>Retail guides</Link>
            <Link href={ROUTES.templates}>Templates</Link>
            <Link href={ROUTES.pricing}>Pricing</Link>
            <Link href={ROUTES.signUp}>
              Create an account <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
            <Link href={ROUTES.signIn}>Log in</Link>
          </div>
          <div>
            <b>Company</b>
            <Link href={ROUTES.aboutUs}>About us</Link>
            <Link href={ROUTES.contactUs}>Contact</Link>
            <Link href={ROUTES.privacyPolicy}>Privacy policy</Link>
            <Link href={ROUTES.termsAndConditions}>Terms &amp; conditions</Link>
          </div>
        </nav>
      </div>

      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} StockHale. All rights reserved.</span>
        <a
          className="bridge-homies-credit"
          href={CONTACT_LINKS.bridgeHomies}
          target="_blank"
          rel="noopener noreferrer"
        >
          Made by <strong>Bridge Homies</strong>
          <ArrowUpRight size={13} aria-hidden="true" />
        </a>
      </div>
    </footer>
  );
}
