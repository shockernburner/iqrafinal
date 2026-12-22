import { Router, type IRouter } from "express";
import { GetSharedAnswerParams, GetSharedAnswerResponse } from "@workspace/api-zod";
import { loadSharedAnswer } from "../lib/shared-answers";

const router: IRouter = Router();

// Open to anyone with the link, signed in or not.
router.get("/shared/:shareId", async (req, res) => {
  const params = GetSharedAnswerParams.parse(req.params);
  const shared = await loadSharedAnswer(params.shareId);
  if (!shared) {
    res.status(404).json({ error: "This shared answer is not available." });
    return;
  }
  res.json(GetSharedAnswerResponse.parse(shared));
});

export default router;
