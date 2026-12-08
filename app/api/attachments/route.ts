import { extractErrorDetails } from "@/lib/errors";
import { withDatabase } from "@/lib/stockwell/database";
import { readJsonBody } from "@/lib/stockwell/request-body";
import { isPlainObject } from "@/lib/validation/schema";
import {
  handleAttachmentDelete,
  handleAttachmentGet,
  handleAttachmentPost,
} from "@/services/attachments.service";
import { authorize } from "@/services/auth.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function attachmentError(error: unknown, fallback: string): Response {
  const details = extractErrorDetails(error);
  return Response.json(
    { error: error instanceof Error ? error.message : fallback },
    { status: details.status || 400 },
  );
}

export async function POST(request: Request) {
  try {
    return await withDatabase(async () => {
      const { user } = await authorize(request);
      const rawBody = await readJsonBody(request, 32_768);
      const body = isPlainObject(rawBody) ? rawBody : {};
      const result = await handleAttachmentPost(user, body);
      return Response.json(result);
    });
  } catch (error) {
    return attachmentError(error, "Attachment upload unavailable.");
  }
}

export async function GET(request: Request) {
  try {
    return await withDatabase(async () => {
      const { user } = await authorize(request);
      const url = new URL(request.url);
      const key = url.searchParams.get("key") || "";
      const backup = url.searchParams.get("backup") === "1";
      const result = await handleAttachmentGet(user, key, backup);
      if (result.kind === "stream") {
        return new Response(result.body, {
          headers: {
            "Content-Type": "application/octet-stream",
            "Content-Length": String(result.contentLength),
            "Cache-Control": "no-store",
          },
        });
      }
      return Response.json(result.data);
    });
  } catch (error) {
    return attachmentError(error, "Attachment download unavailable.");
  }
}

export async function DELETE(request: Request) {
  try {
    return await withDatabase(async () => {
      const { user } = await authorize(request);
      const rawBody = await readJsonBody(request, 32_768);
      const body = isPlainObject(rawBody) ? rawBody : {};
      const result = await handleAttachmentDelete(user, body);
      return Response.json(result);
    });
  } catch (error) {
    return attachmentError(error, "Attachment deletion unavailable.");
  }
}
