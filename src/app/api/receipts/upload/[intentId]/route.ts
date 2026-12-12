import { z } from "zod";
import { getApiStudent, jsonError, sameOrigin, unauthorized } from "@/lib/auth/api";
import { getEnv } from "@/lib/env";
import { GENERIC_ERROR } from "@/lib/errors";
import { detectImage } from "@/lib/payments/receipt-file";
import { getLiveIntent } from "@/lib/payments/submit";
import { getReceiptStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/**
 * Step 2 (server mode, used when RECEIPT_STORAGE is not vercel-blob): the browser PUTs the raw image bytes.
 * The student comes only from the session; the intent must be theirs, unused and unexpired.
 * The file type is decided from the bytes, never from the filename or declared type.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ intentId: string }> }) {
  if (!sameOrigin(req)) return jsonError("Cross-origin requests are not allowed.", 403);
  const student = await getApiStudent();
  if (!student) return unauthorized();

  const { intentId } = await ctx.params;
  if (!z.string().uuid().safeParse(intentId).success) return jsonError("Your upload session expired. Please select the receipt again.", 404);
  const intent = await getLiveIntent(student.userId, intentId);
  if (!intent) return jsonError("Your upload session expired. Please select the receipt again.", 404);

  const maxBytes = getEnv().RECEIPT_MAX_BYTES;
  const tooLarge = () => jsonError(`The receipt is too large. The limit is ${Math.floor(maxBytes / 1024 / 1024)} MB.`, 413);
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return tooLarge();

  try {
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length > maxBytes) return tooLarge();
    const detected = detectImage(bytes);
    if (!detected) return jsonError("The receipt must be a PNG or JPEG image.", 415);

    const storage = getReceiptStorage();
    if ((await storage.size(intent.storageKey)) !== null) return jsonError("This upload was already received.", 409);
    await storage.put(intent.storageKey, bytes, detected.mime);
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[pnpay] receipt upload failed:", err instanceof Error ? err.name : "unknown");
    return jsonError(GENERIC_ERROR, 500);
  }
}
