import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { csrf } from "hono/csrf";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import {
  type Attachment,
  contentDisposition,
  getAttachment,
  listAttachments,
  MAX_ATTACHMENT_BYTES,
  storeAttachment,
  TOO_LARGE_MESSAGE,
  validateAttachment,
} from "./attachments";
import { Layout } from "./layout";
import {
  changeProjectKey,
  countProjectContents,
  createProject,
  deleteProject,
  getProjectByKey,
  listProjects,
  type Project,
  type ProjectWithOpenTickets,
  validateKey,
  validateProject,
} from "./projects";
import {
  createTicket,
  deleteTicket,
  getTicketByRef,
  listTickets,
  PRIORITIES,
  type Priority,
  setTicketPriority,
  setTicketStatus,
  STATUSES,
  type Status,
  type Ticket,
  updateTicket,
  validatePriority,
  validateStatus,
  validateTicket,
} from "./tickets";

export type AppDeps = {
  db: DatabaseSync;
  /** Where uploaded files are kept. */
  uploadDir: string;
};

type HomePageProps = {
  projects: ProjectWithOpenTickets[];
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
            <a href={`/projects/${p.key}`}>
              {p.name} ({p.key})
            </a>{" "}
            {p.openTickets} open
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

type ProjectPageProps = {
  project: Project;
  tickets: Ticket[];
  error?: string;
  values?: { title: string; description: string };
  keyError?: string;
  keyValue?: string;
};

const ProjectPage = ({
  project,
  tickets,
  error,
  values,
  keyError,
  keyValue,
}: ProjectPageProps) => (
  <Layout title={`${project.name} (${project.key})`}>
    <h1>
      {project.name} ({project.key})
    </h1>
    {tickets.length === 0 ? <p>No tickets yet.</p> : null}
    {STATUSES.map((status) => {
      const inStatus = tickets.filter((t) => t.status === status);
      return (
        <section>
          <h2>
            {status} ({inStatus.length})
          </h2>
          <ul>
            {inStatus.map((t) => (
              <li>
                <a href={`/tickets/${t.key}`}>{t.key}</a> {t.title}
                {t.priority ? <> <span>{t.priority}</span></> : null}
              </li>
            ))}
          </ul>
        </section>
      );
    })}
    {error ? <p role="alert">{error}</p> : null}
    <form method="post" action={`/projects/${project.key}/tickets`}>
      <label>
        Title <input name="title" value={values?.title ?? ""} />
      </label>
      <label>
        Description <textarea name="description">{values?.description ?? ""}</textarea>
      </label>
      <button type="submit">Create ticket</button>
    </form>
    {keyError ? <p role="alert">{keyError}</p> : null}
    <form method="post" action={`/projects/${project.key}/key`}>
      <label>
        Key <input name="key" value={keyValue ?? project.key} />
      </label>
      <button type="submit">Change key</button>
    </form>
    <form method="get" action={`/projects/${project.key}/delete`}>
      <button type="submit">Delete project</button>
    </form>
  </Layout>
);

type DeleteProjectPageProps = { project: Project; tickets: number; attachments: number };

const counted = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

const DeleteProjectPage = ({ project, tickets, attachments }: DeleteProjectPageProps) => (
  <Layout title={`Delete ${project.name} (${project.key})?`}>
    <h1>
      Delete {project.name} ({project.key})?
    </h1>
    <p>
      This deletes the project with {counted(tickets, "ticket")} and{" "}
      {counted(attachments, "attachment")}. It can't be undone.
    </p>
    <form method="post" action={`/projects/${project.key}/delete`}>
      <button type="submit">Delete project for good</button>
    </form>
    <a href={`/projects/${project.key}`}>Cancel</a>
  </Layout>
);

type TicketPageProps = {
  ticket: Ticket;
  attachments: Attachment[];
  error?: string;
  values?: { title: string; description: string };
};

const projectKeyOf = (ticket: Ticket) => ticket.key.slice(0, ticket.key.lastIndexOf("-"));

const TicketPage = ({ ticket, attachments, error, values }: TicketPageProps) => {
  const projectKey = projectKeyOf(ticket);
  return (
    <Layout title={`${ticket.key} ${ticket.title}`}>
      <p>
        <a href={`/projects/${projectKey}`}>Back to {ticket.projectName}</a>
      </p>
      <h1>
        {ticket.key} {ticket.title}
      </h1>
      <p>Project: {ticket.projectName}</p>
      <p>Status: {ticket.status}</p>
      <p>Priority: {ticket.priority ?? "none"}</p>
      <p>Created: {ticket.createdOn}</p>
      <p>{ticket.description}</p>
      {error ? <p role="alert">{error}</p> : null}
      <form method="post" action={`/tickets/${ticket.key}`}>
        <label>
          Title <input name="title" value={values?.title ?? ticket.title} />
        </label>
        <label>
          Description{" "}
          <textarea name="description">{values?.description ?? ticket.description}</textarea>
        </label>
        <button type="submit">Save</button>
      </form>
      <form method="post" action={`/tickets/${ticket.key}/status`}>
        <label>
          Status
          <select name="status">
            {STATUSES.map((s) => (
              <option value={s} selected={s === ticket.status}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Set status</button>
      </form>
      <form method="post" action={`/tickets/${ticket.key}/priority`}>
        <label>
          Priority
          <select name="priority">
            <option value="" selected={ticket.priority === null}>
              None
            </option>
            {PRIORITIES.map((p) => (
              <option value={p} selected={p === ticket.priority}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <button type="submit">Set priority</button>
      </form>
      <h2>Attachments</h2>
      {attachments.length === 0 ? (
        <p>No attachments yet.</p>
      ) : (
        <ul>
          {attachments.map((a) => (
            <li>
              <a href={`/tickets/${ticket.key}/attachments/${a.id}`}>{a.name}</a> ({a.size} bytes)
            </li>
          ))}
        </ul>
      )}
      <form
        method="post"
        action={`/tickets/${ticket.key}/attachments`}
        enctype="multipart/form-data"
      >
        <input type="file" name="file" />
        <button type="submit">Upload</button>
      </form>
      <form method="get" action={`/tickets/${ticket.key}/delete`}>
        <button type="submit">Delete ticket</button>
      </form>
    </Layout>
  );
};

const DeleteTicketPage = ({ ticket, attachments }: { ticket: Ticket; attachments: number }) => (
  <Layout title={`Delete ${ticket.key} ${ticket.title}?`}>
    <h1>
      Delete {ticket.key} {ticket.title}?
    </h1>
    <p>This deletes the ticket with {counted(attachments, "attachment")}. It can't be undone.</p>
    <form method="post" action={`/tickets/${ticket.key}/delete`}>
      <button type="submit">Delete ticket for good</button>
    </form>
    <a href={`/tickets/${ticket.key}`}>Cancel</a>
  </Layout>
);

/** The whole app, without a port: tests call `app.request()` on it. */
export const createApp = (deps: AppDeps) => {
  const app = new Hono();

  // Before every route: a form post from another website gets a 403.
  app.use(csrf());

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

  app.get("/projects/:key", (c) => {
    const project = getProjectByKey(deps.db, c.req.param("key"));
    if (!project) return c.notFound();
    // An old key. Not a permanent redirect: the project can take that key back.
    if (c.req.param("key") !== project.key) return c.redirect(`/projects/${project.key}`, 302);
    return c.html(<ProjectPage project={project} tickets={listTickets(deps.db, project.id)} />);
  });

  app.post("/projects/:key/tickets", async (c) => {
    const project = getProjectByKey(deps.db, c.req.param("key"));
    if (!project) return c.notFound();
    const body = await c.req.parseBody();
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const error = validateTicket({ title });
    if (error) {
      return c.html(
        <ProjectPage
          project={project}
          tickets={listTickets(deps.db, project.id)}
          error={error}
          values={{ title, description }}
        />,
        400,
      );
    }
    createTicket(deps.db, project.id, { title, description });
    return c.redirect(`/projects/${project.key}`, 303);
  });

  app.post("/projects/:key/key", async (c) => {
    // The body first: no `await` between the lookup, the check and the write.
    const body = await c.req.parseBody();
    const project = getProjectByKey(deps.db, c.req.param("key"));
    if (!project) return c.notFound();
    const key = String(body.key ?? "").trim();
    const error = validateKey(deps.db, key, project.id);
    if (error) {
      return c.html(
        <ProjectPage
          project={project}
          tickets={listTickets(deps.db, project.id)}
          keyError={error}
          keyValue={key}
        />,
        400,
      );
    }
    changeProjectKey(deps.db, project.id, key);
    return c.redirect(`/projects/${key}`, 303);
  });

  app.get("/projects/:key/delete", (c) => {
    const project = getProjectByKey(deps.db, c.req.param("key"));
    if (!project) return c.notFound();
    const contents = countProjectContents(deps.db, project.id);
    return c.html(<DeleteProjectPage project={project} {...contents} />);
  });

  app.post("/projects/:key/delete", async (c) => {
    const project = getProjectByKey(deps.db, c.req.param("key"));
    if (!project) return c.notFound();
    await deleteProject(deps.db, deps.uploadDir, project.id);
    return c.redirect("/", 303);
  });

  app.get("/tickets/:ref", (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    if (c.req.param("ref") !== ticket.key) return c.redirect(`/tickets/${ticket.key}`, 302);
    return c.html(<TicketPage ticket={ticket} attachments={listAttachments(deps.db, ticket.id)} />);
  });

  app.get("/tickets/:ref/delete", (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    const attachments = listAttachments(deps.db, ticket.id).length;
    return c.html(<DeleteTicketPage ticket={ticket} attachments={attachments} />);
  });

  app.post("/tickets/:ref/delete", async (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    await deleteTicket(deps.db, deps.uploadDir, ticket);
    return c.redirect(`/projects/${projectKeyOf(ticket)}`, 303);
  });

  const uploadLimit = bodyLimit({
    maxSize: MAX_ATTACHMENT_BYTES + 64 * 1024,
    onError: (c) => {
      const ticket = getTicketByRef(deps.db, c.req.param("ref") ?? "");
      if (!ticket) return c.notFound();
      return c.html(
        <TicketPage
          ticket={ticket}
          attachments={listAttachments(deps.db, ticket.id)}
          error={TOO_LARGE_MESSAGE}
        />,
        413,
      );
    },
  });

  app.post("/tickets/:ref/attachments", uploadLimit, async (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    const body = await c.req.parseBody();
    const file = body.file;
    const page = (error: string, status: 400 | 413 = 400) =>
      c.html(
        <TicketPage
          ticket={ticket}
          attachments={listAttachments(deps.db, ticket.id)}
          error={error}
        />,
        status,
      );
    if (!(file instanceof File) || file.name === "") return page("Choose a file to upload.");
    const invalid = validateAttachment(file);
    if (invalid) return page(invalid.message, invalid.status);
    await storeAttachment(deps.db, deps.uploadDir, ticket.id, file);
    return c.redirect(`/tickets/${ticket.key}`, 303);
  });

  app.get("/tickets/:ref/attachments/:id", async (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    const idParam = c.req.param("id");
    if (!/^[1-9][0-9]*$/.test(idParam)) return c.notFound();
    const attachment = getAttachment(deps.db, ticket.id, Number(idParam));
    if (!attachment) return c.notFound();
    let bytes: Buffer<ArrayBuffer>;
    try {
      bytes = await readFile(join(deps.uploadDir, attachment.storedName));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return c.notFound();
      throw err;
    }
    return c.body(bytes, 200, {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": contentDisposition(attachment.name),
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(bytes.length),
    });
  });

  app.post("/tickets/:ref/status", async (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    const body = await c.req.parseBody();
    const status = String(body.status ?? "").trim();
    const error = validateStatus(status);
    if (error) {
      return c.html(
        <TicketPage
          ticket={ticket}
          attachments={listAttachments(deps.db, ticket.id)}
          error={error}
        />,
        400,
      );
    }
    setTicketStatus(deps.db, ticket.id, status as Status);
    return c.redirect(`/tickets/${ticket.key}`, 303);
  });

  app.post("/tickets/:ref/priority", async (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    const body = await c.req.parseBody();
    // A missing field is invalid; only an explicit empty value means "none".
    const value = typeof body.priority === "string" ? body.priority.trim() : "?";
    const error = validatePriority(value);
    if (error) {
      return c.html(
        <TicketPage
          ticket={ticket}
          attachments={listAttachments(deps.db, ticket.id)}
          error={error}
        />,
        400,
      );
    }
    setTicketPriority(deps.db, ticket.id, value === "" ? null : (value as Priority));
    return c.redirect(`/tickets/${ticket.key}`, 303);
  });

  app.post("/tickets/:ref", async (c) => {
    const ticket = getTicketByRef(deps.db, c.req.param("ref"));
    if (!ticket) return c.notFound();
    const body = await c.req.parseBody();
    const title = String(body.title ?? "").trim();
    const description = String(body.description ?? "").trim();
    const error = validateTicket({ title });
    if (error) {
      return c.html(
        <TicketPage
          ticket={ticket}
          attachments={listAttachments(deps.db, ticket.id)}
          error={error}
          values={{ title, description }}
        />,
        400,
      );
    }
    updateTicket(deps.db, ticket.id, { title, description });
    return c.redirect(`/tickets/${ticket.key}`, 303);
  });

  return app;
};
