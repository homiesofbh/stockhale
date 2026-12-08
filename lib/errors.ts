/**
 * Structured application error hierarchy, typed Server Action result helpers,
 * and consistent HTTP error response mapping.
 */

export class AppError extends Error {
  readonly status: number;
  readonly statusCode: number;
  readonly code?: string;

  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.statusCode = status;
    this.code = code;
  }
}

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string; status?: number };

export function actionOk<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function actionErr(error: unknown, fallback = "Request failed."): ActionResult<never> {
  const details = extractErrorDetails(error);
  return {
    ok: false,
    error: details.infrastructure
      ? "Database unavailable. Check the database configuration and migrations."
      : details.message || fallback,
    code: details.code === "PLAN_EXPIRED" ? details.code : undefined,
    status: details.status,
  };
}

export type ErrorDetails = {
  message: string;
  status: number;
  code?: string;
  infrastructure: boolean;
};

export function extractErrorDetails(error: unknown): ErrorDetails {
  const record =
    error && typeof error === "object"
      ? (error as { status?: unknown; statusCode?: unknown; code?: unknown })
      : undefined;
  const statusCode =
    typeof record?.statusCode === "number" ? record.statusCode : undefined;
  const status =
    typeof record?.status === "number" ? record.status : undefined;
  const code = typeof record?.code === "string" ? record.code : undefined;

  // PostgreSQL driver errors carry a SQLSTATE `code` without an HTTP `statusCode`
  // or explicit `status` (except domain codes like `PLAN_EXPIRED`).
  const infrastructure = Boolean(code && !statusCode && !status);

  return {
    message: error instanceof Error ? error.message : "Request failed.",
    status: infrastructure ? 503 : statusCode || status || 400,
    code,
    infrastructure,
  };
}

export function jsonErrorResponse(
  error: unknown,
  headers: HeadersInit = { "Cache-Control": "no-store" },
): Response {
  const details = extractErrorDetails(error);
  if (details.infrastructure) {
    console.error("Workspace database request failed:", details.code);
  }
  return Response.json(
    {
      error: details.infrastructure
        ? "Database unavailable. Check the database configuration and migrations."
        : details.message,
      code: details.code === "PLAN_EXPIRED" ? details.code : undefined,
    },
    {
      status: details.status,
      headers,
    },
  );
}
