import {
  COLLECTION_SEARCH,
  COLLECTION_SORT_FIELDS,
  queryActivityLogCollection,
  queryBankVouchersCollection,
  queryChequeEventsCollection,
  queryChequeRegisterCollection,
  queryGenericCollection,
  queryJournalsCollection,
  queryPaymentHistoryCollection,
  queryProductionRunsCollection,
  queryProductsCollection,
  queryReturnsCollection,
  queryWalkInReviewCollection,
} from "@/lib/dal/collections.repository";
import { runReadOnlyTransaction } from "@/lib/dal/db-helpers";
import { loadWorkspaceStore } from "@/lib/dal/workspace.repository";
import type { CollectionPageDto, SessionUserDto } from "@/lib/dto/workspace.dto";
import { AppError } from "@/lib/errors";
import { accountPath, chartAccounts } from "@/lib/stockwell/accounts";
import { bankStatement } from "@/lib/stockwell/bank-vouchers";
import {
  balance,
  contactBalance,
  financialRows,
  profit,
  round,
  subtotal,
  total,
  type Trade,
} from "@/lib/stockwell/model";
import { filterTrades, matchesQuery } from "@/lib/stockwell/record-selectors";
import { WORKSPACE_COLLECTIONS } from "@/lib/validation/workspace.schema";
import { requireWorkspaceAccess } from "./workspace-access";
import { getMemberRecord, requireWorkspaceRow } from "./workspace.service";

const COLLECTIONS_SET = new Set<string>(WORKSPACE_COLLECTIONS);

const MODULE_FOR_COLLECTION: Record<string, string> = {
  products: "Inventory",
  customers: "Customers",
  suppliers: "Suppliers",
  purchases: "Purchases",
  invoices: "Sales",
  movements: "Inventory",
  walkInReview: "Billing",
  dashboardSummary: "Billing",
  payments: "Payments",
  chequeEvents: "Payments",
  chequeRegister: "Payments",
  paymentHistory: "Payments",
  expenses: "Expenses",
  returns: "Returns & Damage",
  partners: "Payments",
  partnerLedger: "Payments",
  bankVouchers: "Accounts Heads",
  journals: "Accounts Heads",
  productionRuns: "Production",
  recipes: "Production",
  dailyCloses: "Closing",
  accounts: "Accounts Heads",
  financialAccounts: "Accounts Heads",
  accountDirectory: "Accounts Heads",
  activityLog: "Notifications",
  financialTransactions: "Accounts Heads",
};

export type WorkspaceCollectionOptions = {
  collection: string;
  module?: string;
  actor?: string;
  moduleFilter?: string;
  query?: string;
  secondaryQuery?: string;
  productId?: string;
  productIds?: string[];
  productRole?: string;
  contactId?: string;
  postedOnly?: boolean;
  noContactOnly?: boolean;
  unpaidOnly?: boolean;
  tradeId?: string;
  forwardableOnly?: boolean;
  week?: string;
  head?: string;
  accountId?: string;
  bankOnly?: boolean;
  from?: string;
  to?: string;
  secondaryFrom?: string;
  secondaryTo?: string;
  category?: string;
  status?: string;
  paymentMethod?: string;
  snapshotDate?: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};

function allowedModulesForCollection(options: WorkspaceCollectionOptions): string[] {
  if (options.collection === "dashboardSummary") {
    if (options.module === "Dashboard") return ["Billing", "Purchases"];
    return [options.module === "Purchases" ? "Purchases" : "Billing"];
  }
  if (options.collection === "invoices") {
    if (options.module === "Billing") return ["Billing"];
    if (options.module === "Inventory") return ["Inventory"];
    return ["Sales"];
  }
  if (
    (options.collection === "purchases" || options.collection === "productionRuns") &&
    options.module === "Inventory"
  ) {
    return ["Inventory"];
  }
  return [MODULE_FOR_COLLECTION[options.collection]];
}

function compareSortValues(
  left: unknown,
  right: unknown,
  direction: "asc" | "desc" | undefined,
): number {
  const compared =
    typeof left === "number" && typeof right === "number"
      ? left - right
      : String(left ?? "").localeCompare(String(right ?? ""), undefined, {
          numeric: true,
          sensitivity: "base",
        });
  return direction === "desc" ? -compared : compared;
}

function tradeFieldValue(
  trade: Trade,
  key: string,
  store: Awaited<ReturnType<typeof loadWorkspaceStore>>,
  collection: string,
  productId?: string,
): string | number {
  if (key === "createdByName") return trade.createdByName || "";
  if (key === "contactName") {
    const contacts = collection === "purchases" ? store.suppliers : store.customers;
    return contacts.find((c) => c.id === trade.contactId)?.name || trade.walkInName || "";
  }
  if (key.startsWith("line")) {
    const line = trade.lines.find((item) => !productId || item.productId === productId);
    if (!line) return "";
    if (key === "lineQty") return line.qty;
    if (key === "linePrice") return line.price;
    if (key === "lineProduct") {
      return store.products.find((p) => p.id === line.productId)?.name || "";
    }
    if (key === "lineAttributes") {
      const product = store.products.find((item) => item.id === line.productId);
      return [product?.color || "", product?.gsm || ""].join(" ");
    }
    if (key === "lineUnit") {
      return (
        line.unit ||
        store.products.find((product) => product.id === line.productId)?.unit ||
        ""
      );
    }
    const discount = subtotal(trade)
      ? round((trade.discount * line.qty * line.price) / subtotal(trade))
      : 0;
    return key === "lineDiscount" ? discount : line.qty * line.price - discount;
  }
  switch (key) {
    case "date":
      return trade.date;
    case "number":
      return trade.number;
    case "paid":
      return trade.paid;
    case "status":
      return trade.status || "";
    default:
      return "";
  }
}

export async function workspaceCollection(
  user: SessionUserDto,
  options: WorkspaceCollectionOptions,
): Promise<CollectionPageDto> {
  if (!COLLECTIONS_SET.has(options.collection)) {
    throw new AppError("Invalid collection.", 400);
  }
  return runReadOnlyTransaction(async () => {
    const w = await requireWorkspaceRow(user.id);
    requireWorkspaceAccess(w);
    const memberRecord = await getMemberRecord(w, user);
    const allowedModules = allowedModulesForCollection(options);
    if (
      memberRecord.role !== "owner" &&
      !allowedModules.some((name) => memberRecord.modules.includes(name))
    ) {
      throw new AppError("You do not have permission to view this collection.", 403);
    }

    const conditions = ["workspace=$1", "collection=$2"];
    const args: unknown[] = [w.id, options.collection];
    const fields = COLLECTION_SEARCH[options.collection] || [];
    const term = (options.query || "").trim().slice(0, 160);
    if (term && fields.length) {
      args.push(term);
      conditions.push(
        `(${fields.map((field) => `COALESCE(record->>'${field}', '') ILIKE '%' || $${args.length} || '%'`).join(" OR ")})`,
      );
    }
    for (const [field, value, op] of [
      ["date", options.from, ">="],
      ["date", options.to, "<="],
    ] as const) {
      if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        args.push(value);
        conditions.push(`record->>'${field}' ${op} $${args.length}`);
      }
    }
    if (
      options.category &&
      options.category !== "All" &&
      ["products", "expenses", "partners"].includes(options.collection)
    ) {
      args.push(options.category);
      conditions.push(`record->>'category'=$${args.length}`);
    }
    if (
      options.status &&
      options.status !== "All" &&
      ["invoices", "purchases", "payments", "bankVouchers", "dailyCloses"].includes(
        options.collection,
      )
    ) {
      const statusField =
        options.collection === "payments" ? "chequeStatus" : "status";
      args.push(
        options.collection === "dailyCloses"
          ? options.status.toLowerCase()
          : options.status,
      );
      conditions.push(`record->>'${statusField}'=$${args.length}`);
    }
    if (options.productId && options.collection === "movements") {
      args.push(options.productId);
      conditions.push(`record->>'productId'=$${args.length}`);
    }
    if (
      options.contactId &&
      ["invoices", "purchases", "payments"].includes(options.collection)
    ) {
      args.push(options.contactId);
      conditions.push(`record->>'contactId'=$${args.length}`);
    }
    if (options.productIds?.length && options.collection === "products") {
      args.push(options.productIds);
      conditions.push(`record->>'id'=ANY($${args.length}::text[])`);
    }
    if (
      options.postedOnly &&
      ["invoices", "purchases"].includes(options.collection)
    ) {
      conditions.push("record->>'status' NOT IN ('draft','void')");
    }
    if (
      options.noContactOnly &&
      ["invoices", "purchases"].includes(options.collection)
    ) {
      conditions.push("COALESCE(record->>'contactId','')=''");
    }
    if (
      options.paymentMethod &&
      options.paymentMethod !== "All" &&
      ["invoices", "purchases", "payments", "expenses"].includes(options.collection)
    ) {
      args.push(options.paymentMethod);
      conditions.push(`record->>'method'=$${args.length}`);
    }
    if (
      options.collection === "payments" &&
      options.module === "Payments" &&
      options.status === "pending"
    ) {
      conditions.push("COALESCE(record->>'chequeStatus','pending')='pending'");
    }

    const pageSize = Math.max(1, Math.min(100, Math.floor(options.pageSize || 25)));
    const page = Math.max(1, Math.floor(options.page || 1));
    const offset = (page - 1) * pageSize;
    const where = conditions.join(" AND ");

    if (
      options.collection === "financialAccounts" &&
      /^\d{4}-\d{2}-\d{2}$/.test(options.snapshotDate || "")
    ) {
      const store = await loadWorkspaceStore(w);
      const search = (options.query || "").trim();
      const chart = chartAccounts(store);
      const accounts = (store.financialAccounts || [])
        .filter(
          (account) =>
            !search ||
            matchesQuery(search, account.name, account.type, account.accountNumber),
        )
        .map((account) => {
          const statement = bankStatement(store, account, "", options.snapshotDate);
          const ledger = chart.find((item) => item.id === account.ledgerAccountId);
          return {
            ...account,
            displayOpeningDate: ledger?.openingDate || "",
            snapshotOpening: statement.opening,
            snapshotReceipts: statement.receipts,
            snapshotPayments: statement.payments,
            snapshotClosing: statement.closing,
            snapshotStatus:
              account.active === false
                ? "Inactive"
                : account.ledgerAccountId
                  ? "Linked"
                  : "No ledger link",
          };
        });
      const allowedSortKeys = [
        "name",
        "type",
        "displayOpeningDate",
        "snapshotOpening",
        "snapshotReceipts",
        "snapshotPayments",
        "snapshotClosing",
        "snapshotStatus",
      ] as const;
      type SnapshotSortKey = (typeof allowedSortKeys)[number];
      const sortKey = allowedSortKeys.find((k) => k === options.sortBy) as
        | SnapshotSortKey
        | undefined;
      const sorted = accounts.slice().sort((a, b) => {
        if (sortKey) {
          const compared = compareSortValues(
            a[sortKey],
            b[sortKey],
            options.sortDirection,
          );
          if (compared) return compared;
        }
        return a.name.localeCompare(b.name, undefined, {
          numeric: true,
          sensitivity: "base",
        });
      });
      return {
        records: sorted.slice(offset, offset + pageSize),
        count: sorted.length,
        page,
        pageSize,
      };
    }

    if (options.collection === "products") {
      return queryProductsCollection({
        where,
        args,
        status: options.status,
        sortBy: options.sortBy,
        sortDirection: options.sortDirection,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "dashboardSummary") {
      const store = await loadWorkspaceStore(w);
      const invoices = store.invoices.filter(
        (trade) =>
          trade.status !== "draft" &&
          trade.status !== "void" &&
          (!options.from || trade.date >= options.from) &&
          (!options.to || trade.date <= options.to),
      );
      const purchases = store.purchases.filter(
        (trade) =>
          trade.status !== "draft" &&
          trade.status !== "void" &&
          (!options.from || trade.date >= options.from) &&
          (!options.to || trade.date <= options.to),
      );
      if (options.module === "Dashboard") {
        const visible = {
          Billing:
            memberRecord.role === "owner" ||
            memberRecord.modules.includes("Billing"),
          Purchases:
            memberRecord.role === "owner" ||
            memberRecord.modules.includes("Purchases"),
        };
        const customerIds = new Set(store.customers.map((c) => c.id));
        const supplierIds = new Set(store.suppliers.map((c) => c.id));
        const receivables = visible.Billing
          ? store.customers.reduce(
              (sum, c) => sum + Math.max(contactBalance(store, "Customer", c.id), 0),
              0,
            ) +
            invoices
              .filter((t) => !t.contactId || !customerIds.has(t.contactId))
              .reduce((sum, t) => sum + Math.max(balance(store, t), 0), 0)
          : 0;
        const payables = visible.Purchases
          ? store.suppliers.reduce(
              (sum, c) => sum + Math.max(contactBalance(store, "Supplier", c.id), 0),
              0,
            ) +
            purchases
              .filter((t) => !t.contactId || !supplierIds.has(t.contactId))
              .reduce((sum, t) => sum + Math.max(balance(store, t), 0), 0)
          : 0;
        return {
          records: [],
          count: 0,
          page,
          pageSize,
          aggregates: {
            receivables,
            payables,
            profit: visible.Billing ? profit(store) : null,
          },
        };
      }
      const trades = options.module === "Purchases" ? purchases : invoices;
      if ((options.from || options.to) && options.module === "Billing") {
        return {
          records: trades.slice(offset, offset + pageSize),
          count: trades.length,
          page,
          pageSize,
          aggregates: {
            invoiceCount: invoices.length,
            profit: profit(store, options.from || "", options.to || ""),
          },
        };
      }
      const balanceAmount =
        options.module === "Purchases"
          ? store.suppliers.reduce(
              (sum, c) => sum + Math.max(contactBalance(store, "Supplier", c.id), 0),
              0,
            ) +
            purchases
              .filter(
                (t) =>
                  !t.contactId || !store.suppliers.some((c) => c.id === t.contactId),
              )
              .reduce((sum, t) => sum + Math.max(balance(store, t), 0), 0)
          : store.customers.reduce(
              (sum, c) => sum + Math.max(contactBalance(store, "Customer", c.id), 0),
              0,
            ) +
            invoices
              .filter(
                (t) =>
                  !t.contactId || !store.customers.some((c) => c.id === t.contactId),
              )
              .reduce((sum, t) => sum + Math.max(balance(store, t), 0), 0);
      const aggregates =
        options.from || options.to
          ? {
              invoiceCount: invoices.length,
              ...(options.module === "Billing"
                ? { profit: profit(store, options.from || "", options.to || "") }
                : {}),
            }
          : {
              balance: balanceAmount,
              ...(options.module === "Billing" ? { profit: profit(store) } : {}),
            };
      return {
        records: trades.slice(offset, offset + pageSize),
        count: trades.length,
        page,
        pageSize,
        aggregates,
      };
    }

    if (options.collection === "financialTransactions") {
      const store = await loadWorkspaceStore(w);
      const transactions = financialRows(store)
        .filter(
          (item) =>
            (!options.from || item.date >= options.from) &&
            (!options.to || item.date <= options.to) &&
            (!options.head || item.head === options.head) &&
            (!options.secondaryFrom || item.date >= options.secondaryFrom) &&
            (!options.secondaryTo || item.date <= options.secondaryTo) &&
            (!options.accountId || item.financialAccountId === options.accountId) &&
            (!options.bankOnly ||
              (Boolean(item.financialAccountId) && item.bank !== 0)) &&
            matchesQuery(
              options.query || "",
              item.head,
              item.reference,
              item.type,
              item.contactId,
              item.method,
              item.bank,
            ),
        )
        .sort((a, b) => {
          const key =
            options.sortBy &&
            COLLECTION_SORT_FIELDS.financialTransactions[options.sortBy]
              ? options.sortBy
              : "";
          if (key) {
            const left =
              key === "displayAmount"
                ? options.bankOnly
                  ? Math.abs(a.bank)
                  : a.amount
                : a[key as keyof typeof a];
            const right =
              key === "displayAmount"
                ? options.bankOnly
                  ? Math.abs(b.bank)
                  : b.amount
                : b[key as keyof typeof b];
            const compared = compareSortValues(left, right, options.sortDirection);
            if (compared) return compared;
          }
          return b.date.localeCompare(a.date);
        });
      const weekStart = (date: string) => {
        const day = new Date(`${date}T00:00:00Z`);
        day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
        return day.toISOString().slice(0, 10);
      };
      const weeks = [
        ...new Set(transactions.map((item) => weekStart(item.date))),
      ]
        .sort()
        .reverse();
      const activeWeek =
        options.week && weeks.includes(options.week) ? options.week : weeks[0] || "";
      const weekly = options.week === "all" ? transactions : transactions.filter(
        (item) => weekStart(item.date) === activeWeek,
      );
      const accounts = chartAccounts(store);
      const accountSummaries = accounts.map((account) => {
        const rows = transactions.filter((item) => item.head === account.name);
        return {
          id: account.id,
          transactionCount: rows.length,
          transactionTotal: round(rows.reduce((sum, item) => sum + item.amount, 0)),
        };
      });
      const unassigned = transactions.filter(
        (item) => !item.financialAccountId && item.bank !== 0,
      );
      return {
        records: weekly.slice(offset, offset + pageSize),
        count: weekly.length,
        page,
        pageSize,
        aggregates: {
          unassignedCount: unassigned.length,
          unassignedBank: round(unassigned.reduce((sum, item) => sum + item.bank, 0)),
        },
        meta: { weeks, activeWeek, accountSummaries },
      };
    }

    if (options.collection === "productionRuns") {
      return queryProductionRunsCollection({
        workspaceId: w.id,
        from: options.from,
        to: options.to,
        productId: options.productId,
        productRole: options.productRole,
        term,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "walkInReview") {
      if (memberRecord.role !== "owner") {
        throw new AppError(
          "Only the workspace owner can review historical walk-ins.",
          403,
        );
      }
      return queryWalkInReviewCollection({
        workspaceId: w.id,
        term,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "chequeEvents") {
      return queryChequeEventsCollection({
        workspaceId: w.id,
        contactId: options.contactId,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "activityLog") {
      if (memberRecord.role !== "owner") {
        throw new AppError("Only the workspace owner can view activity logs.", 403);
      }
      return queryActivityLogCollection({
        workspaceId: w.id,
        from: options.from,
        to: options.to,
        actor: options.actor,
        moduleFilter: options.moduleFilter,
        query: options.query,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "accountDirectory") {
      const store = await loadWorkspaceStore(w);
      const accounts = chartAccounts(store).sort((a, b) =>
        a.code.localeCompare(b.code, undefined, { numeric: true }),
      );
      const search = (options.query || "").trim().toLowerCase();
      const visible = new Set(
        accounts
          .filter(
            (account) =>
              !search ||
              [
                account.id,
                account.code,
                accountPath(accounts, account),
                account.type,
                account.description,
              ]
                .join(" ")
                .toLowerCase()
                .includes(search),
          )
          .map((account) => account.id),
      );
      for (const account of accounts.filter((item) => visible.has(item.id))) {
        let parentId = account.parentId;
        const seen = new Set([account.id]);
        while (parentId && !seen.has(parentId)) {
          seen.add(parentId);
          visible.add(parentId);
          parentId = accounts.find((item) => item.id === parentId)?.parentId || "";
        }
      }
      const roots = accounts
        .filter(
          (account) =>
            !account.parentId ||
            !accounts.some((parent) => parent.id === account.parentId),
        )
        .filter((account) => visible.has(account.id));
      return {
        records: roots.slice(offset, offset + pageSize),
        count: roots.length,
        page,
        pageSize,
        meta: {
          visibleIds: [...visible],
          visibleCount: visible.size,
          accountCount: accounts.length,
        },
      };
    }

    if (options.collection === "accounts") {
      const store = await loadWorkspaceStore(w);
      const accounts = chartAccounts(store);
      const transactions = financialRows(store).filter(
        (item) =>
          (!options.from || item.date >= options.from) &&
          (!options.to || item.date <= options.to),
      );
      const byHead = new Map<
        string,
        { transactionTotal: number; transactionCount: number }
      >();
      for (const item of transactions) {
        const entry = byHead.get(item.head) || {
          transactionTotal: 0,
          transactionCount: 0,
        };
        entry.transactionTotal = round(entry.transactionTotal + item.amount);
        entry.transactionCount++;
        byHead.set(item.head, entry);
      }
      const search = (options.query || "").trim().toLowerCase();
      const filtered = accounts
        .filter(
          (account) =>
            !search ||
            [account.id, account.code, account.name, account.type, account.description]
              .join(" ")
              .toLowerCase()
              .includes(search),
        )
        .map((account) => ({
          ...account,
          ...(byHead.get(account.name) || {
            transactionTotal: 0,
            transactionCount: 0,
          }),
        }))
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
      return {
        records: filtered.slice(offset, offset + pageSize),
        count: filtered.length,
        page,
        pageSize,
      };
    }

    if (options.collection === "returns") {
      return queryReturnsCollection({
        workspaceId: w.id,
        from: options.from,
        to: options.to,
        tradeId: options.tradeId,
        query: options.query,
        secondaryQuery: options.secondaryQuery,
        sortBy: options.sortBy,
        sortDirection: options.sortDirection,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "chequeRegister") {
      return queryChequeRegisterCollection({
        workspaceId: w.id,
        forwardableOnly: options.forwardableOnly,
        status: options.status,
        term,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "bankVouchers") {
      return queryBankVouchersCollection({
        workspaceId: w.id,
        from: options.from,
        to: options.to,
        term,
        sortBy: options.sortBy,
        sortDirection: options.sortDirection,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "partnerLedger") {
      const store = await loadWorkspaceStore(w);
      const entries = (store.partners || [])
        .filter(
          (entry) =>
            !options.category ||
            options.category === "All" ||
            entry.partner === options.category,
        )
        .slice()
        .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
      const balances = new Map<string, number>();
      let contributions = 0;
      let withdrawals = 0;
      const withBalances = entries.map((entry) => {
        const delta = entry.kind === "Contribution" ? entry.amount : -entry.amount;
        const runningBalance = (balances.get(entry.partner) || 0) + delta;
        balances.set(entry.partner, runningBalance);
        if (entry.kind === "Contribution") contributions += entry.amount;
        else withdrawals += entry.amount;
        return {
          ...entry,
          runningBalance,
          contribution: entry.kind === "Contribution" ? entry.amount : 0,
          withdrawal: entry.kind === "Withdrawal" ? entry.amount : 0,
        };
      });
      const allowedSortKeys = [
        "date",
        "partner",
        "kind",
        "contribution",
        "withdrawal",
        "method",
        "notes",
        "runningBalance",
      ] as const;
      type PartnerSortKey = (typeof allowedSortKeys)[number];
      const sortKey = allowedSortKeys.find((k) => k === options.sortBy) as
        | PartnerSortKey
        | undefined;
      const sortedEntries = withBalances.slice().sort((a, b) => {
        if (sortKey) {
          const compared = compareSortValues(
            a[sortKey],
            b[sortKey],
            options.sortDirection,
          );
          if (compared) return compared;
        }
        return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
      });
      return {
        records: sortedEntries.slice(offset, offset + pageSize),
        count: sortedEntries.length,
        page,
        pageSize,
        aggregates: { contributions, withdrawals },
      };
    }

    if (options.collection === "journals") {
      return queryJournalsCollection({
        workspaceId: w.id,
        from: options.from,
        to: options.to,
        term,
        sortBy: options.sortBy,
        sortDirection: options.sortDirection,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "paymentHistory") {
      return queryPaymentHistoryCollection({
        workspaceId: w.id,
        from: options.from,
        to: options.to,
        term,
        sortBy: options.sortBy,
        sortDirection: options.sortDirection,
        page,
        pageSize,
        offset,
      });
    }

    if (options.collection === "invoices" || options.collection === "purchases") {
      const store = await loadWorkspaceStore(w);
      const trades =
        options.collection === "invoices" ? store.invoices : store.purchases;
      let filtered = filterTrades(
        store,
        trades,
        {
          query: options.query || "",
          from: options.from || "",
          to: options.to || "",
          status: options.status || "All",
          paymentMethod: options.paymentMethod || "All",
        },
        options.collection === "purchases",
      );
      if (options.tradeId) {
        filtered = filtered.filter((trade) => trade.id === options.tradeId);
      }
      if (options.contactId) {
        filtered = filtered.filter((trade) => trade.contactId === options.contactId);
      }
      if (options.postedOnly) {
        filtered = filtered.filter(
          (trade) => trade.status !== "draft" && trade.status !== "void",
        );
      }
      if (options.noContactOnly) {
        filtered = filtered.filter((trade) => !trade.contactId);
      }
      if (options.unpaidOnly) {
        filtered = filtered.filter((trade) => balance(store, trade) !== 0);
      }
      if (
        options.collection === "invoices" &&
        options.module === "Payments" &&
        options.paymentMethod === "Cheque"
      ) {
        filtered = filtered.filter((trade) => !trade.contactId);
      }
      if (options.module === "Sales" || options.module === "Inventory") {
        filtered = filtered.filter(
          (trade) => trade.status !== "draft" && trade.status !== "void",
        );
      }
      if (options.productId) {
        filtered = filtered.filter((trade) =>
          trade.lines.some((line) => line.productId === options.productId),
        );
      }
      const sortKey =
        options.sortBy && COLLECTION_SORT_FIELDS[options.collection]?.[options.sortBy]
          ? options.sortBy
          : "";
      const sorted = filtered.slice().sort((a, b) => {
        if (sortKey) {
          const left = tradeFieldValue(
            a,
            sortKey,
            store,
            options.collection,
            options.productId,
          );
          const right = tradeFieldValue(
            b,
            sortKey,
            store,
            options.collection,
            options.productId,
          );
          const compared = compareSortValues(left, right, options.sortDirection);
          if (compared) return compared;
        }
        return (
          b.date.localeCompare(a.date) ||
          b.number.localeCompare(a.number, undefined, { numeric: true })
        );
      });
      const records = sorted
        .slice(offset, offset + pageSize)
        .map((trade) =>
          options.productId
            ? {
                ...trade,
                lines: trade.lines.filter(
                  (line) => line.productId === options.productId,
                ),
              }
            : trade,
        );
      return {
        records,
        count: sorted.length,
        page,
        pageSize,
        aggregates:
          options.module === "Sales"
            ? {
                quantity: sorted.reduce(
                  (sum, trade) =>
                    sum +
                    trade.lines
                      .filter(
                        (line) =>
                          !options.productId || line.productId === options.productId,
                      )
                      .reduce((n, line) => n + line.qty, 0),
                  0,
                ),
                revenue: profit(store, options.from || "", options.to || "").revenue,
              }
            : options.module === "Billing"
              ? { total: sorted.reduce((sum, trade) => sum + total(trade), 0) }
              : undefined,
      };
    }

    return queryGenericCollection({
      workspace: w,
      collection: options.collection,
      where,
      args,
      sortBy: options.sortBy,
      sortDirection: options.sortDirection,
      page,
      pageSize,
      offset,
    });
  });
}
