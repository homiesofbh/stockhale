import { getCanonicalAuthUrl } from "@/lib/config/env";
import { AppError, jsonErrorResponse } from "@/lib/errors";
import { withDatabase } from "@/lib/stockwell/database";
import { readJsonBody } from "@/lib/stockwell/request-body";
import { parseAdminOverviewSearchParams } from "@/lib/validation/admin.schema";
import {
  parseCollectionSearchParams,
  parseReportSearchParams,
  workspacePostEnvelopeSchema,
} from "@/lib/validation/workspace.schema";
import {
  adminOverview,
  adminTestimonials,
  cancelAdminSubscription,
  publicTestimonials,
  renewAdminSubscription,
  reviewTestimonial,
  submitTestimonial,
  updateAdminSubscription,
} from "@/services/admin.service";
import {
  authenticate,
  authorize,
  logout,
  requestPasswordReset,
  resetPassword,
} from "@/services/auth.service";
import { deliverEmails } from "@/services/email.service";
import { workspaceCollection } from "@/services/workspace-collections.service";
import { mutate } from "@/services/workspace-mutations.service";
import {
  snapshot,
  workspaceDetails,
  workspaceReport,
  workspaceRevision,
} from "@/services/workspace.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const PLAN_EXPIRED_MESSAGE =
  "Your plan has expired. Contact the StockHale team for further assistance.";

function sessionHeaders(authHeaders: Headers): Headers {
  const result = new Headers(NO_STORE_HEADERS);
  for (const cookie of authHeaders.getSetCookie()) {
    result.append("Set-Cookie", cookie);
  }
  return result;
}

function assertAllowedOrigin(request: Request): Response | null {
  const origin = request.headers.get("origin");
  const canonicalURL = getCanonicalAuthUrl();
  if (!canonicalURL) {
    throw new AppError("Set BETTER_AUTH_URL to this deployment's origin.", 503);
  }
  if (!origin || origin !== new URL(canonicalURL).origin) {
    return Response.json({ error: "Invalid request origin." }, { status: 403 });
  }
  return null;
}

export async function GET(request: Request) {
  const requestStartedAt = Date.now();
  try {
    return await withDatabase(async () => {
      const params = new URL(request.url).searchParams;

      if (params.get("testimonials") === "public") {
        return Response.json(await publicTestimonials(), {
          headers: NO_STORE_HEADERS,
        });
      }

      const authStartedAt = Date.now();
      const { user, headers: authHeaders } = await authorize(request);
      console.info("Workspace request auth timing", {
        authMs: Date.now() - authStartedAt,
      });
      const responseHeaders = sessionHeaders(authHeaders);

      if (params.get("details") === "1") {
        return Response.json(await workspaceDetails(user), {
          headers: responseHeaders,
        });
      }

      if (params.get("collection")) {
        const query = parseCollectionSearchParams(params);
        return Response.json(await workspaceCollection(user, query), {
          headers: responseHeaders,
        });
      }

      if (params.get("report") === "1") {
        const query = parseReportSearchParams(params);
        return Response.json(await workspaceReport(user, query), {
          headers: responseHeaders,
        });
      }

      if (params.get("admin") === "overview") {
        const query = parseAdminOverviewSearchParams(params);
        return Response.json(await adminOverview(user, query), {
          headers: responseHeaders,
        });
      }

      if (params.get("admin") === "testimonials") {
        return Response.json(await adminTestimonials(user), {
          headers: responseHeaders,
        });
      }

      const knownRevision = params.get("revision");
      const knownWorkspace = params.get("workspaceId");
      if (knownRevision !== null && knownWorkspace) {
        const current = await workspaceRevision(user);
        if (current.locked) {
          return Response.json(
            { error: PLAN_EXPIRED_MESSAGE, code: "PLAN_EXPIRED" },
            { status: 402, headers: responseHeaders },
          );
        }
        if (
          current.id === knownWorkspace &&
          current.revision === Number(knownRevision)
        ) {
          return Response.json(
            { unchanged: true, revision: current.revision },
            { headers: responseHeaders },
          );
        }
      }

      const snapshotStartedAt = Date.now();
      const overview = await snapshot(user, { details: false });
      console.info("Workspace startup snapshot timing", {
        snapshotMs: Date.now() - snapshotStartedAt,
        totalMs: Date.now() - requestStartedAt,
      });
      if (overview.locked) {
        return Response.json(
          { error: PLAN_EXPIRED_MESSAGE, code: "PLAN_EXPIRED" },
          { status: 402, headers: responseHeaders },
        );
      }
      return Response.json(overview, { headers: responseHeaders });
    });
  } catch (error) {
    return jsonErrorResponse(error, NO_STORE_HEADERS);
  }
}

export async function POST(request: Request) {
  const requestStartedAt = Date.now();
  try {
    const originFailure = assertAllowedOrigin(request);
    if (originFailure) return originFailure;

    const restoreRequested =
      request.headers.get("x-stockhale-action") === "restore";

    return await withDatabase(async () => {
      // Large restore payloads are authorized before any body bytes are read.
      const restoreAuthorization = restoreRequested
        ? await authorize(request)
        : undefined;
      if (restoreAuthorization) {
        const current = await snapshot(restoreAuthorization.user);
        if (current.member.role !== "owner") {
          throw new AppError(
            "Only the workspace owner can restore a backup.",
            403,
          );
        }
      }

      const rawBody = await readJsonBody(
        request,
        restoreRequested ? 50_000_000 : 8_000_000,
      );
      const payload = workspacePostEnvelopeSchema.parse(rawBody);
      const action = typeof payload.action === "string" ? payload.action : "";

      if (action === "restore" && !restoreRequested) {
        throw new AppError(
          "Restore requests must use the restore request mode.",
          400,
        );
      }
      if (restoreRequested && action !== "restore") {
        throw new AppError("Invalid restore request.", 400);
      }

      if (action === "request-password-reset") {
        return Response.json(await requestPasswordReset(payload, request), {
          headers: NO_STORE_HEADERS,
        });
      }
      if (action === "reset-password") {
        return Response.json(await resetPassword(payload, request), {
          headers: NO_STORE_HEADERS,
        });
      }
      if (action === "signin" || action === "signup" || action === "team-signup") {
        const authStartedAt = Date.now();
        const { user, headers: authHeaders } = await authenticate(payload, request);
        console.info("Workspace auth timing", {
          action,
          authMs: Date.now() - authStartedAt,
        });
        const overview = await snapshot(user, {
          details: false,
          includeStore: payload.compactAuth !== true,
        });
        const responseHeaders = sessionHeaders(authHeaders);
        if (payload.compactAuth === true && !overview.locked) {
          const { store: _store, members: _members, audit: _audit, ...identity } =
            overview;
          return Response.json(
            { ...identity, compactAuth: true },
            { headers: responseHeaders },
          );
        }
        return Response.json(overview, { headers: responseHeaders });
      }
      if (action === "signout") {
        const authHeaders = await logout(request);
        return Response.json({ ok: true }, { headers: sessionHeaders(authHeaders) });
      }

      const { user, headers: authHeaders } =
        restoreAuthorization || (await authorize(request));
      const responseHeaders = sessionHeaders(authHeaders);

      if (action === "testimonial-submit") {
        return Response.json(await submitTestimonial(user, payload), {
          headers: responseHeaders,
        });
      }
      if (action === "testimonial-review") {
        return Response.json(await reviewTestimonial(user, payload), {
          headers: responseHeaders,
        });
      }
      if (action === "admin-subscription") {
        return Response.json(await updateAdminSubscription(user, payload), {
          headers: responseHeaders,
        });
      }
      if (action === "admin-cancel-subscription") {
        return Response.json(await cancelAdminSubscription(user, payload), {
          headers: responseHeaders,
        });
      }
      if (action === "admin-renew-subscription") {
        return Response.json(await renewAdminSubscription(user, payload), {
          headers: responseHeaders,
        });
      }

      const result = await mutate(user, payload);
      console.info("Workspace mutation timing", {
        action: action || "sync",
        mutationMs: Date.now() - requestStartedAt,
      });

      if (action === "retry-email") {
        await deliverEmails();
        return Response.json(result, { headers: responseHeaders });
      }
      if (action === "backup" || action === "backup-recovery") {
        return Response.json(result, { headers: responseHeaders });
      }
      if (
        action === "sync" &&
        payload.compactSync === true &&
        !("needsSnapshot" in result && result.needsSnapshot)
      ) {
        console.info("Workspace compact sync response timing", {
          totalMs: Date.now() - requestStartedAt,
        });
        return Response.json(
          { compactSync: true, ...result },
          { headers: responseHeaders },
        );
      }

      const snapshotStartedAt = Date.now();
      const overview = await snapshot(user, { details: false });
      console.info("Workspace response snapshot timing", {
        action: action || "sync",
        snapshotMs: Date.now() - snapshotStartedAt,
        totalMs: Date.now() - requestStartedAt,
      });
      return Response.json(
        { ...overview, ...result },
        { headers: responseHeaders },
      );
    });
  } catch (error) {
    return jsonErrorResponse(error, NO_STORE_HEADERS);
  }
}
