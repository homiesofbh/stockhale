import { isEmailDeliveryConfigured } from "@/lib/config/env";
import { runReadOnlyTransaction } from "@/lib/dal/db-helpers";
import {
  findMemberModules,
  findReadEvent,
  findRecentAuditEvents,
  findWorkspaceByUserId,
  findWorkspaceIdentityByUserId,
  findWorkspaceMembers,
  findWorkspaceRevisionByUserId,
  insertAuditEvent,
  loadWorkspaceStore,
  type WorkspaceRow,
} from "@/lib/dal/workspace.repository";
import type {
  SessionUserDto,
  WorkspaceDetailsDto,
  WorkspaceRevisionDto,
  WorkspaceSnapshotDto,
} from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";
import { emptyStore } from "@/lib/stockwell/model";
import { matchesQuery } from "@/lib/stockwell/record-selectors";
import {
  createReportData,
  paginateReportData,
  reportPrintSummary,
  sortReportData,
} from "@/lib/stockwell/reports";
import type { Member } from "@/lib/stockwell/workspace";
import { computeTrialAccess, requireWorkspaceAccess } from "./workspace-access";

export async function requireWorkspaceRow(
  userId: string,
  lock = false,
): Promise<WorkspaceRow> {
  const workspace = await findWorkspaceByUserId(userId, lock);
  if (!workspace) throw new AppError("Workspace unavailable.", 400);
  return workspace;
}

export async function getMemberRecord(
  workspace: { id: string; owner: string },
  user: SessionUserDto,
): Promise<Member> {
  const allowedModules = await findMemberModules(workspace.id, user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: workspace.owner === user.id ? "owner" : "member",
    modules: allowedModules,
  };
}

export async function readSnapshot(
  user: SessionUserDto,
  existingWorkspace?: WorkspaceRow,
  details = true,
  includeStore = true,
): Promise<WorkspaceSnapshotDto> {
  const w = existingWorkspace || (await requireWorkspaceRow(user.id));
  const m = await getMemberRecord(w, user);
  const snapshotStore = includeStore ? await loadWorkspaceStore(w) : emptyStore();
  if (m.role !== "owner") {
    snapshotStore.employees = [];
    snapshotStore.holidays = [];
  }
  const [members, audit, readEvent] = await Promise.all([
    details && m.role === "owner"
      ? findWorkspaceMembers(w.id, w.owner)
      : Promise.resolve<Member[]>([]),
    details && m.role === "owner"
      ? findRecentAuditEvents(w.id, 300)
      : Promise.resolve([]),
    findReadEvent(w.id, user.id),
  ]);
  return {
    id: w.id,
    name: w.name,
    businessType: w.business_type || null,
    image: w.image,
    timeZone: w.time_zone || "UTC",
    revision: Number(w.revision),
    store: snapshotStore,
    member: m,
    members,
    audit,
    readEvent,
    emailConfigured: isEmailDeliveryConfigured(),
    ...computeTrialAccess(w),
  };
}

export async function recordAudit(
  user: SessionUserDto,
  module: string,
  action: string,
  records: string,
): Promise<void> {
  const w = await requireWorkspaceRow(user.id);
  await insertAuditEvent({
    workspaceId: w.id,
    actorName: user.name,
    actorEmail: user.email,
    module,
    action,
    records,
  });
}

export async function snapshot(
  user: SessionUserDto,
  options: { details?: boolean; includeStore?: boolean } = {},
): Promise<WorkspaceSnapshotDto> {
  return runReadOnlyTransaction(async () => {
    const w = await requireWorkspaceRow(user.id);
    const access = computeTrialAccess(w);
    if (!access.locked) {
      return readSnapshot(
        user,
        w,
        options.details !== false,
        options.includeStore !== false,
      );
    }
    return {
      ...access,
      id: w.id,
      name: w.name,
      businessType: w.business_type || null,
      image: "",
      revision: Number(w.revision) || 0,
      store: emptyStore(),
      member: await getMemberRecord(w, user),
      members: [],
      audit: [],
      readEvent: "",
      emailConfigured: false,
    };
  });
}

export async function workspaceRevision(
  user: SessionUserDto,
): Promise<WorkspaceRevisionDto> {
  const w = await findWorkspaceRevisionByUserId(user.id);
  if (!w) throw new AppError("Workspace unavailable.", 400);
  return {
    id: w.id,
    revision: Number(w.revision),
    locked: computeTrialAccess(w).locked,
  };
}

export async function workspaceDetails(
  user: SessionUserDto,
): Promise<WorkspaceDetailsDto> {
  return runReadOnlyTransaction(async () => {
    const w = await findWorkspaceIdentityByUserId(user.id);
    if (!w) throw new AppError("Workspace unavailable.", 400);
    const m = await getMemberRecord(w, user);
    if (m.role !== "owner") return { members: [], audit: [] };
    const [members, audit] = await Promise.all([
      findWorkspaceMembers(w.id, w.owner),
      findRecentAuditEvents(w.id, 300),
    ]);
    return { members, audit };
  });
}

export async function workspaceReport(
  user: SessionUserDto,
  options: {
    query?: string;
    from?: string;
    to?: string;
    status?: string;
    paymentMethod?: string;
    report: string;
    reportContact?: string;
    reportProduct?: string;
    reportCategory?: string;
    manufacturer?: boolean;
    sortBy?: string;
    sortDirection?: "asc" | "desc";
    page?: number;
    pageSize?: number;
    all?: boolean;
  },
) {
  return runReadOnlyTransaction(async () => {
    const w = await requireWorkspaceRow(user.id);
    requireWorkspaceAccess(w);
    const memberRecord = await getMemberRecord(w, user);
    if (
      memberRecord.role !== "owner" &&
      !memberRecord.modules.includes("Reports")
    ) {
      throw new AppError("You do not have permission to view Reports.", 403);
    }
    const store = await loadWorkspaceStore(w);
    const reportData = createReportData(store, {
      query: options.query || "",
      from: options.from || "",
      to: options.to || "",
      status: options.status || "All",
      paymentMethod: options.paymentMethod || "All",
      report: options.report,
      reportContact: options.reportContact || "",
      reportProduct: options.reportProduct || "",
      reportCategory: options.reportCategory || "All categories",
      manufacturer: Boolean(options.manufacturer) && w.business_type === "manufacturer",
    });
    const reportSummary = reportPrintSummary(options.report, reportData);
    const expenseCategoryTotals =
      options.report === "Expense report"
        ? store.expenses
            .filter(
              (expense) =>
                (!options.from || expense.date >= options.from) &&
                (!options.to || expense.date <= options.to) &&
                ((options.reportCategory || "All categories") === "All categories" ||
                  expense.category === options.reportCategory) &&
                matchesQuery(
                  options.query || "",
                  expense.category,
                  expense.head,
                  expense.notes,
                ),
            )
            .reduce<Record<string, number>>((totals, expense) => {
              const category = expense.category || "Uncategorized";
              totals[category] = (totals[category] || 0) + expense.amount;
              return totals;
            }, {})
        : undefined;
    const reportExtras = {
      summary: reportSummary,
      ...(expenseCategoryTotals ? { expenseCategoryTotals } : {}),
    };
    const data = sortReportData(
      reportData,
      options.sortBy || "",
      options.sortDirection === "desc" ? "desc" : "asc",
    );
    const count = data.rows.length;
    const pageSize = Math.max(1, Math.min(100, Math.floor(options.pageSize || 25)));
    const page = Math.max(1, Math.floor(options.page || 1));
    if (options.all) {
      return { ...data, ...reportExtras, count, page: 1, pageSize: count || 1 };
    }
    const offset = (page - 1) * pageSize;
    return {
      ...paginateReportData(data, offset, pageSize),
      ...reportExtras,
      count,
      page,
      pageSize,
    };
  });
}
