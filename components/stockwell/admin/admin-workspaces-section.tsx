"use client";

import { Search, Users } from "lucide-react";
import type { AdminPlan, AdminWorkspaceDto } from "@/lib/dto/admin.dto";
import {
  formatAdminDate,
  formatPlanLabel,
  getWorkspaceAccessBadge,
  type AdminTone,
  type AdminWorkspaceSort,
} from "./admin-format";

function AccessBadge({ tone, children }: { tone: AdminTone; children: React.ReactNode }) {
  const className = tone === "neutral" ? "badge" : `badge ${tone}`;
  return <span className={className}>{children}</span>;
}

export function AdminWorkspacesSection({
  plans,
  totalWorkspaces,
  workspaces,
  filteredCount,
  workspacePage,
  workspacePageSize,
  workspacePageCount,
  query,
  subscriptionFilter,
  sortBy,
  sortDirection,
  busyId,
  onQueryChange,
  onSubscriptionFilterChange,
  onSortChange,
  onPageChange,
  onChangePlan,
  onRenewPlan,
  onCancelPlan,
}: {
  plans: readonly AdminPlan[];
  totalWorkspaces: number;
  workspaces: AdminWorkspaceDto[];
  filteredCount: number;
  workspacePage: number;
  workspacePageSize: number;
  workspacePageCount: number;
  query: string;
  subscriptionFilter: string;
  sortBy: AdminWorkspaceSort;
  sortDirection: "asc" | "desc";
  busyId: string;
  onQueryChange: (value: string) => void;
  onSubscriptionFilterChange: (value: string) => void;
  onSortChange: (value: string) => void;
  onPageChange: (nextPage: number) => void;
  onChangePlan: (workspaceId: string, subscription: string) => void;
  onRenewPlan: (workspace: AdminWorkspaceDto) => void;
  onCancelPlan: (workspace: AdminWorkspaceDto) => void;
}) {
  return (
    <section className="admin-block" aria-labelledby="admin-workspaces-title">
      <header className="admin-block-head">
        <div>
          <span className="eyebrow">WORKSPACES</span>
          <h2 id="admin-workspaces-title">Plans &amp; access</h2>
          <p>
            {filteredCount === 0
              ? "No matching workspaces."
              : `Showing ${(workspacePage - 1) * workspacePageSize + 1}–${Math.min(
                  workspacePage * workspacePageSize,
                  filteredCount,
                )} of ${filteredCount} workspaces.`}
          </p>
        </div>
        <div className="admin-workspace-controls">
          <label className="admin-search">
            <Search size={16} aria-hidden="true" />
            <span className="sr-only">Search workspaces</span>
            <input
              type="search"
              placeholder="Search name, email or ID"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
            />
          </label>
          <label className="admin-control-field">
            <span>Subscription</span>
            <select
              value={subscriptionFilter}
              onChange={(event) => onSubscriptionFilterChange(event.target.value)}
            >
              <option value="All">All plans</option>
              {plans.map((plan) => (
                <option key={plan} value={plan}>
                  {plan}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-control-field admin-sort-field">
            <span>Sort by</span>
            <select
              value={`${sortBy}:${sortDirection}`}
              onChange={(event) => onSortChange(event.target.value)}
            >
              <option value="alphabetical:asc">Alphabetical · A–Z</option>
              <option value="alphabetical:desc">Alphabetical · Z–A</option>
              <option value="accountCreated:asc">Account created · Oldest first</option>
              <option value="accountCreated:desc">Account created · Newest first</option>
              <option value="planActivated:asc">Plan activation · Oldest first</option>
              <option value="planActivated:desc">Plan activation · Newest first</option>
              <option value="planExpires:asc">Plan expiration · Soonest first</option>
              <option value="planExpires:desc">Plan expiration · Latest first</option>
              <option value="subscription:asc">Subscription · A–Z</option>
              <option value="subscription:desc">Subscription · Z–A</option>
            </select>
          </label>
        </div>
      </header>

      <div className="admin-table-wrap">
        <table className="admin-table admin-table-workspaces">
          <thead>
            <tr>
              <th scope="col">Owner / workspace</th>
              <th scope="col">Region &amp; price</th>
              <th scope="col">Usage</th>
              <th scope="col">Plan &amp; access</th>
              <th scope="col">Dates</th>
            </tr>
          </thead>
          <tbody>
            {workspaces.map((item) => {
              const access = getWorkspaceAccessBadge(item);
              const isBusy = busyId === item.id;

              return (
                <tr key={item.id}>
                  <td>
                    <strong>{item.owner.name || item.owner.email}</strong>
                    <small>{item.owner.email}</small>
                    <span className="admin-workspace-name">{item.name}</span>
                    <small className="admin-id" title={item.id}>
                      ID {item.id}
                    </small>
                    <span className="admin-member-count">
                      <Users size={13} aria-hidden="true" />
                      {item.memberCount}{" "}
                      {item.memberCount === 1 ? "member" : "members"}
                    </span>
                  </td>

                  <td>
                    <strong>
                      {item.countryCode || "Unknown · USD default"}
                    </strong>
                    {item.subscription === "Enterprise" ? (
                      <small>Custom pricing</small>
                    ) : item.subscription === "Free" ? (
                      <small>No paid plan selected</small>
                    ) : (
                      <>
                        <small>
                          {item.price.currency}{" "}
                          {item.price.monthly.toLocaleString()} / month
                        </small>
                        <small>
                          {item.price.currency}{" "}
                          {item.price.yearly.toLocaleString()} / year
                        </small>
                      </>
                    )}
                  </td>

                  <td>
                    <dl className="admin-usage">
                      <div>
                        <dt>Products</dt>
                        <dd>{item.usage.products}</dd>
                      </div>
                      <div>
                        <dt>Sales</dt>
                        <dd>{item.usage.sales}</dd>
                      </div>
                      <div>
                        <dt>Purchases</dt>
                        <dd>{item.usage.purchases}</dd>
                      </div>
                      <div>
                        <dt>Customers</dt>
                        <dd>{item.usage.customers}</dd>
                      </div>
                      <div>
                        <dt>Suppliers</dt>
                        <dd>{item.usage.suppliers}</dd>
                      </div>
                      <div>
                        <dt>Activity</dt>
                        <dd>{item.usage.activity}</dd>
                      </div>
                    </dl>
                  </td>

                  <td>
                    <select
                      aria-label={`Subscription for ${item.name}`}
                      value={item.subscription}
                      disabled={isBusy}
                      onChange={(event) => onChangePlan(item.id, event.target.value)}
                    >
                      {plans.map((plan) => (
                        <option key={plan} value={plan}>
                          {formatPlanLabel(plan, item.countryCode)}
                        </option>
                      ))}
                    </select>
                    <div className="admin-access">
                      <AccessBadge tone={access.tone}>{access.label}</AccessBadge>
                      {item.subscription !== "Free" && !item.planActive && (
                        <button
                          type="button"
                          className="admin-danger-link"
                          disabled={isBusy}
                          onClick={() => onRenewPlan(item)}
                        >
                          Renew plan
                        </button>
                      )}
                      {item.planActive && (
                        <button
                          type="button"
                          className="admin-danger-link"
                          disabled={isBusy}
                          onClick={() => onCancelPlan(item)}
                        >
                          Cancel plan
                        </button>
                      )}
                    </div>
                  </td>

                  <td>
                    <dl className="admin-dates">
                      <div>
                        <dt>Account created</dt>
                        <dd>{formatAdminDate(item.accountCreatedAt)}</dd>
                      </div>
                      <div>
                        <dt>Last activity</dt>
                        <dd>{formatAdminDate(item.lastActivityAt)}</dd>
                      </div>
                      <div>
                        <dt>Plan activated</dt>
                        <dd>
                          {formatAdminDate(
                            item.planActivatedAt ||
                              (item.planActive ? item.trialStartedAt : null),
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>Plan expires</dt>
                        <dd>{formatAdminDate(item.planExpiresAt)}</dd>
                      </div>
                      {item.trialStartedAt && (
                        <div>
                          <dt>Trial</dt>
                          <dd>
                            {formatAdminDate(item.trialStartedAt)} →{" "}
                            {formatAdminDate(item.trialEndsAt)}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {workspaces.length === 0 && (
          <p className="admin-empty">
            {totalWorkspaces === 0
              ? "No workspaces yet."
              : "No workspaces match your search."}
          </p>
        )}
        {filteredCount > workspacePageSize && (
          <nav className="admin-pagination" aria-label="Workspace pages">
            <button
              type="button"
              className="secondary-button"
              disabled={workspacePage === 1}
              onClick={() => onPageChange(workspacePage - 1)}
            >
              Previous
            </button>
            <span>
              Page {workspacePage} of {workspacePageCount}
            </span>
            <button
              type="button"
              className="secondary-button"
              disabled={workspacePage === workspacePageCount}
              onClick={() => onPageChange(workspacePage + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </div>
    </section>
  );
}
