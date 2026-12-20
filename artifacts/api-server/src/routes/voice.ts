import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { SendVoiceTurnResponse } from "@workspace/api-zod";
import { requireUser, attachUser, requireLegalAccepted } from "../lib/auth";
import { AttachmentError, MAX_ATTACHMENT_BYTES, readAttachment, type Attachment } from "../lib/attachments";
import { generateIqraChatResponse } from "../lib/chat";
import { DeadlineExceededError, withAbortDeadline } from "../lib/deadline";
import { giveBackAttachmentCredits, takeAttachmentCredits } from "../lib/entitlements";
import {
  CALL_LANGUAGES,
  MAX_RECORDING_SECONDS,
  readWav,
  SpeechError,
  speechConfigured,
  synthesize,
  transcribe,
} from "../lib/google-speech";
import { logger } from "../lib/logger";
import { chargeTurn, openCall } from "../lib/voice-billing";

/**
 * One turn of a voice call: the user's recording (and optionally a file) in,
 * IQRA's answer as text and speech out. Audio and files stay in memory for the
 * request only; nothing of them is stored.
 */
const router: IRouter = Router();
const turnTimeoutMs = Number(process.env.VOICE_TURN_TIMEOUT_MS ?? 110_000);
const MAX_SPOKEN_CHARS = 1200;

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 2 } });

function receive(req: Request, res: Response, next: NextFunction) {
  upload.fields([
    { name: "audio", maxCount: 1 },
    { name: "file", maxCount: 1 },
  ])(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "Files can be up to 20 MB and 50 pages." });
    } else if (err) {
      res.status(400).json({ error: "The recording could not be received." });
    } else {
      next();
    }
  });
}

/** Cuts long spoken text at a sentence end, so a reply plays in under a minute or so. */
function trimForSpeech(text: string): string {
  if (text.length <= MAX_SPOKEN_CHARS) return text;
  const cut = text.slice(0, MAX_SPOKEN_CHARS);
  const end = Math.max(...[". ", "? ", "! ", "؟ ", "۔ ", "। "].map((stop) => cut.lastIndexOf(stop)));
  return end > MAX_SPOKEN_CHARS / 2 ? cut.slice(0, end + 1) : cut;
}

router.post("/voice/turn", attachUser, requireUser, requireLegalAccepted, receive, async (req, res) => {
  if (!speechConfigured()) {
    res.status(501).json({ error: "Voice calls are not set up yet." });
    return;
  }
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const audio = files?.["audio"]?.[0];
  const attached = files?.["file"]?.[0];
  const language = (CALL_LANGUAGES as readonly string[]).includes(req.body?.language) ? (req.body.language as string) : "en-US";
  const callIdInput = typeof req.body?.callId === "string" && /^[0-9a-f-]{36}$/i.test(req.body.callId) ? req.body.callId : null;
  if (!audio) {
    res.status(400).json({ error: "A recording is required." });
    return;
  }

  const user = req.user!;
  let wav: ReturnType<typeof readWav>;
  let attachment: Attachment | undefined;
  try {
    wav = readWav(audio.buffer);
    if (wav.seconds > MAX_RECORDING_SECONDS + 1) {
      res.status(400).json({ error: "Please keep each question under a minute." });
      return;
    }
    if (attached) attachment = await readAttachment(attached);
  } catch (err) {
    if (err instanceof SpeechError || err instanceof AttachmentError) {
      res.status(400).json({ error: err.message });
      return;
    }
    throw err;
  }

  const call = await openCall(user, callIdInput);
  if (!call.ok) {
    res.status(call.status).json({ error: call.error, code: call.code });
    return;
  }
  // The question is paid with voice minutes; a file also needs its attachment credits.
  let attachmentCredits = 0;
  if (attachment) {
    const charged = await takeAttachmentCredits(user, attachment);
    if (!charged.ok) {
      res.status(charged.status).json({ error: charged.error, code: charged.code });
      return;
    }
    attachmentCredits = charged.credits;
  }

  try {
    const turn = await withAbortDeadline(async (signal) => {
      const heard = await transcribe(audio.buffer, wav.sampleRate, language, signal);
      if (!heard.transcript) return null;
      const answer = await generateIqraChatResponse(heard.transcript, signal, "sonnet", attachment, true);
      const reply = await synthesize(trimForSpeech(answer.spokenText ?? ""), heard.languageCode, signal);
      return { heard, answer, reply };
    }, turnTimeoutMs);

    if (!turn) {
      await giveBackAttachmentCredits(user.id, attachmentCredits, attachment?.sha256);
      res.status(422).json({ error: "IQRA didn't catch that. Please try again.", code: "not_heard" });
      return;
    }
    const billed = await chargeTurn(user, call.callId, wav.seconds + turn.reply.seconds);
    logger.info(
      { askedSeconds: Math.round(wav.seconds), replySeconds: Math.round(turn.reply.seconds), callMinutes: billed.callMinutes },
      "Voice turn answered",
    );
    res.json(
      SendVoiceTurnResponse.parse({
        callId: call.callId,
        transcript: turn.heard.transcript,
        answer: turn.answer,
        replyAudio: turn.reply.wav.toString("base64"),
        minutesLeft: billed.minutesLeft,
        callMinutes: billed.callMinutes,
      }),
    );
  } catch (err) {
    // A failed turn isn't charged.
    await giveBackAttachmentCredits(user.id, attachmentCredits, attachment?.sha256).catch(() => undefined);
    logger.error({ err }, "Voice turn failed");
    const timedOut = err instanceof DeadlineExceededError;
    res.status(timedOut ? 504 : 502).json({
      error: timedOut ? "IQRA took too long to answer. Please ask again." : "IQRA could not answer that. Please ask again.",
    });
  }
});

export default router;
