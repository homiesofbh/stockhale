"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import { useAdminPanel } from "@/hooks/use-admin-panel";
import type { AdminOverviewDto } from "@/lib/dto/admin.dto";
import { AdminTestimonialsSection } from "./admin/admin-testimonials-section";
import { AdminWorkspacesSection } from "./admin/admin-workspaces-section";

function Totals({ totals }: { totals: AdminOverviewDto["totals"] }) {
  const items = [
    { label: "Registered users", value: totals.users },
    { label: "Workspaces", value: totals.workspaces },
    { label: "Workforce email addresses", value: totals.workforceEmails },
  ];

  return (
    <div className="admin-totals">
      {items.map((item) => (
        <article key={item.label}>
          <span>{item.label}</span>
          <strong>{item.value.toLocaleString()}</strong>
        </article>
      ))}
    </div>
  );
}

export function AdminPanel({ onBack }: { onBack: () => void }) {
  const admin = useAdminPanel();

  return (
    <section className="admin-page" aria-busy={!admin.data && !admin.error}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMINISTRATION</span>
          <h1>Accounts &amp; usage</h1>
          <p>
            Registered users, workspace activity, team email counts, and
            assigned subscriptions.
          </p>
        </div>
        <div className="heading-actions">
          <button
            type="button"
            className="secondary-button"
            onClick={() => void admin.load()}
          >
            <RefreshCw size={16} /> Refresh
          </button>
          <button type="button" className="secondary-button" onClick={onBack}>
            <ArrowLeft size={16} /> Back to workspace
          </button>
        </div>
      </div>

      {admin.error && (
        <div className="error-banner" role="alert">
          {admin.error}
        </div>
      )}
      {admin.notice && (
        <p className="admin-notice" role="status">
          {admin.notice}
        </p>
      )}
      {!admin.data && !admin.error && (
        <div className="admin-loading">Loading admin overview…</div>
      )}

      {admin.data && (
        <>
          <Totals totals={admin.data.totals} />

          <AdminTestimonialsSection
            testimonials={admin.sortedTestimonials}
            pendingCount={admin.pendingCount}
            reviewsError={admin.reviewsError}
            busyId={admin.busy}
            onReview={(id, status) => void admin.reviewTestimonial(id, status)}
          />

          <AdminWorkspacesSection
            plans={admin.data.plans}
            totalWorkspaces={admin.data.totals.workspaces}
            workspaces={admin.workspaces}
            filteredCount={admin.filteredCount}
            workspacePage={admin.workspacePage}
            workspacePageSize={admin.workspacePageSize}
            workspacePageCount={admin.workspacePageCount}
            query={admin.query}
            subscriptionFilter={admin.subscriptionFilter}
            sortBy={admin.sortBy}
            sortDirection={admin.sortDirection}
            busyId={admin.busy}
            onQueryChange={admin.setQuery}
            onSubscriptionFilterChange={admin.setSubscriptionFilter}
            onSortChange={admin.updateSort}
            onPageChange={admin.setWorkspacePage}
            onChangePlan={(workspaceId, subscription) =>
              void admin.changePlan(workspaceId, subscription)
            }
            onRenewPlan={(workspace) => void admin.renewPlan(workspace)}
            onCancelPlan={(workspace) => void admin.cancelPlan(workspace)}
          />
        </>
      )}
    </section>
  );
}
