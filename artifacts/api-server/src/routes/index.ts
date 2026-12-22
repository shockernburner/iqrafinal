import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import chatRouter from "./chat";
import chatsRouter from "./chats";
import adminRouter from "./admin";
import donateRouter from "./donate";
import billingRouter from "./billing";
import contentRouter from "./content";
import voiceRouter from "./voice";
import sharedRouter from "./shared";
import reportsRouter from "./reports";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(chatRouter);
router.use("/chats", chatsRouter);
router.use("/admin", adminRouter);
router.use(donateRouter);
router.use(billingRouter);
router.use(contentRouter);
router.use(voiceRouter);
router.use(sharedRouter);
router.use(reportsRouter);

export default router;
