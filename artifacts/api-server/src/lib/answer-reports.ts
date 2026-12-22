import { pool } from "@workspace/db";
import { logger } from "./logger";
import { sendAnswerReportEmail } from "./email";

/**
 * "Report" under an answer. Google Play requires apps whose main feature is an
 * AI chatbot to let people report offensive answers without leaving the app.
 * Each report is stored in answer_reports and emailed to the team
 * (ANSWER_REPORTS_EMAIL, default contact@iqra.live).
 *
 * A signed-in user reports a saved answer by its id, and only one of their own.
 * A visitor's answer is not saved, so the app sends its text.
 */

export type ReportReason = "offensive" | "incorrect" | "harmful" | "other";

export async function reportAnswer(report: {
  userId: string | null;
  messageId?: string;
  question?: string;
  answer?: string;
  reason: ReportReason;
  note?: string;
}): Promise<boolean> {
  let question = report.question?.trim() || null;
  let answer = report.answer?.trim() || "";
  let messageId: string | null = null;

  if (report.messageId) {
    if (!report.userId) return false;
    const { rows } = await pool.query<{ id: string; answer: string; question: string | null }>(
      `SELECT m.id, m.content AS answer,
              (SELECT q.content FROM chat_messages q
                WHERE q.thread_id = m.thread_id AND q.role = 'user' AND q.created_at <= m.created_at
                ORDER BY q.created_at DESC LIMIT 1) AS question
         FROM chat_messages m JOIN chat_threads t ON t.id = m.thread_id
        WHERE m.id = $1 AND m.role = 'assistant' AND t.user_id = $2`,
      [report.messageId, report.userId],
    );
    const row = rows[0];
    if (!row) return false;
    messageId = row.id;
    answer = row.answer;
    question = row.question;
  }
  if (!answer) return false;

  const note = report.note?.trim() || null;
  await pool.query(
    `INSERT INTO answer_reports (user_id, message_id, reason, note, question, answer) VALUES ($1, $2, $3, $4, $5, $6)`,
    [report.userId, messageId, report.reason, note, question, answer],
  );
  logger.info({ reason: report.reason, signedIn: !!report.userId }, "Answer reported");
  void sendAnswerReportEmail({ reason: report.reason, note, question, answer, signedIn: !!report.userId }).catch((err) =>
    logger.error({ err }, "Could not email an answer report"),
  );
  return true;
}
