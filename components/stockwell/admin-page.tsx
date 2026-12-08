"use client";

import { AdminPanel } from "@/components/stockwell/admin-panel";
import { ROUTES } from "@/lib/config/routes";

export function AdminPage() {
  return (
    <div className="admin-expired-shell">
      <AdminPanel onBack={() => window.location.assign(ROUTES.workspace)} />
    </div>
  );
}
