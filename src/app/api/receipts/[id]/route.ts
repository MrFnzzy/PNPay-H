import { z } from "zod";
import { getReceiptForAdmin } from "@/lib/admin/review";
import { jsonError, unauthorized } from "@/lib/auth/api";
import { getCurrentUser } from "@/lib/auth/session";
import { getOwnedReceipt } from "@/lib/payments/queries";
import { getReceiptStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

const notFound = () => jsonError("That receipt was not found.", 404);

/**
 * Serves a receipt image. The file is never public: a student can open only their own receipts,
 * and the administrator can open any. Other students (and anyone not signed in) get nothing.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return unauthorized();

  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return notFound();

  // Same answer (404) whether the receipt does not exist or belongs to someone else.
  const meta = user.role === "admin" ? await getReceiptForAdmin(id) : user.role === "student" ? await getOwnedReceipt(user.userId, id) : null;
  if (!meta) return notFound();

  let bytes: Buffer | null;
  try {
    bytes = await getReceiptStorage().read(meta.key);
  } catch (err) {
    console.error("[pnpay] receipt read failed:", err instanceof Error ? err.name : "unknown");
    return jsonError("The receipt could not be loaded right now. Please try again.", 503);
  }
  if (!bytes) return notFound();

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": meta.mime,
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
