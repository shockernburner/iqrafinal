import { createHash, randomBytes } from "node:crypto";
import { pool } from "@workspace/db";
import { creditBalance } from "./entitlements";

type Balance = "questions" | "attachments" | "voice";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The recipient's email as stored on accounts (lower case, no spaces around it). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Records a paid gift once per Checkout session. A recipient who already has an
 * account gets the credits now; otherwise the gift waits for the one-time code
 * returned here, which goes only into the gift email (we keep its hash).
 * Returns null when this session was already fulfilled and its gift email sent.
 */
export async function fulfilGift(gift: {
  sessionId: string;
  buyerUserId: string;
  product: string;
  credits: number;
  amountUsdCents: number;
  balance: Balance;
  recipientEmail: string;
  recipientName: string | null;
}): Promise<{ recipientHasAccount: boolean; token: string | null } | null> {
  const recipientEmail = normalizeEmail(gift.recipientEmail);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO purchases (session_id, user_id, product, amount_usd_cents) VALUES ($1, $2, $3, $4)
       ON CONFLICT (session_id) DO NOTHING`,
      [gift.sessionId, gift.buyerUserId, gift.product, gift.amountUsdCents],
    );
    if ((inserted.rowCount ?? 0) === 0) {
      // Already fulfilled. If the gift email wasn't sent, send it now with a fresh code:
      // the old one only ever reached our database, as a hash.
      const pending = await client.query<{ claimed_at: Date | null }>(
        `SELECT claimed_at FROM pack_gifts WHERE session_id = $1 AND email_sent_at IS NULL FOR UPDATE`,
        [gift.sessionId],
      );
      const row = pending.rows[0];
      if (!row) {
        await client.query("ROLLBACK");
        return null;
      }
      const token = row.claimed_at ? null : randomBytes(32).toString("base64url");
      if (token) await client.query(`UPDATE pack_gifts SET token_hash = $2 WHERE session_id = $1`, [gift.sessionId, hashToken(token)]);
      await client.query("COMMIT");
      return { recipientHasAccount: row.claimed_at !== null, token };
    }
    const recipient = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE email = $1 AND is_active`,
      [recipientEmail],
    );
    const recipientId = recipient.rows[0]?.id ?? null;
    const token = recipientId ? null : randomBytes(32).toString("base64url");
    if (recipientId) await creditBalance(client, recipientId, gift.balance, gift.credits);
    await client.query(
      `INSERT INTO pack_gifts
         (session_id, buyer_user_id, recipient_email, recipient_name, product, credits, balance, token_hash, recipient_user_id, claimed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9::uuid IS NULL THEN NULL ELSE now() END)`,
      [
        gift.sessionId,
        gift.buyerUserId,
        recipientEmail,
        gift.recipientName,
        gift.product,
        gift.credits,
        gift.balance,
        token ? hashToken(token) : null,
        recipientId,
      ],
    );
    await client.query("COMMIT");
    return { recipientHasAccount: recipientId !== null, token };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** The gift email went out: a later delivery of the same Stripe event does nothing. */
export async function markGiftEmailSent(sessionId: string): Promise<void> {
  await pool.query(`UPDATE pack_gifts SET email_sent_at = now() WHERE session_id = $1`, [sessionId]);
}

/**
 * Adds a waiting gift to the signed-in user, with the code from the gift email.
 * The code works once. Returns null when no unclaimed gift has this code.
 */
export async function claimGift(
  userId: string,
  token: string,
): Promise<{ product: string; fromName: string } | null> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query<{ id: string; product: string; credits: number; balance: Balance; from_name: string }>(
      `SELECT g.id, g.product, g.credits, g.balance, COALESCE(NULLIF(trim(u.name), ''), u.email, 'Someone') AS from_name
         FROM pack_gifts g LEFT JOIN users u ON u.id = g.buyer_user_id
        WHERE g.token_hash = $1 AND g.claimed_at IS NULL
        FOR UPDATE OF g`,
      [hashToken(token)],
    );
    const gift = found.rows[0];
    if (!gift) {
      await client.query("ROLLBACK");
      return null;
    }
    await creditBalance(client, userId, gift.balance, gift.credits);
    await client.query(
      `UPDATE pack_gifts SET recipient_user_id = $2, claimed_at = now(), token_hash = NULL WHERE id = $1`,
      [gift.id, userId],
    );
    await client.query("COMMIT");
    return { product: gift.product, fromName: gift.from_name };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
