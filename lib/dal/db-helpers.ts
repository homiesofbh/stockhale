import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import { query, transaction } from "@/lib/stockwell/database";

export async function queryOne<T extends QueryResultRow>(
  sql: string,
  ...args: unknown[]
): Promise<T | undefined> {
  const result = await query<T>(sql, args);
  return result.rows[0];
}

export async function queryMany<T extends QueryResultRow>(
  sql: string,
  ...args: unknown[]
): Promise<T[]> {
  const result = await query<T>(sql, args);
  return result.rows;
}

export async function executeSql<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  args: unknown[] = [],
): Promise<QueryResult<T>> {
  return query<T>(sql, args);
}

export async function runInTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return transaction(fn);
}

export async function runReadOnlyTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  return transaction(async (client) => {
    await query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    return fn(client);
  });
}
