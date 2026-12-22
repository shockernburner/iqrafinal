import { pool } from "@workspace/db";

export type OAuthProvider = "google" | "apple";

export type OAuthUserRow = {
  id: string;
  email: string;
  name: string | null;
  role: "user" | "admin";
  is_active: boolean;
  legal_accepted_version: string | null;
};

const USER_COLUMNS = "u.id, u.email, u.name, u.role, u.is_active, u.legal_accepted_version";

// Finds the user for a Google or Apple sign-in. Accounts are matched by the
// provider's subject ID first, then linked by the provider-verified email so an
// existing email/password user can also sign in this way. New users get no
// password (password_hash stays NULL). `email` must already be verified by the
// provider and lower-cased; it may be null only when the subject is already
// linked (Apple can leave the email out).
export async function findOrCreateOAuthUser(input: {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string | null;
  name: string;
  image: string | null;
}): Promise<{ user: OAuthUserRow | undefined; isNewUser: boolean }> {
  const { provider, providerAccountId, email, name, image } = input;
  let isNewUser = false;
  let user: OAuthUserRow | undefined;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const linked = await client.query<OAuthUserRow>(
      `SELECT ${USER_COLUMNS} FROM accounts a JOIN users u ON u.id = a."userId"
       WHERE a.provider = $1 AND a."providerAccountId" = $2`,
      [provider, providerAccountId],
    );
    user = linked.rows[0];

    if (!user && email) {
      const existing = await client.query<OAuthUserRow>(
        `SELECT ${USER_COLUMNS} FROM users u WHERE u.email = $1 FOR UPDATE`,
        [email],
      );
      user = existing.rows[0];

      if (!user) {
        const inserted = await client.query<OAuthUserRow>(
          `INSERT INTO users AS u (email, name, image, "emailVerified", role)
           VALUES ($1, $2, $3, now(), 'user')
           ON CONFLICT (email) DO NOTHING
           RETURNING ${USER_COLUMNS}`,
          [email, name, image],
        );
        user = inserted.rows[0];
        if (!user) {
          // Lost a race with a concurrent registration for the same email.
          const retry = await client.query<OAuthUserRow>(
            `SELECT ${USER_COLUMNS} FROM users u WHERE u.email = $1`,
            [email],
          );
          user = retry.rows[0];
        } else {
          isNewUser = true;
        }
      } else {
        // The provider has verified ownership of this email, so mark it verified.
        await client.query(
          `UPDATE users SET "emailVerified" = COALESCE("emailVerified", now()),
             image = COALESCE(image, $2), updated_at = now() WHERE id = $1`,
          [user.id, image],
        );
      }

      if (user) {
        await client.query(
          `INSERT INTO accounts ("userId", type, provider, "providerAccountId")
           VALUES ($1, 'oidc', $2, $3)
           ON CONFLICT (provider, "providerAccountId") DO NOTHING`,
          [user.id, provider, providerAccountId],
        );
        await client.query(
          `INSERT INTO audit_log (action, entity_type, entity_id, metadata)
           VALUES ($1, 'user', $2, $3::jsonb)`,
          [
            isNewUser ? "user_registered" : `${provider}_account_linked`,
            email,
            JSON.stringify({ source: provider }),
          ],
        );
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  return { user, isNewUser };
}
