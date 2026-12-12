import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/auth/session";
import { getReceiptStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'",
  "Content-Disposition": "inline",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

const status = (code: number, error: string) => Response.json({ error }, { status: code, headers: { "Cache-Control": "no-store" } });

/**
 * The ONLY way a receipt image is served. A student may read their own receipts; the administrator may read any.
 * Anything else answers 404 (same answer as "does not exist"). No public or signed URL is ever produced.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ submissionId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return status(401, "Please sign in.");

  const { submissionId } = await ctx.params;
  if (!z.string().uuid().safeParse(submissionId).success) return status(404, "Receipt not found.");

  const sub = schema.paymentSubmissions;
  const where = user.role === "admin" ? eq(sub.submissionId, submissionId) : and(eq(sub.submissionId, submissionId), eq(sub.studentId, user.userId));
  const [row] = await getDb().select({ key: sub.receiptKey, mime: sub.receiptMime }).from(sub).where(where);
  if (!row) return status(404, "Receipt not found.");

  try {
    const bytes = await getReceiptStorage().read(row.key);
    if (!bytes) return status(404, "Receipt not found.");
    const type = row.mime === "image/png" ? "image/png" : "image/jpeg";
    return new Response(new Uint8Array(bytes), { status: 200, headers: { ...PRIVATE_HEADERS, "Content-Type": type, "Content-Length": String(bytes.length) } });
  } catch (err) {
    console.error("[pnpay] receipt read failed:", err instanceof Error ? err.name : "unknown");
    return status(503, "The receipt could not be loaded right now. Please try again.");
  }
}
