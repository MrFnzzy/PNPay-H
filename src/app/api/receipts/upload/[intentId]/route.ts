import { z } from "zod";
import { getApiStudent, jsonError, sameOrigin, unauthorized } from "@/lib/auth/api";
import { getEnv } from "@/lib/env";
import { getLiveIntent } from "@/lib/payments/submit";
import { detectImage } from "@/lib/payments/receipt-file";
import { getReceiptStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TOO_LARGE = (maxBytes: number) => jsonError(`The receipt is too large. The limit is ${Math.floor(maxBytes / 1024 / 1024)} MB.`, 413);

/** Reads the request body but gives up as soon as it grows past the limit (Content-Length can be missing or wrong). */
async function readLimited(req: Request, maxBytes: number): Promise<Buffer | null> {
  if (!req.body) return Buffer.alloc(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, total);
}

/**
 * Step 2 (server-side storage modes: postgres / local / memory): the browser PUTs the raw file here.
 * The intent must belong to the signed-in student and still be live. The file type is decided from the bytes.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ intentId: string }> }) {
  if (!sameOrigin(req)) return jsonError("Cross-origin requests are not allowed.", 403);
  const student = await getApiStudent();
  if (!student) return unauthorized();

  const { intentId } = await params;
  if (!z.string().uuid().safeParse(intentId).success) return jsonError("Your upload session expired. Please select the receipt again.", 409);
  const intent = await getLiveIntent(student.userId, intentId);
  if (!intent) return jsonError("Your upload session expired. Please select the receipt again.", 409);

  const maxBytes = getEnv().RECEIPT_MAX_BYTES;
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return TOO_LARGE(maxBytes);
  const bytes = await readLimited(req, maxBytes);
  if (!bytes) return TOO_LARGE(maxBytes);

  const detected = detectImage(bytes);
  if (!detected) return jsonError("The receipt must be a PNG or JPEG image.", 415);

  try {
    await getReceiptStorage().put(intent.storageKey, bytes, detected.mime);
  } catch (err) {
    console.error("[pnpay] receipt storage write failed:", err instanceof Error ? err.name : "unknown");
    return jsonError("We could not store your receipt right now. Please try again.", 503);
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
