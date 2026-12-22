import { Hono } from "hono";
import type { DatabaseSync } from "node:sqlite";
import { Layout } from "./layout";
import { createProject, listProjects, type Project, validateProject } from "./projects";

export type AppDeps = {
  db: DatabaseSync;
  /** Where uploaded files are kept. */
  uploadDir: string;
};

type HomePageProps = {
  projects: Project[];
  error?: string;
  values?: { name: string; key: string };
};

const HomePage = ({ projects, error, values }: HomePageProps) => (
  <Layout title="Tracker">
    <h1>Projects</h1>
    {error ? <p role="alert">{error}</p> : null}
    {projects.length === 0 ? (
      <p>No projects yet.</p>
    ) : (
      <ul>
        {projects.map((p) => (
          <li>
            {p.name} ({p.key})
          </li>
        ))}
      </ul>
    )}
    <form method="post" action="/projects">
      <label>
        Name <input name="name" value={values?.name ?? ""} />
      </label>
      <label>
        Key <input name="key" value={values?.key ?? ""} />
      </label>
      <button type="submit">Create project</button>
    </form>
  </Layout>
);

/** The whole app, without a port: tests call `app.request()` on it. */
export const createApp = (deps: AppDeps) => {
  const app = new Hono();

  app.get("/", (c) => c.html(<HomePage projects={listProjects(deps.db)} />));

  app.post("/projects", async (c) => {
    const body = await c.req.parseBody();
    const name = String(body.name ?? "").trim();
    const key = String(body.key ?? "").trim();
    const error = validateProject(deps.db, { name, key });
    if (error) {
      return c.html(
        <HomePage projects={listProjects(deps.db)} error={error} values={{ name, key }} />,
        400,
      );
    }
    createProject(deps.db, { name, key });
    return c.redirect("/", 303);
  });

  return app;
};
