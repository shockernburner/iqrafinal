import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import stripeWebhookRouter from "./routes/stripe-webhook";
import { logger } from "./lib/logger";
import { assetLinks } from "./lib/asset-links";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors({ origin: true, credentials: true }));

// Stripe webhook needs the raw request body for signature verification, so it
// must be mounted before the global JSON body parser, and scoped to only its
// own path so other routes still get parsed JSON bodies.
app.use("/api/stripe/webhook", express.raw({ type: "application/json" }), stripeWebhookRouter);

// Links the Android app to iqra.live (see lib/asset-links.ts). Replit sends
// /.well-known to this server (artifact.toml), outside /api.
app.get("/.well-known/assetlinks.json", (_req, res) => {
  res.set("Cache-Control", "public, max-age=3600").json(assetLinks());
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/api", router);

export default app;
