import { Hono } from "hono";
import type { DatabaseSync } from "node:sqlite";
import { Layout } from "./layout";

export type AppDeps = {
  db: DatabaseSync;
  /** Where uploaded files are kept. */
  uploadDir: string;
};

/** The whole app, without a port: tests call `app.request()` on it. */
export const createApp = (_deps: AppDeps) => {
  const app = new Hono();

  app.get("/", (c) =>
    c.html(
      <Layout title="Tracker">
        <h1>Projects</h1>
        <p>No projects yet.</p>
      </Layout>,
    ),
  );

  return app;
};
