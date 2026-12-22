import { randomUUID } from "node:crypto";
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import {
  GetChatJobParams,
  GetChatJobResponse,
  GetGuestQuestionsResponse,
  SendGuestChatBody,
  SendGuestChatResponse,
  SendChatBody,
  SendChatResponse,
  SendChatWithFileResponse,
  StartChatJobBody,
  StartChatJobResponse,
} from "@workspace/api-zod";
import { attachUser, requireUser, requireLegalAccepted } from "../lib/auth";
import { generateIqraChatResponse, type ChatApiPayload } from "../lib/chat";
import { recordQuestionCost, refundQuestion, takeQuestion, type AttachmentCharge, type Grant } from "../lib/entitlements";
import { AttachmentError, MAX_ATTACHMENT_BYTES, readAttachment, type Attachment } from "../lib/attachments";
import { ChatJobStore } from "../lib/chat-job-store";
import { DeadlineExceededError, withAbortDeadline } from "../lib/deadline";
import { logger } from "../lib/logger";
import { trackCost } from "../lib/iqra-llm";
import { getClientIp } from "../lib/geo";
import {
  GUEST_COOKIE_NAME,
  GUEST_HEADER_NAME,
  GUEST_PROMPT_MAX_CHARS,
  guestLimits,
  guestQuestionsLeft,
  hashIp,
  recordGuestQuestionCost,
  refundGuestQuestion,
  takeGuestQuestion,
} from "../lib/guest-questions";

const router: IRouter = Router();
const chatRequestTimeoutMs = Number(process.env.CHAT_REQUEST_TIMEOUT_MS ?? 90_000);
const asyncJobTtlMs = Number(process.env.CHAT_ASYNC_JOB_TTL_MS ?? 15 * 60_000);
const jobs = new ChatJobStore<ChatApiPayload>({
  maxEntries: Number(process.env.CHAT_ASYNC_MAX_RETAINED_JOBS ?? 500),
  maxActive: Number(process.env.CHAT_ASYNC_MAX_ACTIVE_JOBS ?? 100),
  maxActivePerUser: Number(process.env.CHAT_ASYNC_MAX_ACTIVE_PER_USER ?? 3),
  ttlMs: asyncJobTtlMs,
});

async function generateWithDeadline(prompt: string, grant: Grant, attachment?: Attachment): Promise<ChatApiPayload> {
  const { result, usd } = await trackCost(() =>
    withAbortDeadline((signal) => generateIqraChatResponse(prompt, signal, grant.tier, attachment), chatRequestTimeoutMs),
  );
  recordQuestionCost(grant, usd).catch((err) => logger.error({ err }, "Could not record an answer's cost"));
  return result;
}

/** Uses up one of the user's questions (and a file's attachment credits), or sends 402 and returns null. */
async function takeOrRefuse(req: Request, res: Response, attachment?: AttachmentCharge): Promise<Grant | null> {
  const grant = await takeQuestion(req.user!, attachment);
  if (grant.ok) return grant;
  res.status(grant.status).json({ error: grant.error, code: grant.code });
  return null;
}

/** A failed answer doesn't use up a question. */
function refund(userId: string, grant: Grant) {
  refundQuestion(userId, grant).catch((err) => logger.error({ err }, "Could not give back a question"));
}

router.post("/chat", attachUser, requireUser, requireLegalAccepted, async (req, res) => {
  const body = SendChatBody.parse(req.body);
  const grant = await takeOrRefuse(req, res);
  if (!grant) return;
  try {
    const response = await generateWithDeadline(body.prompt, grant);
    const data = SendChatResponse.parse(response);
    res.json(data);
  } catch (err) {
    refund(req.user!.id, grant);
    logger.error({ err }, "Chat generation failed");
    const timedOut = err instanceof DeadlineExceededError;
    res.status(timedOut ? 504 : 502).json({
      error: timedOut
        ? "The assistant took too long to respond. Please try again."
        : "The assistant could not generate a response. Please try again.",
    });
  }
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The device's ids: the one in local storage (sent as a header) first, then
 * the cookie's, if they differ. Empty for a device that has none yet.
 */
function guestIdsOf(req: Request): string[] {
  const ids = [req.get(GUEST_HEADER_NAME), req.cookies?.[GUEST_COOKIE_NAME]].filter(
    (id): id is string => typeof id === "string" && UUID.test(id),
  ).map((id) => id.toLowerCase());
  return [...new Set(ids)];
}

router.get("/chat/guest", async (req, res) => {
  const guestIds = guestIdsOf(req);
  res.json(
    GetGuestQuestionsResponse.parse({
      left: await guestQuestionsLeft(guestIds),
      limit: guestLimits().questions,
      guestId: guestIds[0] ?? null,
    }),
  );
});

// Visitors who haven't signed up ask a few questions on Haiku.
router.post("/chat/guest", async (req, res) => {
  const parsed = SendGuestChatBody.safeParse(req.body);
  const prompt = parsed.success ? parsed.data.prompt.trim() : "";
  if (!prompt) {
    res.status(400).json({ error: "Please write a question." });
    return;
  }
  if (prompt.length > GUEST_PROMPT_MAX_CHARS) {
    res.status(400).json({ error: `Questions can be up to ${GUEST_PROMPT_MAX_CHARS} characters.` });
    return;
  }
  const guestIds = guestIdsOf(req);
  if (guestIds.length === 0) guestIds.push(randomUUID());
  // The device's id is kept in both the cookie and local storage (the app
  // stores the guestId it gets back), so clearing one of them gives nothing back.
  if (req.cookies?.[GUEST_COOKIE_NAME] !== guestIds[0]) {
    res.cookie(GUEST_COOKIE_NAME, guestIds[0], {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 365 * 24 * 60 * 60 * 1000,
      path: "/",
    });
  }
  const grant = await takeGuestQuestion(guestIds, hashIp(getClientIp(req.headers) ?? req.socket.remoteAddress ?? null));
  if (!grant.ok) {
    res.status(grant.status).json({ error: grant.error, code: grant.code });
    return;
  }
  try {
    const { result, usd } = await trackCost(() =>
      withAbortDeadline((signal) => generateIqraChatResponse(prompt, signal, "haiku"), chatRequestTimeoutMs),
    );
    recordGuestQuestionCost(grant.usageId, usd).catch((err) => logger.error({ err }, "Could not record an answer's cost"));
    res.json(SendGuestChatResponse.parse({ ...result, guestQuestionsLeft: grant.left, guestId: guestIds[0] }));
  } catch (err) {
    refundGuestQuestion(grant.usageId).catch((e) => logger.error({ err: e }, "Could not give back a guest question"));
    logger.error({ err }, "Guest chat generation failed");
    const timedOut = err instanceof DeadlineExceededError;
    res.status(timedOut ? 504 : 502).json({
      error: timedOut
        ? "The assistant took too long to respond. Please try again."
        : "The assistant could not generate a response. Please try again.",
    });
  }
});

// The file stays in memory (never on disk, in the database or in storage) and is
// dropped when the request ends.
const fileUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 } });

function receiveFile(req: Request, res: Response, next: NextFunction) {
  fileUpload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "Files can be up to 20 MB and 50 pages." });
    } else if (err) {
      res.status(400).json({ error: "The file could not be received." });
    } else {
      next();
    }
  });
}

router.post("/chat/with-file", attachUser, requireUser, requireLegalAccepted, receiveFile, async (req, res) => {
  const prompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
  if (!prompt || !req.file) {
    res.status(400).json({ error: "A question and a file are required." });
    return;
  }
  let attachment: Attachment;
  try {
    attachment = await readAttachment(req.file);
  } catch (err) {
    if (!(err instanceof AttachmentError)) throw err;
    res.status(400).json({ error: err.message });
    return;
  }
  const grant = await takeOrRefuse(req, res, attachment);
  if (!grant) return;
  try {
    const response = await generateWithDeadline(prompt, grant, attachment);
    res.json(SendChatWithFileResponse.parse(response));
  } catch (err) {
    refund(req.user!.id, grant);
    logger.error({ err }, "Chat generation with a file failed");
    const timedOut = err instanceof DeadlineExceededError;
    res.status(timedOut ? 504 : 502).json({
      error: timedOut
        ? "The assistant took too long to respond. Please try again."
        : "The assistant could not generate a response. Please try again.",
    });
  }
});

router.post("/chat/async", attachUser, requireUser, requireLegalAccepted, async (req, res) => {
  const body = StartChatJobBody.parse(req.body);
  const taken = await takeOrRefuse(req, res);
  if (!taken) return;
  const jobId = randomUUID();
  const admission = jobs.admit(jobId, req.user!.id);
  if (!admission.ok) {
    refund(req.user!.id, taken);
    res.status(admission.status).json({ error: admission.error });
    return;
  }
  const { job } = admission;

  void (async () => {
    try {
      const response = await generateWithDeadline(body.prompt, taken);
      job.status = "completed";
      job.stage = "Complete";
      job.lastConfidence = response.confidence ?? "medium";
      job.response = response;
    } catch (err) {
      refund(req.user!.id, taken);
      logger.error({ err }, "Async chat generation failed");
      job.status = "failed";
      job.stage = "Failed";
      job.error = "The assistant could not generate a response.";
    } finally {
      jobs.scheduleCleanup(jobId);
    }
  })();

  const data = StartChatJobResponse.parse({
    jobId: job.jobId,
    status: job.status,
    stage: job.stage,
    attempt: job.attempt,
  });
  res.json(data);
});

router.get("/chat/async/:jobId", attachUser, requireUser, requireLegalAccepted, (req, res) => {
  const params = GetChatJobParams.parse(req.params);
  const job = jobs.getForUser(params.jobId, req.user!.id);

  if (!job) {
    res.status(404).json({ error: "Job not found." });
    return;
  }

  const data = GetChatJobResponse.parse({
    jobId: job.jobId,
    status: job.status,
    stage: job.stage,
    attempt: job.attempt,
    lastConfidence: job.lastConfidence ?? null,
    error: job.error ?? null,
    ...(job.response ?? {}),
  });
  res.json(data);
});

export default router;
