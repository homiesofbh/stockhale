import { AsyncLocalStorage } from "node:async_hooks";
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from "pg";
import { getEnv } from "../config/env";
import { AppError } from "../errors";

const transactions = new AsyncLocalStorage<PoolClient>();
const scope = new AsyncLocalStorage<{ pool: Pool }>();

let standalone: Pool | undefined;

function connectionString(): string | undefined {
  return getEnv().DATABASE_URL;
}

function errorMetadata(err: unknown): { code?: string; message?: string; causeMessage?: string } {
  if (!err || typeof err !== "object") return {};
  const record = err as { code?: unknown; message?: unknown; cause?: unknown };
  const cause = record.cause && typeof record.cause === "object"
    ? (record.cause as { message?: unknown })
    : undefined;
  return {
    code: typeof record.code === "string" ? record.code : undefined,
    message: typeof record.message === "string" ? record.message : undefined,
    causeMessage: typeof cause?.message === "string" ? cause.message : undefined,
  };
}

export function defer(p: Promise<unknown>): void {
  void p.catch(() => {});
}

export async function withDatabase<T>(fn: () => Promise<T>): Promise<T> {
  const cs = connectionString();
  if (!cs) {
    throw new AppError("Database is not configured. Set DATABASE_URL.", 503);
  }
  const pool = new Pool({ connectionString: cs, max: 2, connectionTimeoutMillis: 8000 });
  pool.on("error", (err: Error) => {
    if (err.message.includes("socket has been closed")) return;
    const meta = errorMetadata(err);
    console.error("DB pool error:", meta.code, meta.message);
  });
  try {
    return await scope.run({ pool }, fn);
  } catch (err: unknown) {
    const meta = errorMetadata(err);
    console.error("withDatabase error:", meta.code, meta.message, meta.causeMessage);
    throw err;
  } finally {
    defer(pool.end().catch(() => {}));
  }
}

export function db(): Pool {
  const s = scope.getStore();
  if (s) return s.pool;
  // Scripts, tests and local tooling only.
  if (!standalone) {
    const cs = connectionString();
    if (!cs) {
      throw new AppError(
        "Database is not configured. Set DATABASE_URL and run pnpm db:migrate.",
        503,
      );
    }
    standalone = new Pool({
      connectionString: cs,
      max: 5,
      idleTimeoutMillis: 10_000,
      allowExitOnIdle: true,
    });
    standalone.on("error", () => console.error("An idle database connection failed."));
  }
  return standalone;
}

export async function closeDatabase(): Promise<void> {
  await standalone?.end();
  standalone = undefined;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  args: unknown[] = [],
): Promise<QueryResult<T>> {
  return (transactions.getStore() || db()).query<T>(sql, args);
}

export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db().connect();
  try {
    await client.query("BEGIN");
    const result = await transactions.run(client, () => fn(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
