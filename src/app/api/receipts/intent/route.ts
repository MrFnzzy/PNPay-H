import { NextResponse } from "next/server";
import { z } from "zod";
import { getApiStudent, jsonError, sameOrigin, unauthorized } from "@/lib/auth/api";
import { getEnv } from "@/lib/env";
import { GENERIC_ERROR, UserFacingError } from "@/lib/errors";
import { createUploadIntent } from "@/lib/payments/submit";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ obligationId: z.string().uuid() });

/**
 * Step 1 of a receipt submission: the signed-in student asks to upload ONE receipt for ONE of their own
 * installments. The student comes only from the session cookie; the installment must belong to them.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return jsonError("Cross-origin requests are not allowed.", 403);
  const student = await getApiStudent();
  if (!student) return unauthorized();

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("Select an installment.", 422);

  try {
    const intent = await createUploadIntent(student.userId, parsed.data.obligationId);
    return NextResponse.json(
      {
        intentId: intent.intentId,
        storageKey: intent.storageKey,
        expiresAt: intent.expiresAt.toISOString(),
        maxBytes: intent.maxBytes,
        // "blob": the browser uploads straight to Vercel Blob. "server": it PUTs the file to /api/receipts/upload/<intentId>.
        mode: getEnv().RECEIPT_STORAGE === "vercel-blob" ? "blob" : "server",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof UserFacingError) return jsonError(err.message, err.status);
    console.error("[pnpay] upload intent failed:", err instanceof Error ? err.name : "unknown");
    return jsonError(GENERIC_ERROR, 500);
  }
}
