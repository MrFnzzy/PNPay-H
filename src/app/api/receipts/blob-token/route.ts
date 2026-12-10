import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { NextResponse } from "next/server";
import { getApiStudent, jsonError, sameOrigin, unauthorized } from "@/lib/auth/api";
import { getEnv } from "@/lib/env";
import { getLiveIntent } from "@/lib/payments/submit";

export const dynamic = "force-dynamic";

/**
 * Step 2 (RECEIPT_STORAGE=vercel-blob): issues a short-lived token that lets the browser upload ONE file to the
 * exact path of the student's live upload intent, PNG/JPEG only, within the size limit, never overwriting.
 * The server re-checks the stored object (size + file signature) again when the form is submitted.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Cross-origin requests are not allowed.", 403);
  const body = (await req.json().catch(() => null)) as HandleUploadBody | null;
  if (!body || typeof body !== "object" || typeof body.type !== "string") return jsonError("Invalid request.", 400);

  // Only a token request needs the student's session. Vercel's own "upload completed" callback carries a signed payload instead.
  const student = body.type === "blob.generate-client-token" ? await getApiStudent() : null;
  if (body.type === "blob.generate-client-token" && !student) return unauthorized();

  const env = getEnv();
  try {
    const json = await handleUpload({
      body,
      request: req,
      token: env.BLOB_READ_WRITE_TOKEN,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const intent = student && clientPayload ? await getLiveIntent(student.userId, clientPayload) : null;
        if (!intent || intent.storageKey !== pathname) throw new Error("upload not authorized");
        return {
          allowedContentTypes: ["image/png", "image/jpeg"],
          maximumSizeInBytes: env.RECEIPT_MAX_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
        };
      },
    });
    return NextResponse.json(json, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("This upload is not allowed. Please select the receipt again.", 400);
  }
}
