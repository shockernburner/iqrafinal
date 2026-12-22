import { randomBytes } from "node:crypto";
import { pool } from "@workspace/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Shares one of the user's own answers and returns its share id, the same one
 * each time the answer is shared. Null when the chat isn't the user's or the
 * message isn't an answer in it.
 */
export async function shareAnswer(userId: string, threadId: string, messageId: string): Promise<string | null> {
  if (!UUID.test(threadId) || !UUID.test(messageId)) return null;
  const owned = await pool.query(
    `SELECT m.id FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
     WHERE m.id = $1 AND m.thread_id = $2 AND t.user_id = $3 AND m.role = 'assistant'`,
    [messageId, threadId, userId],
  );
  if (!owned.rows[0]) return null;
  const result = await pool.query<{ id: string }>(
    `INSERT INTO shared_answers (id, message_id) VALUES ($1, $2)
     ON CONFLICT (message_id) DO UPDATE SET message_id = EXCLUDED.message_id
     RETURNING id`,
    [randomBytes(12).toString("base64url"), messageId],
  );
  return result.rows[0]!.id;
}

export type SharedAnswer = {
  question: string;
  answer: string;
  confidence: "high" | "medium" | "low" | null;
  sharedAt: string;
};

/** The shared answer and its question, or null when nothing is shared under this id. */
export async function loadSharedAnswer(shareId: string): Promise<SharedAnswer | null> {
  const result = await pool.query<{
    answer: string;
    response_payload: Record<string, unknown> | null;
    question: string | null;
    shared_at: Date;
  }>(
    `SELECT a.content AS answer, a.response_payload, s.created_at AS shared_at,
       COALESCE(
         (SELECT q.content FROM chat_messages q
           WHERE q.thread_id = a.thread_id AND q.turn_id = a.turn_id AND q.role = 'user'),
         (SELECT q.content FROM chat_messages q
           WHERE q.thread_id = a.thread_id AND q.role = 'user' AND q.created_at <= a.created_at
           ORDER BY q.created_at DESC, q.id DESC LIMIT 1)
       ) AS question
     FROM shared_answers s JOIN chat_messages a ON a.id = s.message_id
     WHERE s.id = $1`,
    [shareId],
  );
  const row = result.rows[0];
  if (!row) return null;
  const confidence = row.response_payload?.confidence;
  return {
    // The name of an attached file stays private.
    question: (row.question ?? "").replace(/\n\nAttached: [^\n]*$/, ""),
    answer: row.answer,
    confidence: confidence === "high" || confidence === "medium" || confidence === "low" ? confidence : null,
    sharedAt: row.shared_at.toISOString(),
  };
}
