import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { cors } from "hono/cors";
import { reviewRouter } from "./routes/review.js";
import { config } from "@reviewer/core";

export { reviewRouter };

const app = new Hono();

app.use("/api/*", cors({ origin: config.server.corsOrigins }));
app.route("/", reviewRouter);

app.get("/health", (c) => c.json({ status: "ok" }));

const port = config.server.port;
console.log(`Reviewer API server starting on port ${port}`);
serve({ fetch: app.fetch, port });
