"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  cancelSubscriptionAction,
  renewSubscriptionAction,
  reviewTestimonialAction,
  updateSubscriptionAction,
} from "@/app/actions/admin";
import {
  formatAdminDate,
  type AdminWorkspaceSort,
} from "@/components/stockwell/admin/admin-format";
import { API_ROUTES } from "@/lib/config/routes";
import type {
  AdminOverviewDto,
  AdminTestimonialDto,
  AdminWorkspaceDto,
} from "@/lib/dto/admin.dto";

const WORKSPACE_PAGE_SIZE = 10;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function fetchJson<T>(url: string, fallback: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const value = (await response.json()) as { error?: string } & T;
  if (!response.ok) throw new Error(value.error || fallback);
  return value;
}

export function useAdminPanel() {
  const [data, setData] = useState<AdminOverviewDto | null>(null);
  const [testimonials, setTestimonials] = useState<AdminTestimonialDto[]>([]);
  const [error, setError] = useState("");
  const [reviewsError, setReviewsError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [query, setQuery] = useState("");
  const [subscriptionFilter, setSubscriptionFilter] = useState("All");
  const [sortBy, setSortBy] = useState<AdminWorkspaceSort>("alphabetical");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [workspacePage, setWorkspacePage] = useState(1);

  function updateSort(value: string) {
    const [field, direction] = value.split(":");
    const allowedSorts: AdminWorkspaceSort[] = [
      "alphabetical",
      "accountCreated",
      "planActivated",
      "planExpires",
      "subscription",
    ];
    const nextSort = allowedSorts.find((item) => item === field) || "alphabetical";
    setSortBy(nextSort);
    setSortDirection(direction === "desc" ? "desc" : "asc");
  }

  const load = useCallback(async () => {
    setError("");
    setReviewsError("");

    const params = new URLSearchParams({
      admin: "overview",
      q: query,
      subscription: subscriptionFilter,
      sort: sortBy,
      direction: sortDirection,
      page: String(workspacePage),
      pageSize: String(WORKSPACE_PAGE_SIZE),
    });

    const [overview, reviews] = await Promise.allSettled([
      fetchJson<AdminOverviewDto>(
        `${API_ROUTES.workspace}?${params}`,
        "Could not load admin overview.",
      ),
      fetchJson<{ testimonials?: AdminTestimonialDto[] }>(
        `${API_ROUTES.workspace}?admin=testimonials`,
        "Could not load testimonials.",
      ),
    ]);

    if (overview.status === "fulfilled") setData(overview.value);
    else setError(errorMessage(overview.reason, "Could not load admin overview."));

    if (reviews.status === "fulfilled") {
      setTestimonials(reviews.value.testimonials ?? []);
    } else {
      setReviewsError(errorMessage(reviews.reason, "Could not load testimonials."));
    }
  }, [query, subscriptionFilter, sortBy, sortDirection, workspacePage]);

  async function run(id: string, fallback: string, task: () => Promise<string>) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      setNotice(await task());
      await load();
    } catch (e) {
      setError(errorMessage(e, fallback));
    } finally {
      setBusy("");
    }
  }

  function reviewTestimonial(id: string, status: "approved" | "denied") {
    return run(id, "Could not review testimonial.", async () => {
      const result = await reviewTestimonialAction({ id, status });
      if (!result.ok) throw new Error(result.error);
      return status === "approved"
        ? "Testimonial approved and published."
        : "Testimonial denied.";
    });
  }

  function changePlan(workspaceId: string, subscription: string) {
    const current = data?.workspaces.find((item) => item.id === workspaceId);
    if (
      subscription !== "Free" &&
      subscription !== current?.subscription &&
      current?.planActive
    ) {
      window.alert("Cancel the active plan before changing it.");
      void load();
      return;
    }
    const prompted =
      subscription === "Free"
        ? undefined
        : window
            .prompt("Plan term: enter monthly or yearly.", "monthly")
            ?.trim()
            .toLowerCase();
    const term =
      prompted === "monthly" || prompted === "yearly" ? prompted : undefined;
    if (subscription !== "Free" && !term) {
      void load();
      return;
    }
    return run(workspaceId, "Subscription could not be updated.", async () => {
      const result = await updateSubscriptionAction({
        workspaceId,
        subscription,
        term: term ?? null,
      });
      if (!result.ok) throw new Error(result.error);
      const updated = result.data;
      return `${updated.subscription} ${term || "plan"} access ${updated.planActive ? "activated" : "deactivated"}${updated.planExpiresAt ? ` through ${formatAdminDate(updated.planExpiresAt)}` : ""}.`;
    });
  }

  function cancelPlan(workspace: AdminWorkspaceDto) {
    const confirmed = window.confirm(
      `Cancel the ${workspace.subscription} plan for "${workspace.name}"? Access is revoked immediately.`,
    );
    if (!confirmed) return;

    return run(workspace.id, "Plan could not be cancelled.", async () => {
      const result = await cancelSubscriptionAction({ workspaceId: workspace.id });
      if (!result.ok) throw new Error(result.error);
      return "Plan cancelled and access revoked immediately.";
    });
  }

  function renewPlan(workspace: AdminWorkspaceDto) {
    if (workspace.planActive) return;
    const prompted = window
      .prompt("Renewal term: enter monthly or yearly.", "monthly")
      ?.trim()
      .toLowerCase();
    if (prompted !== "monthly" && prompted !== "yearly") return;
    const term = prompted;
    return run(workspace.id, "Plan could not be renewed.", async () => {
      const result = await renewSubscriptionAction({
        workspaceId: workspace.id,
        term,
      });
      if (!result.ok) throw new Error(result.error);
      return `${result.data.subscription} renewed for ${term} through ${formatAdminDate(result.data.planExpiresAt)}.`;
    });
  }

  const pendingCount = testimonials.filter((t) => t.status === "pending").length;

  const sortedTestimonials = useMemo(
    () =>
      [...testimonials].sort((a, b) => {
        const aPending = a.status === "pending" ? 0 : 1;
        const bPending = b.status === "pending" ? 0 : 1;
        return aPending - bPending || b.createdAt.localeCompare(a.createdAt);
      }),
    [testimonials],
  );

  const filteredCount = data?.filteredCount || 0;
  const workspacePageCount = Math.max(
    1,
    Math.ceil(filteredCount / WORKSPACE_PAGE_SIZE),
  );
  const workspaces = data?.workspaces || [];

  useEffect(() => {
    setWorkspacePage(1);
  }, [query, subscriptionFilter, sortBy, sortDirection]);

  useEffect(() => {
    setWorkspacePage((page) => Math.min(page, workspacePageCount));
  }, [workspacePageCount]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [load]);

  return {
    data,
    error,
    reviewsError,
    notice,
    busy,
    query,
    setQuery,
    subscriptionFilter,
    setSubscriptionFilter,
    sortBy,
    sortDirection,
    updateSort,
    workspacePage,
    setWorkspacePage,
    workspacePageSize: WORKSPACE_PAGE_SIZE,
    workspacePageCount,
    filteredCount,
    workspaces,
    pendingCount,
    sortedTestimonials,
    load,
    reviewTestimonial,
    changePlan,
    cancelPlan,
    renewPlan,
  };
}
