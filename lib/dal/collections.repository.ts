import { assignReturnNumbers, contactBalance, type ReturnRecord, type Trade } from "@/lib/stockwell/model";
import type { CollectionPageDto } from "@/lib/dto/workspace.dto";
import { queryMany, queryOne } from "./db-helpers";
import { loadWorkspaceStore, toAuditDto, type EventRow, type WorkspaceRow } from "./workspace.repository";

type CountRow = { count: number | string };
type RecordRow<T = Record<string, unknown>> = { record: T };
type ProductAggregateRow = {
  count: number | string;
  stock_value: number | string | null;
  stock_units: number | string | null;
  low_stock: number | string | null;
};
type ProductWithQtyRow = {
  record: Record<string, unknown>;
  qty: number | string;
};
type ExpenseTotalRow = { total: number | string | null };
type MaterialCostRow = { material_cost: number | string | null };
type ReturnedByProductRow = { product_id: string; qty: number | string | null };
type PaymentHistoryRow = {
  id: string;
  date: string;
  contact: string;
  reference: string;
  kind: string;
  amount: number | string | null;
  balanceafter: unknown;
  method: string;
  cheque: string;
  chequestatus: string | null;
  head: string;
};

export const COLLECTION_SEARCH: Record<string, readonly string[]> = {
  products: ["id", "name", "sku", "barcode", "category", "color", "gsm", "packing", "store", "size", "unit"],
  customers: ["name", "company", "phone", "mobile", "email", "address", "ntn", "contactPerson", "salesTaxNumber", "description"],
  suppliers: ["name", "company", "phone", "mobile", "email", "address", "ntn", "contactPerson", "salesTaxNumber", "description"],
  purchases: ["number", "reference", "date", "method", "status", "walkInName", "walkInCompany", "walkInPhone"],
  invoices: ["number", "reference", "date", "method", "status", "walkInName", "walkInCompany", "walkInPhone"],
  movements: ["id", "date", "type", "reference", "reason"],
  walkInReview: ["number", "date", "walkInName", "walkInCompany", "walkInPhone"],
  payments: ["id", "date", "kind", "method", "notes", "chequeNumber", "chequeBank"],
  expenses: ["id", "date", "category", "head", "method", "notes"],
  returns: ["id", "date", "kind", "reason", "notes"],
  partners: ["id", "date", "partner", "kind", "method", "notes"],
  bankVouchers: ["id", "date", "number", "reference", "notes", "kind", "status"],
  journals: ["id", "date", "number", "reference", "description"],
  productionRuns: ["id", "date", "reference", "recipeName"],
  recipes: ["id", "name", "outputProductId"],
  dailyCloses: ["id", "date", "actorName", "status"],
  accounts: ["id", "name", "code", "type", "description"],
  financialAccounts: ["id", "name", "type", "accountNumber", "description"],
};

export const COLLECTION_SORT_FIELDS: Record<string, Record<string, string>> = {
  products: {
    name: "record->>'name'",
    sku: "record->>'sku'",
    category: "record->>'category'",
    price: "(record->>'price')::numeric",
    cost: "(record->>'cost')::numeric",
    currentStock: "COALESCE(stock.qty,0)",
    low: "(record->>'low')::numeric",
  },
  customers: { name: "record->>'name'", company: "record->>'company'", phone: "record->>'phone'" },
  suppliers: { name: "record->>'name'", company: "record->>'company'", phone: "record->>'phone'" },
  invoices: {
    date: "record->>'date'",
    number: "record->>'number'",
    paid: "(record->>'paid')::numeric",
    status: "record->>'status'",
    createdByName: "record->>'createdByName'",
    contactName: "record->>'contactId'",
    lineQty: "record->'lines'",
    linePrice: "record->'lines'",
    lineProduct: "record->'lines'",
    lineAttributes: "record->'lines'",
    lineUnit: "record->'lines'",
    lineDiscount: "record->'lines'",
    lineTotal: "record->'lines'",
  },
  purchases: {
    date: "record->>'date'",
    number: "record->>'number'",
    paid: "(record->>'paid')::numeric",
    status: "record->>'status'",
    createdByName: "record->>'createdByName'",
    contactName: "record->>'contactId'",
    lineQty: "record->'lines'",
    linePrice: "record->'lines'",
    lineProduct: "record->'lines'",
    lineUnit: "record->'lines'",
  },
  returns: {
    returnNumber: "COALESCE((r.record->>'createdAt')::numeric,0)",
    date: "r.record->>'date'",
    kind: "r.record->>'kind'",
    reason: "r.record->>'reason'",
    qty: "(r.record->>'qty')::numeric",
    amount: "(r.record->>'amount')::numeric",
    tradeNumber: "(SELECT t.record->>'number' FROM workspace_records t WHERE t.workspace=r.workspace AND t.collection IN ('invoices','purchases') AND t.record->>'id'=r.record->>'tradeId')",
    productId: "(SELECT p.record->>'name' FROM workspace_records p WHERE p.workspace=r.workspace AND p.collection='products' AND p.record->>'id'=r.record->>'productId')",
    unit: "(SELECT p.record->>'unit' FROM workspace_records p WHERE p.workspace=r.workspace AND p.collection='products' AND p.record->>'id'=r.record->>'productId')",
    unitPrice: "(SELECT (line->>'price')::numeric FROM workspace_records t CROSS JOIN LATERAL json_array_elements(t.record->'lines') line WHERE t.workspace=r.workspace AND t.collection IN ('invoices','purchases') AND t.record->>'id'=r.record->>'tradeId' AND line->>'productId'=r.record->>'productId' LIMIT 1)",
  },
  movements: {
    date: "record->>'date'",
    type: "record->>'type'",
    reference: "record->>'reference'",
    qty: "(record->>'qty')::numeric",
    reason: "record->>'reason'",
  },
  payments: {
    date: "record->>'date'",
    amount: "(record->>'amount')::numeric",
    kind: "record->>'kind'",
    method: "record->>'method'",
    chequeStatus: "record->>'chequeStatus'",
  },
  expenses: {
    date: "record->>'date'",
    amount: "(record->>'amount')::numeric",
    category: "record->>'category'",
    method: "record->>'method'",
    head: "record->>'head'",
  },
  financialAccounts: {
    name: "record->>'name'",
    type: "record->>'type'",
    openingDate: "record->>'openingDate'",
  },
  bankVouchers: {
    date: "record->>'date'",
    number: "record->>'number'",
    kind: "record->>'kind'",
    accountName: "(SELECT a.record->>'name' FROM workspace_records a WHERE a.workspace=workspace_records.workspace AND a.collection='financialAccounts' AND a.record->>'id'=workspace_records.record->>'accountId')",
    counterName: "(SELECT a.record->>'name' FROM workspace_records a WHERE a.workspace=workspace_records.workspace AND a.collection='financialAccounts' AND a.record->>'id'=COALESCE(workspace_records.record->>'toAccountId',workspace_records.record->>'counterAccountId'))",
    reference: "record->>'reference'",
    amount: "(record->>'amount')::numeric",
    status: "record->>'status'",
  },
  paymentHistory: {
    date: "history.date",
    contact: "history.contact",
    reference: "history.reference",
    kind: "history.kind",
    amount: "history.amount",
    method: "history.method",
    cashAfter: "(history.balanceafter->>'cash')::numeric",
    bankAfter: "(history.balanceafter->>'bank')::numeric",
    head: "history.head",
    cheque: "history.cheque",
  },
  financialTransactions: {
    date: "date",
    head: "head",
    reference: "reference",
    type: "type",
    displayAmount: "amount",
    method: "method",
    debit: "debit",
    credit: "credit",
    bank: "bank",
    cash: "cash",
  },
};

export async function queryProductsCollection(params: {
  where: string;
  args: unknown[];
  status?: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const status = params.status?.toLowerCase();
  const quantity = "COALESCE(stock.qty,0)";
  const threshold = "COALESCE((record->>'low')::numeric,0)";
  const stockFilter =
    status === "out of stock"
      ? `${quantity}=0`
      : status === "low stock"
        ? `${quantity}>0 AND ${quantity}<=${threshold}`
        : status === "in stock"
          ? `${quantity}>${threshold}`
          : "TRUE";
  const activityFilter =
    status === "inactive"
      ? "record->>'active'='false'"
      : status && status !== "all"
        ? "record->>'active' IS DISTINCT FROM 'false'"
        : "TRUE";
  const source = `FROM (
    SELECT record, ordinal, record_id
    FROM workspace_records WHERE ${params.where}
  ) products
  LEFT JOIN LATERAL (
    SELECT ROUND(SUM((m.record->>'qty')::numeric),2) AS qty
    FROM workspace_records m
    WHERE m.workspace=$1 AND m.collection='movements'
      AND m.record->>'productId'=products.record->>'id'
  ) stock ON TRUE
  WHERE ${stockFilter} AND ${activityFilter}`;
  const aggregate = await queryOne<ProductAggregateRow>(
    `SELECT COUNT(*)::int AS count,
      SUM(COALESCE((record->>'cost')::numeric,0)*${quantity}) AS stock_value,
      SUM(${quantity}) AS stock_units,
      COUNT(*) FILTER (WHERE ${quantity}>0 AND ${quantity}<=${threshold})::int AS low_stock
      ${source}`,
    ...params.args,
  );
  const sortExpression =
    params.sortBy === "currentStock"
      ? quantity
      : COLLECTION_SORT_FIELDS.products[params.sortBy || ""];
  const sortDirection = params.sortDirection === "desc" ? "DESC" : "ASC";
  const productOrder = sortExpression
    ? `${sortExpression} ${sortDirection} NULLS LAST, ordinal, record_id`
    : "ordinal, record_id";
  const records = await queryMany<ProductWithQtyRow>(
    `SELECT record, ${quantity} AS qty ${source}
     ORDER BY ${productOrder} LIMIT $${params.args.length + 1} OFFSET $${params.args.length + 2}`,
    ...params.args,
    params.pageSize,
    params.offset,
  );
  const lowStock = Number(aggregate?.low_stock || 0);
  return {
    records: records.map((item) => ({ ...item.record, currentStock: Number(item.qty) })),
    count: Number(aggregate?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
    aggregates: {
      stockValue: Number(aggregate?.stock_value || 0),
      stockUnits: Number(aggregate?.stock_units || 0),
      lowStock,
    },
    meta: { lowStockCount: lowStock },
  };
}

export async function queryProductionRunsCollection(params: {
  workspaceId: string;
  from?: string;
  to?: string;
  productId?: string;
  productRole?: string;
  term: string;
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const conditions = ["workspace=$1", "collection='productionRuns'"];
  const runArgs: unknown[] = [params.workspaceId];
  for (const [value, op] of [
    [params.from, ">="],
    [params.to, "<="],
  ] as const) {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      runArgs.push(value);
      conditions.push(`record->>'date' ${op} $${runArgs.length}`);
    }
  }
  if (params.productId) {
    if (params.productRole === "output") {
      runArgs.push(params.productId);
      conditions.push(`record->>'outputProductId'=$${runArgs.length}`);
    } else if (params.productRole === "use") {
      runArgs.push(params.productId);
      conditions.push(
        `EXISTS (SELECT 1 FROM json_array_elements(record->'ingredients') ingredient WHERE ingredient->>'productId'=$${runArgs.length})`,
      );
    } else {
      runArgs.push(params.productId);
      conditions.push(
        `(record->>'outputProductId'=$${runArgs.length} OR EXISTS (SELECT 1 FROM json_array_elements(record->'ingredients') ingredient WHERE ingredient->>'productId'=$${runArgs.length}))`,
      );
    }
  }
  if (params.term) {
    runArgs.push(params.term);
    conditions.push(
      `(record->>'id' ILIKE '%' || $${runArgs.length} || '%' OR record->>'reference' ILIKE '%' || $${runArgs.length} || '%' OR record->>'recipeName' ILIKE '%' || $${runArgs.length} || '%')`,
    );
  }
  const runWhere = conditions.join(" AND ");
  const [countRow, totals, records] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspace_records WHERE ${runWhere}`,
      ...runArgs,
    ),
    queryOne<MaterialCostRow>(
      `SELECT COALESCE(SUM((record->>'materialCost')::numeric),0) AS material_cost FROM workspace_records WHERE ${runWhere}`,
      ...runArgs,
    ),
    queryMany<RecordRow>(
      `SELECT record FROM workspace_records WHERE ${runWhere} ORDER BY record->>'date' DESC,record_id DESC LIMIT $${runArgs.length + 1} OFFSET $${runArgs.length + 2}`,
      ...runArgs,
      params.pageSize,
      params.offset,
    ),
  ]);
  return {
    records: records.map((item) => item.record),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
    aggregates: { materialCost: Number(totals?.material_cost || 0) },
  };
}

export async function queryWalkInReviewCollection(params: {
  workspaceId: string;
  term: string;
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const conditions = [
    "workspace=$1",
    "collection='invoices'",
    "COALESCE(record->>'contactId','')=''",
    "record->>'status' NOT IN ('draft','void')",
  ];
  const walkArgs: unknown[] = [params.workspaceId];
  if (params.term) {
    walkArgs.push(params.term);
    conditions.push(
      `concat_ws(' ',record->>'id',record->>'number',record->>'date',record->>'walkInName',record->>'walkInCompany',record->>'walkInPhone') ILIKE '%' || $${walkArgs.length} || '%'`,
    );
  }
  const walkWhere = conditions.join(" AND ");
  const [countRow, records] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspace_records WHERE ${walkWhere}`,
      ...walkArgs,
    ),
    queryMany<RecordRow>(
      `SELECT record FROM workspace_records WHERE ${walkWhere} ORDER BY record->>'date' DESC,record->>'number' DESC LIMIT $${walkArgs.length + 1} OFFSET $${walkArgs.length + 2}`,
      ...walkArgs,
      params.pageSize,
      params.offset,
    ),
  ]);
  return {
    records: records.map((item) => item.record),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function queryChequeEventsCollection(params: {
  workspaceId: string;
  contactId?: string;
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const eventArgs: unknown[] = [params.workspaceId];
  let eventWhere = "workspace=$1 AND collection='chequeEvents'";
  if (params.contactId) {
    eventArgs.push(params.contactId);
    eventWhere += ` AND record->>'paymentId'=$${eventArgs.length}`;
  }
  const [countRow, records] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspace_records WHERE ${eventWhere}`,
      ...eventArgs,
    ),
    queryMany<RecordRow>(
      `SELECT record FROM workspace_records WHERE ${eventWhere} ORDER BY record->>'date' DESC,record_id DESC LIMIT $${eventArgs.length + 1} OFFSET $${eventArgs.length + 2}`,
      ...eventArgs,
      params.pageSize,
      params.offset,
    ),
  ]);
  return {
    records: records.map((item) => item.record),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function queryActivityLogCollection(params: {
  workspaceId: string;
  from?: string;
  to?: string;
  actor?: string;
  moduleFilter?: string;
  query?: string;
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const conditions = ["workspace=$1"];
  const args: unknown[] = [params.workspaceId];
  for (const [value, op] of [
    [params.from, ">="],
    [params.to, "<="],
  ] as const) {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      args.push(value);
      conditions.push(`LEFT("occurredAt"::text,10) ${op} $${args.length}`);
    }
  }
  if (params.actor) {
    args.push(params.actor);
    conditions.push(`actor=$${args.length}`);
  }
  if (params.moduleFilter) {
    args.push(params.moduleFilter);
    conditions.push(`module=$${args.length}`);
  }
  const term = (params.query || "").trim().slice(0, 160);
  if (term) {
    args.push(term);
    conditions.push(
      `(actor ILIKE '%' || $${args.length} || '%' OR module ILIKE '%' || $${args.length} || '%' OR action ILIKE '%' || $${args.length} || '%' OR records ILIKE '%' || $${args.length} || '%')`,
    );
  }
  const where = conditions.join(" AND ");
  const [countRow, records, actors, modules] = await Promise.all([
    queryOne<CountRow>(`SELECT COUNT(*)::int AS count FROM events WHERE ${where}`, ...args),
    queryMany<EventRow>(
      `SELECT id,actor,module,action,records,"occurredAt","receivedAt","emailStatus",location FROM events WHERE ${where} ORDER BY "receivedAt" DESC,id DESC LIMIT $${args.length + 1} OFFSET $${args.length + 2}`,
      ...args,
      params.pageSize,
      params.offset,
    ),
    queryMany<{ actor: string }>(
      "SELECT DISTINCT actor FROM events WHERE workspace=$1 ORDER BY actor",
      params.workspaceId,
    ),
    queryMany<{ module: string }>(
      "SELECT DISTINCT module FROM events WHERE workspace=$1 ORDER BY module",
      params.workspaceId,
    ),
  ]);
  return {
    records: records.map(toAuditDto),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
    meta: {
      actors: actors.map((item) => item.actor),
      modules: modules.map((item) => item.module),
    },
  };
}

export async function queryReturnsCollection(params: {
  workspaceId: string;
  from?: string;
  to?: string;
  tradeId?: string;
  query?: string;
  secondaryQuery?: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const returnArgs: unknown[] = [params.workspaceId];
  const conditions = ["r.workspace=$1", "r.collection='returns'"];
  for (const [value, op] of [
    [params.from, ">="],
    [params.to, "<="],
  ] as const) {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      returnArgs.push(value);
      conditions.push(`r.record->>'date' ${op} $${returnArgs.length}`);
    }
  }
  if (params.tradeId) {
    returnArgs.push(params.tradeId);
    conditions.push(`r.record->>'tradeId'=$${returnArgs.length}`);
  }
  const searchTerms = [params.query, params.secondaryQuery].filter(
    (value): value is string => Boolean(value),
  );
  for (const termValue of searchTerms) {
    returnArgs.push(`%${termValue.trim()}%`);
    conditions.push(
      `(r.record->>'id' ILIKE $${returnArgs.length} OR r.record->>'number' ILIKE $${returnArgs.length} OR r.record->>'kind' ILIKE $${returnArgs.length} OR r.record->>'reason' ILIKE $${returnArgs.length} OR r.record->>'date' ILIKE $${returnArgs.length} OR EXISTS (SELECT 1 FROM workspace_records p WHERE p.workspace=r.workspace AND p.collection='products' AND p.record->>'id'=r.record->>'productId' AND concat_ws(' ',p.record->>'name',p.record->>'unit',p.record->>'sku') ILIKE $${returnArgs.length}) OR EXISTS (SELECT 1 FROM workspace_records t WHERE t.workspace=r.workspace AND t.collection IN ('invoices','purchases') AND t.record->>'id'=r.record->>'tradeId' AND t.record->>'number' ILIKE $${returnArgs.length}))`,
    );
  }
  const returnWhere = conditions.join(" AND ");
  const countRow = await queryOne<CountRow>(
    `SELECT COUNT(*)::int AS count FROM workspace_records r WHERE ${returnWhere}`,
    ...returnArgs,
  );
  const returnCount = Number(countRow?.count || 0);
  const returnedByProduct = params.tradeId
    ? Object.fromEntries(
        (
          await queryMany<ReturnedByProductRow>(
            "SELECT record->>'productId' AS product_id,COALESCE(SUM((record->>'qty')::numeric),0) AS qty FROM workspace_records WHERE workspace=$1 AND collection='returns' AND record->>'tradeId'=$2 GROUP BY record->>'productId'",
            params.workspaceId,
            params.tradeId,
          )
        ).map((item) => [item.product_id, Number(item.qty || 0)]),
      )
    : {};

  if (params.sortBy === "returnNumber") {
    const [matchingReturns, allReturns] = await Promise.all([
      queryMany<RecordRow<ReturnRecord>>(
        `SELECT r.record FROM workspace_records r WHERE ${returnWhere}`,
        ...returnArgs,
      ),
      queryMany<RecordRow<ReturnRecord>>(
        "SELECT record FROM workspace_records WHERE workspace=$1 AND collection='returns'",
        params.workspaceId,
      ),
    ]);
    const numbers = new Map(
      assignReturnNumbers(allReturns.map((item) => item.record)).map((item) => [
        item.id,
        item.number || "",
      ]),
    );
    const sortedReturns = matchingReturns
      .map((item) => item.record)
      .sort((a, b) => {
        const compared = (numbers.get(a.id) || "").localeCompare(
          numbers.get(b.id) || "",
          undefined,
          { numeric: true, sensitivity: "base" },
        );
        if (compared) return params.sortDirection === "desc" ? -compared : compared;
        return a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
      });
    return {
      records: sortedReturns.slice(params.offset, params.offset + params.pageSize),
      count: returnCount,
      page: params.page,
      pageSize: params.pageSize,
      meta: { returnedByProduct },
    };
  }
  const returnSort = COLLECTION_SORT_FIELDS.returns[params.sortBy || ""];
  const returnOrder = returnSort
    ? `${returnSort} ${params.sortDirection === "desc" ? "DESC" : "ASC"} NULLS LAST,r.ordinal DESC`
    : "r.ordinal DESC";
  const records = await queryMany<RecordRow>(
    `SELECT r.record FROM workspace_records r WHERE ${returnWhere} ORDER BY ${returnOrder} LIMIT $${returnArgs.length + 1} OFFSET $${returnArgs.length + 2}`,
    ...returnArgs,
    params.pageSize,
    params.offset,
  );
  return {
    records: records.map((item) => item.record),
    count: returnCount,
    page: params.page,
    pageSize: params.pageSize,
    meta: { returnedByProduct },
  };
}

export async function queryChequeRegisterCollection(params: {
  workspaceId: string;
  forwardableOnly?: boolean;
  status?: string;
  term: string;
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const conditions = [
    "workspace=$1",
    "collection='payments'",
    "record->>'method'='Cheque'",
  ];
  if (params.forwardableOnly) {
    conditions.push("record->>'kind'='Customer'", "(record->>'amount')::numeric>0");
    conditions.push(`NOT EXISTS (
      SELECT 1 FROM workspace_records forwarded
      WHERE forwarded.workspace=workspace_records.workspace
        AND forwarded.collection='crossCheques'
        AND forwarded.record->>'sourcePaymentId'=workspace_records.record->>'id'
    )`);
  }
  const chequeArgs: unknown[] = [params.workspaceId];
  const status = params.status || "All";
  if (status !== "All") {
    if (status === "pending") {
      conditions.push("COALESCE(record->>'chequeStatus','pending')='pending'");
    } else {
      chequeArgs.push(status);
      conditions.push(`record->>'chequeStatus'=$${chequeArgs.length}`);
    }
  }
  if (params.term) {
    chequeArgs.push(params.term);
    conditions.push(
      `(record->>'chequeNumber' ILIKE '%' || $${chequeArgs.length} || '%' OR record->>'chequeBank' ILIKE '%' || $${chequeArgs.length} || '%' OR record->>'id' ILIKE '%' || $${chequeArgs.length} || '%' OR EXISTS (SELECT 1 FROM workspace_records c WHERE c.workspace=workspace_records.workspace AND c.collection IN ('customers','suppliers') AND c.record->>'id'=workspace_records.record->>'contactId' AND (c.record->>'name' ILIKE '%' || $${chequeArgs.length} || '%' OR c.record->>'company' ILIKE '%' || $${chequeArgs.length} || '%')) OR EXISTS (SELECT 1 FROM workspace_records x WHERE x.workspace=workspace_records.workspace AND x.collection='crossCheques' AND x.record->>'sourcePaymentId'=workspace_records.record->>'id' AND (x.record->>'id' ILIKE '%' || $${chequeArgs.length} || '%' OR x.record->>'destinationName' ILIKE '%' || $${chequeArgs.length} || '%')))`,
    );
  }
  const chequeWhere = conditions.join(" AND ");
  const [countRow, rows] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspace_records WHERE ${chequeWhere}`,
      ...chequeArgs,
    ),
    queryMany<RecordRow>(
      `SELECT record FROM workspace_records WHERE ${chequeWhere} ORDER BY COALESCE(record->>'chequeDate',record->>'date') ASC,record_id ASC LIMIT $${chequeArgs.length + 1} OFFSET $${chequeArgs.length + 2}`,
      ...chequeArgs,
      params.pageSize,
      params.offset,
    ),
  ]);
  return {
    records: rows.map((item) => item.record),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function queryBankVouchersCollection(params: {
  workspaceId: string;
  from?: string;
  to?: string;
  term: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const voucherArgs: unknown[] = [params.workspaceId];
  const conditions = ["workspace=$1", "collection='bankVouchers'"];
  if (params.from) {
    voucherArgs.push(params.from);
    conditions.push(`record->>'date'>=$${voucherArgs.length}`);
  }
  if (params.to) {
    voucherArgs.push(params.to);
    conditions.push(`record->>'date'<=$${voucherArgs.length}`);
  }
  if (params.term) {
    voucherArgs.push(`%${params.term}%`);
    conditions.push(
      `concat_ws(' ',record->>'id',record->>'number',record->>'reference',record->>'notes',record->>'kind',record->>'status') ILIKE $${voucherArgs.length}`,
    );
  }
  const voucherWhere = conditions.join(" AND ");
  const voucherSort = COLLECTION_SORT_FIELDS.bankVouchers[params.sortBy || ""];
  const voucherOrder = voucherSort
    ? `${voucherSort} ${params.sortDirection === "desc" ? "DESC" : "ASC"} NULLS LAST, COALESCE((record->>'createdAt')::bigint,0) DESC`
    : "record->>'date' DESC,COALESCE((record->>'createdAt')::bigint,0) DESC";
  const [countRow, records] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspace_records WHERE ${voucherWhere}`,
      ...voucherArgs,
    ),
    queryMany<RecordRow>(
      `SELECT record FROM workspace_records WHERE ${voucherWhere} ORDER BY ${voucherOrder} LIMIT $${voucherArgs.length + 1} OFFSET $${voucherArgs.length + 2}`,
      ...voucherArgs,
      params.pageSize,
      params.offset,
    ),
  ]);
  return {
    records: records.map((item) => item.record),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function queryJournalsCollection(params: {
  workspaceId: string;
  from?: string;
  to?: string;
  term: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const journalArgs: unknown[] = [params.workspaceId];
  const conditions = ["j.workspace=$1", "j.collection='journals'"];
  if (params.from) {
    journalArgs.push(params.from);
    conditions.push(`j.record->>'date'>=$${journalArgs.length}`);
  }
  if (params.to) {
    journalArgs.push(params.to);
    conditions.push(`j.record->>'date'<=$${journalArgs.length}`);
  }
  if (params.term) {
    journalArgs.push(`%${params.term}%`);
    conditions.push(
      `(concat_ws(' ',j.record->>'id',j.record->>'number',j.record->>'reference',j.record->>'notes',j.record->>'status') ILIKE $${journalArgs.length} OR EXISTS (SELECT 1 FROM json_array_elements(j.record->'lines') line WHERE concat_ws(' ',line->>'description',line->>'accountId') ILIKE $${journalArgs.length}))`,
    );
  }
  const journalWhere = conditions.join(" AND ");
  const journalSorts: Record<string, string> = {
    date: "j.record->>'date'",
    number: "j.record->>'number'",
    reference: "j.record->>'reference'",
    status: "j.record->>'status'",
    debit: "(SELECT COALESCE(SUM((line->>'debit')::numeric),0) FROM json_array_elements(COALESCE(j.record->'lines','[]'::json)) line)",
    credit: "(SELECT COALESCE(SUM((line->>'credit')::numeric),0) FROM json_array_elements(COALESCE(j.record->'lines','[]'::json)) line)",
    difference: "ABS((SELECT COALESCE(SUM((line->>'debit')::numeric),0)-COALESCE(SUM((line->>'credit')::numeric),0) FROM json_array_elements(COALESCE(j.record->'lines','[]'::json)) line))",
  };
  const journalSort = journalSorts[params.sortBy || ""];
  const journalOrder = journalSort
    ? `${journalSort} ${params.sortDirection === "desc" ? "DESC" : "ASC"} NULLS LAST,COALESCE((j.record->>'createdAt')::bigint,0) DESC`
    : "j.record->>'date' DESC,COALESCE((j.record->>'createdAt')::bigint,0) DESC";
  const [countRow, records] = await Promise.all([
    queryOne<CountRow>(
      `SELECT COUNT(*)::int AS count FROM workspace_records j WHERE ${journalWhere}`,
      ...journalArgs,
    ),
    queryMany<RecordRow>(
      `SELECT j.record FROM workspace_records j WHERE ${journalWhere} ORDER BY ${journalOrder} LIMIT $${journalArgs.length + 1} OFFSET $${journalArgs.length + 2}`,
      ...journalArgs,
      params.pageSize,
      params.offset,
    ),
  ]);
  return {
    records: records.map((item) => item.record),
    count: Number(countRow?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function queryPaymentHistoryCollection(params: {
  workspaceId: string;
  from?: string;
  to?: string;
  term: string;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const unionArgs: unknown[] = [params.workspaceId];
  const datePredicates = (alias: string) => {
    const predicates: string[] = [];
    if (params.from) {
      unionArgs.push(params.from);
      predicates.push(`${alias}.record->>'date'>=$${unionArgs.length}`);
    }
    if (params.to) {
      unionArgs.push(params.to);
      predicates.push(`${alias}.record->>'date'<=$${unionArgs.length}`);
    }
    return predicates.length ? ` AND ${predicates.join(" AND ")}` : "";
  };
  const invoiceDate = datePredicates("i");
  const purchaseDate = datePredicates("p");
  const paymentDate = datePredicates("pm");
  const partnerDate = datePredicates("pe");
  const invoiceTerm = params.term
    ? (unionArgs.push(`%${params.term}%`),
      ` AND concat_ws(' ',i.record->>'id',i.record->>'number',i.record->>'method',i.record->>'head',c.record->>'name',c.record->>'company',i.record->>'walkInName',i.record->>'walkInCompany',i.record->>'walkInPhone') ILIKE $${unionArgs.length}`)
    : "";
  const purchaseTerm = params.term
    ? (unionArgs.push(`%${params.term}%`),
      ` AND concat_ws(' ',p.record->>'id',p.record->>'number',p.record->>'method',p.record->>'head',c.record->>'name',c.record->>'company') ILIKE $${unionArgs.length}`)
    : "";
  const paymentTerm = params.term
    ? (unionArgs.push(`%${params.term}%`),
      ` AND concat_ws(' ',pm.record->>'id',pm.record->>'method',pm.record->>'head',pm.record->>'notes',pm.record->>'chequeNumber',pm.record->>'chequeBank',c.record->>'name',c.record->>'company',t.record->>'number') ILIKE $${unionArgs.length}`)
    : "";
  const partnerTerm = params.term
    ? (unionArgs.push(`%${params.term}%`),
      ` AND concat_ws(' ',pe.record->>'id',pe.record->>'partner',pe.record->>'notes',pe.record->>'method') ILIKE $${unionArgs.length}`)
    : "";
  const historyUnion = `SELECT i.record->>'id' id,i.record->>'date' date,COALESCE(NULLIF(concat_ws(' · ',NULLIF(c.record->>'name',''),NULLIF(c.record->>'company','')),''),NULLIF(concat_ws(' · ',NULLIF(i.record->>'walkInName',''),NULLIF(i.record->>'walkInCompany',''),NULLIF(i.record->>'walkInPhone','')),''),'Walk-in customer') contact,i.record->>'number' reference,'Customer' kind,(i.record->>'paid')::numeric amount,i.record->'balanceAfter' balanceafter,i.record->>'method' method,'' cheque,NULL::text chequeStatus,i.record->>'head' head FROM workspace_records i LEFT JOIN workspace_records c ON c.workspace=i.workspace AND c.collection='customers' AND c.record->>'id'=i.record->>'contactId' WHERE i.workspace=$1 AND i.collection='invoices' AND i.record->>'status' NOT IN ('draft','void') AND COALESCE((i.record->>'paid')::numeric,0)>0${invoiceDate}${invoiceTerm}
    UNION ALL SELECT p.record->>'id',p.record->>'date',COALESCE(c.record->>'name','Walk-in customer'),p.record->>'number','Supplier',(p.record->>'paid')::numeric,p.record->'balanceAfter',p.record->>'method','',NULL::text,p.record->>'head' FROM workspace_records p LEFT JOIN workspace_records c ON c.workspace=p.workspace AND c.collection='suppliers' AND c.record->>'id'=p.record->>'contactId' WHERE p.workspace=$1 AND p.collection='purchases' AND p.record->>'status' NOT IN ('draft','void') AND COALESCE((p.record->>'paid')::numeric,0)>0${purchaseDate}${purchaseTerm}
    UNION ALL SELECT pm.record->>'id',pm.record->>'date',COALESCE(c.record->>'name','Walk-in customer'),CASE WHEN pm.record->>'accountLevel'='true' THEN 'Supplier account payment' WHEN pm.record->>'advance'='true' AND COALESCE(pm.record->>'tradeId','')='' THEN 'Unapplied advance' ELSE COALESCE(t.record->>'number','') END,pm.record->>'kind',(pm.record->>'amount')::numeric,pm.record->'balanceAfter',CASE WHEN pm.record->>'chequeStatus' IS NOT NULL THEN 'Cheque ' || (pm.record->>'chequeStatus') ELSE pm.record->>'method' END,CASE WHEN COALESCE(pm.record->>'chequeNumber','')<>'' THEN concat_ws(' · ',pm.record->>'chequeNumber',pm.record->>'chequeBank','due ' || (pm.record->>'chequeDate'),CASE WHEN pm.record->>'clearedDate' IS NOT NULL THEN 'cleared ' || (pm.record->>'clearedDate') END) ELSE '' END,pm.record->>'chequeStatus',pm.record->>'head' FROM workspace_records pm LEFT JOIN workspace_records c ON c.workspace=pm.workspace AND c.collection=CASE WHEN pm.record->>'kind'='Supplier' THEN 'suppliers' ELSE 'customers' END AND c.record->>'id'=pm.record->>'contactId' LEFT JOIN workspace_records t ON t.workspace=pm.workspace AND t.collection=CASE WHEN pm.record->>'kind'='Supplier' THEN 'purchases' ELSE 'invoices' END AND t.record->>'id'=pm.record->>'tradeId' WHERE pm.workspace=$1 AND pm.collection='payments'${paymentDate}${paymentTerm}
    UNION ALL SELECT pe.record->>'id',pe.record->>'date',pe.record->>'partner',COALESCE(pe.record->>'notes',''),'Partner ' || (pe.record->>'kind'),CASE WHEN pe.record->>'kind'='Contribution' THEN (pe.record->>'amount')::numeric ELSE -(pe.record->>'amount')::numeric END,pe.record->'balanceAfter',pe.record->>'method','',NULL::text,'Partner capital' FROM workspace_records pe WHERE pe.workspace=$1 AND pe.collection='partners'${partnerDate}${partnerTerm}`;
  const filteredUnion = params.term
    ? `SELECT * FROM (${historyUnion}) h WHERE concat_ws(' ',h.id,h.date,h.contact,h.reference,h.kind,h.method,h.cheque,h.head) ILIKE $${unionArgs.push(`%${params.term}%`)}`
    : historyUnion;
  const countResult = await queryOne<CountRow>(
    `SELECT COUNT(*)::int AS count FROM (${filteredUnion}) history`,
    ...unionArgs,
  );
  const recordArgs = [...unionArgs];
  let historySort = COLLECTION_SORT_FIELDS.paymentHistory[params.sortBy || ""];
  const accountSort = /^accountAfter:([0-9a-f-]{36})$/i.exec(params.sortBy || "");
  if (accountSort) {
    recordArgs.push(accountSort[1]);
    historySort = `(SELECT NULLIF(entry->>'balance','')::numeric FROM json_array_elements(COALESCE(history.balanceafter->'bankAccounts','[]'::json)) entry WHERE entry->>'id'=$${recordArgs.length})`;
  }
  const historyOrder = historySort
    ? `${historySort} ${params.sortDirection === "desc" ? "DESC" : "ASC"} NULLS LAST, history.date DESC, history.id DESC`
    : "date DESC,id DESC";
  const records = await queryMany<PaymentHistoryRow>(
    `SELECT * FROM (${filteredUnion}) history ORDER BY ${historyOrder} LIMIT $${recordArgs.length + 1} OFFSET $${recordArgs.length + 2}`,
    ...recordArgs,
    params.pageSize,
    params.offset,
  );
  return {
    records: records.map((item) => ({
      ...item,
      balanceAfter: item.balanceafter,
      amount: Number(item.amount || 0),
    })),
    count: Number(countResult?.count || 0),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function queryGenericCollection(params: {
  workspace: WorkspaceRow;
  collection: string;
  where: string;
  args: unknown[];
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  page: number;
  pageSize: number;
  offset: number;
}): Promise<CollectionPageDto> {
  const countRow = await queryOne<CountRow>(
    `SELECT COUNT(*)::int AS count FROM workspace_records WHERE ${params.where}`,
    ...params.args,
  );
  const count = Number(countRow?.count || 0);
  let aggregates: Record<string, number> | undefined;
  if (params.collection === "expenses") {
    const aggregate = await queryOne<ExpenseTotalRow>(
      `SELECT COALESCE(SUM((record->>'amount')::numeric),0) AS total FROM workspace_records WHERE ${params.where}`,
      ...params.args,
    );
    aggregates = { total: Number(aggregate?.total || 0) };
  }
  const genericSort = COLLECTION_SORT_FIELDS[params.collection]?.[params.sortBy || ""];
  const direction = params.sortDirection === "desc" ? "DESC" : "ASC";
  const orderBy = genericSort
    ? `${genericSort} ${direction} NULLS LAST, ordinal DESC`
    : params.collection === "dailyCloses"
      ? "record->>'date' DESC, record->>'closedAt' DESC"
      : params.collection === "movements"
        ? "record->>'date' DESC, COALESCE((record->>'createdAt')::bigint,0) DESC,record_id DESC"
        : "ordinal DESC";
  const records = await queryMany<{ record: Record<string, unknown> }>(
    `SELECT record_id,ordinal,record FROM workspace_records WHERE ${params.where} ORDER BY ${orderBy} LIMIT $${params.args.length + 1} OFFSET $${params.args.length + 2}`,
    ...params.args,
    params.pageSize,
    params.offset,
  );
  const mappedRecords = records.map((item) => item.record);
  const meta =
    params.collection === "customers" || params.collection === "suppliers"
      ? await queryContactBillCounts(
          params.workspace,
          params.collection,
          mappedRecords
            .map((record) => (typeof record.id === "string" ? record.id : ""))
            .filter(Boolean),
        )
      : undefined;
  return {
    records: mappedRecords,
    count,
    page: params.page,
    pageSize: params.pageSize,
    aggregates,
    ...(meta ? { meta } : {}),
  };
}

async function queryContactBillCounts(
  w: WorkspaceRow,
  collection: "customers" | "suppliers",
  ids: string[],
): Promise<{ billCounts: Record<string, number>; billBalances: Record<string, number> }> {
  if (!ids.length) {
    return { billCounts: {}, billBalances: {} };
  }
  const tradeCollection = collection === "customers" ? "invoices" : "purchases";
  const store = await loadWorkspaceStore(w);
  const tradeRows = await queryMany<RecordRow<Trade>>(
    "SELECT record FROM workspace_records WHERE workspace=$1 AND collection=$2 AND record->>'contactId'=ANY($3::text[]) AND record->>'status' NOT IN ('draft','void')",
    w.id,
    tradeCollection,
    ids,
  );
  const rows = new Map<string, number>();
  for (const entry of tradeRows) {
    const contactId = entry.record.contactId;
    if (contactId) rows.set(contactId, (rows.get(contactId) || 0) + 1);
  }
  return {
    billCounts: Object.fromEntries(rows),
    billBalances: Object.fromEntries(
      ids.map((id) => [
        id,
        contactBalance(store, collection === "customers" ? "Customer" : "Supplier", id),
      ]),
    ),
  };
}
