import { serve } from "@hono/node-server";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createApp } from "./app";
import { openDb } from "./db";

const dataDir = process.env.DATA_DIR ?? "data";
const uploadDir = join(dataDir, "uploads");
mkdirSync(uploadDir, { recursive: true });

const app = createApp({ db: openDb(join(dataDir, "tracker.db")), uploadDir });

// Loopback only: the app has no auth.
serve({ fetch: app.fetch, hostname: "127.0.0.1", port: Number(process.env.PORT ?? 3000) }, (info) =>
  console.log(`http://127.0.0.1:${info.port}`),
);
