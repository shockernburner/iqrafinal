import { pool } from "@workspace/db";
import { PRODUCTS, isProductId } from "./billing";
import { logger } from "./logger";

/**
 * Takes back the credits of one refunded store purchase (Google Play or the App Store),
 * once, by its `purchases.session_id`. Returns true if it did.
 */
export async function voidPurchase(sessionId: string): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ user_id: string | null; product: string }>(
      `UPDATE purchases SET voided_at = now()
        WHERE session_id = $1 AND voided_at IS NULL
        RETURNING user_id, product`,
      [sessionId],
    );
    const row = rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return false;
    }
    if (row.user_id && isProductId(row.product)) {
      const pack = PRODUCTS[row.product];
      const column = pack.balance === "attachments" ? "attachment_credits" : pack.balance === "voice" ? "voice_minutes" : "pack_credits";
      // Credits already used can't be taken back: the balance stops at zero.
      await client.query(
        `UPDATE user_entitlements SET ${column} = GREATEST(${column} - $2, 0), updated_at = now() WHERE user_id = $1`,
        [row.user_id, pack.credits],
      );
    }
    await client.query("COMMIT");
    logger.info({ userId: row.user_id, product: row.product, sessionId: sessionId.split(":")[0] }, "Store purchase refunded: credits taken back");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
