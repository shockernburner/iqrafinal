import { Router, type IRouter } from "express";
import { ReportAnswerBody, ReportAnswerResponse } from "@workspace/api-zod";
import { attachUser } from "../lib/auth";
import { reportAnswer } from "../lib/answer-reports";

const router: IRouter = Router();

// Signed in or not: visitors can report the answers they got without an account.
router.post("/answers/report", attachUser, async (req, res) => {
  const parsed = ReportAnswerBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Please choose a reason." });
    return;
  }
  const { messageId, question, answer, reason, note } = parsed.data;
  if (!messageId && !answer) {
    res.status(400).json({ error: "There is no answer to report." });
    return;
  }
  const saved = await reportAnswer({ userId: req.user?.id ?? null, messageId, question, answer, reason, note });
  if (!saved) {
    res.status(404).json({ error: "This answer could not be found." });
    return;
  }
  res.json(ReportAnswerResponse.parse({ ok: true }));
});

export default router;
