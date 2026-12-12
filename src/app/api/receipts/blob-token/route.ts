import { NextResponse } from "next/server";
import { handleUpload } from "@vercel/blob/client";
import { getApiStudent, jsonError, sameOrigin, unauthorized } from "@/lib/auth/api";
import { getEnv } from "@/lib/env";
import { getLiveIntent } from "@/lib/payments/submit";

export const dynamic = "force-dynamic";

/**
 * Vercel Blob mode only: issues a short-lived client token so the browser can upload straight to the private store.
 * The token is limited to the exact server-generated key of a live intent owned by the signed-in student,
 * to PNG/JPEG, and to the configured size limit. Not used when RECEIPT_STORAGE=postgres.
 */
export async function POST(req: Request) {
  if (getEnv().RECEIPT_STORAGE !== "vercel-blob") return jsonError("Not available.", 404);
  if (!sameOrigin(req)) return jsonError("Cross-origin requests are not allowed.", 403);
  const student = await getApiStudent();
  if (!student) return unauthorized();

  try {
    const options: any = {
      body: await req.json(),
      request: req,
      onBeforeGenerateToken: async (pathname: string, clientPayload: string | null) => {
        const intent = clientPayload ? await getLiveIntent(student.userId, clientPayload) : null;
        if (!intent || intent.storageKey !== pathname) throw new Error("Upload not authorized.");
        return {
          allowedContentTypes: ["image/png", "image/jpeg"],
          maximumSizeInBytes: getEnv().RECEIPT_MAX_BYTES,
          addRandomSuffix: false,
          allowOverwrite: false,
          cacheControlMaxAge: 60,
          tokenPayload: JSON.stringify({ intentId: intent.intentId }),
        };
      },
      onUploadCompleted: async () => {},
    };
    const json = await handleUpload(options);
    return NextResponse.json(json, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return jsonError("Could not start the upload.", 400);
  }
}
