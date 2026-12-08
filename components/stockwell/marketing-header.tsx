"use client";

import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ROUTES } from "@/lib/config/routes";

export function MarketingHeader({
  isAuthenticated,
}: {
  isAuthenticated?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [clientAuthenticated, setClientAuthenticated] = useState(false);

  useEffect(() => {
    if (isAuthenticated !== undefined) return;
    try {
      setClientAuthenticated(Boolean(localStorage.getItem("stockhale.active")));
    } catch {
      setClientAuthenticated(false);
    }
  }, [isAuthenticated]);

  const loggedIn = isAuthenticated ?? clientAuthenticated;

  return (
    <header className="marketing-header">
      <Link className="brand marketing-brand" href={ROUTES.home} aria-label="StockHale home">
        <span className="brand-mark"><span>S</span></span>
        <span>STOCKHALE<span className="brand-dot">.</span></span>
      </Link>
      <nav className="marketing-nav" aria-label="Main navigation">
        <Link href={ROUTES.featuresAnchor}>Platform</Link>
        <Link href={ROUTES.inventoryManagement}>Inventory</Link>
        <Link href={ROUTES.pricing}>Pricing</Link>
        <Link href={ROUTES.howToUse}>How to use</Link>
        <Link href={ROUTES.guides}>Guides</Link>
        <Link href={ROUTES.aboutUs}>Our story</Link>
        <Link href={ROUTES.contactUs}>Contact</Link>
      </nav>
      <div className="marketing-header-actions">
        {loggedIn ? (
          <Link className="marketing-cta small" href={ROUTES.workspace}>
            Dashboard <ArrowUpRight size={15} />
          </Link>
        ) : (
          <>
            <Link className="marketing-login" href={ROUTES.signIn}>Log in</Link>
            <Link className="marketing-cta small" href={ROUTES.signUp}>
              Get started <ArrowUpRight size={15} />
            </Link>
          </>
        )}
      </div>
      <button
        className="marketing-menu"
        aria-label={menuOpen ? "Close navigation" : "Open navigation"}
        aria-expanded={menuOpen}
        aria-controls="marketing-mobile-navigation"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        {menuOpen ? <X size={21} /> : <Menu size={21} />}
      </button>
      {menuOpen && (
        <nav
          id="marketing-mobile-navigation"
          className="mobile-marketing-nav"
          aria-label="Mobile navigation"
        >
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.featuresAnchor}>Platform</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.inventoryManagement}>Retail inventory</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.billingInventory}>Billing + stock</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.pricing}>Pricing</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.howToUse}>How to use</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.guides}>Guides</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.aboutUs}>Our story</Link>
          <Link onClick={() => setMenuOpen(false)} href={ROUTES.contactUs}>Contact</Link>
          {loggedIn ? (
            <Link onClick={() => setMenuOpen(false)} href={ROUTES.workspace}>
              Dashboard <ArrowUpRight size={15} />
            </Link>
          ) : (
            <>
              <Link onClick={() => setMenuOpen(false)} href={ROUTES.signIn}>Log in</Link>
              <Link onClick={() => setMenuOpen(false)} href={ROUTES.signUp}>
                Get started <ArrowUpRight size={15} />
              </Link>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
