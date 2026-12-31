import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app";
import { openDb } from "../src/db";

/** The origin `app.request()` sends to, so a post carrying it comes from the app's own page. */
const OWN_ORIGIN = "http://localhost";

const testApp = () =>
  createApp({ db: openDb(":memory:"), uploadDir: mkdtempSync(join(tmpdir(), "uploads-")) });

test("the home page lists projects", async () => {
  const res = await testApp().request("/");

  expect(res.status).toBe(200);
  expect(await res.text()).toContain("No projects yet.");
});

const post = (app: ReturnType<typeof createApp>, body: string) =>
  app.request("/projects", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body,
  });

test("a created project shows on the home page", async () => {
  const app = testApp();
  const res = await post(app, "name=Website&key=WEB");

  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/");
  const html = await (await app.request("/")).text();
  expect(html).toContain("Website");
  expect(html).toContain("WEB");
  expect(html).not.toContain("No projects yet.");
});

test("projects survive a restart", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "db-")), "tracker.db");
  const uploadDir = mkdtempSync(join(tmpdir(), "uploads-"));
  const a = openDb(path);
  await post(createApp({ db: a, uploadDir }), "name=Website&key=WEB");
  a.close();

  const b = createApp({ db: openDb(path), uploadDir });
  const html = await (await b.request("/")).text();
  expect(html).toContain("Website");
  expect(html).toContain("WEB");
});

const KEY_MSG = "Key must be 2 to 6 capital letters (A–Z).";

test.each(["A", "ABCDEFG", "web", "W3B", ""])("key %j is rejected", async (key) => {
  const app = testApp();
  const res = await post(app, `name=Site&key=${key}`);

  expect(res.status).toBe(400);
  const body = await res.text();
  expect(body).toContain(KEY_MSG);
  expect(body).toContain('value="Site"');
  const html = await (await app.request("/")).text();
  expect(html).toContain("No projects yet.");
});

test.each(["AB", "ABCDEF"])("key %s is accepted", async (key) => {
  const res = await post(testApp(), `name=Site&key=${key}`);
  expect(res.status).toBe(303);
});

test("a key already in use is rejected", async () => {
  const app = testApp();
  await post(app, "name=Website&key=WEB");
  const res = await post(app, "name=Other&key=WEB");

  expect(res.status).toBe(400);
  expect(await res.text()).toContain("Key WEB is already in use.");
  const html = await (await app.request("/")).text();
  expect(html.match(/\(WEB\)/g)).toHaveLength(1);
});

test("an empty name is rejected", async () => {
  const res = await post(testApp(), "name=%20&key=WEB");

  expect(res.status).toBe(400);
  expect(await res.text()).toContain("Name is required.");
});

const postTicket = (app: ReturnType<typeof createApp>, key: string, body: string) =>
  app.request(`/projects/${key}/tickets`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body,
  });

test("the first tickets of a project are numbered KEY-1, KEY-2", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  const res = await postTicket(app, "ABC", "title=First&description=d");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/projects/ABC");
  await postTicket(app, "ABC", "title=Second");

  const html = await (await app.request("/projects/ABC")).text();
  expect(html).toContain("ABC-1");
  expect(html).toContain("First");
  expect(html).toContain("ABC-2");
  expect(html).toContain("Second");
});

test("each project counts its tickets on its own", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await post(app, "name=Xyz&key=XYZ");
  await postTicket(app, "ABC", "title=a");
  await postTicket(app, "ABC", "title=b");
  await postTicket(app, "XYZ", "title=c");

  const html = await (await app.request("/projects/XYZ")).text();
  expect(html).toContain("XYZ-1");
  expect(html).not.toContain("XYZ-2");
});

test.each(["", "%20%20"])("ticket title %j is rejected", async (title) => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  const res = await postTicket(app, "ABC", `title=${title}&description=keep+me`);

  expect(res.status).toBe(400);
  const body = await res.text();
  expect(body).toContain("Title is required.");
  expect(body).toContain("keep me");
  expect(body).toContain("No tickets yet.");
  const html = await (await app.request("/projects/ABC")).text();
  expect(html).toContain("No tickets yet.");
});

test("an unknown project key is a 404", async () => {
  const app = testApp();
  expect((await app.request("/projects/NOPE")).status).toBe(404);
  expect((await postTicket(app, "NOPE", "title=x")).status).toBe(404);
});

test("the home page links to the project page", async () => {
  const app = testApp();
  await post(app, "name=Website&key=WEB");
  expect(await (await app.request("/")).text()).toContain('href="/projects/WEB"');
});

test("tickets survive a restart", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "db-")), "tracker.db");
  const uploadDir = mkdtempSync(join(tmpdir(), "uploads-"));
  const a = openDb(path);
  const appA = createApp({ db: a, uploadDir });
  await post(appA, "name=Alpha&key=ABC");
  await postTicket(appA, "ABC", "title=Persist");
  a.close();

  const b = createApp({ db: openDb(path), uploadDir });
  const html = await (await b.request("/projects/ABC")).text();
  expect(html).toContain("ABC-1");
  expect(html).toContain("Persist");
});

test("the ticket page shows the key, title and description", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=Fix+login&description=Steps%E2%80%A6");

  const res = await app.request("/tickets/ABC-1");
  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain("ABC-1");
  expect(html).toContain("Fix login");
  expect(html).toContain("Steps…");
  expect(html).toContain('href="/projects/ABC"');
  expect(await (await app.request("/projects/ABC")).text()).toContain('href="/tickets/ABC-1"');
});

test.each(["ABC-2", "XYZ-1", "abc-1", "ABC-0", "ABC-01", "A-1"])(
  "ticket %s is a 404",
  async (ref) => {
    const app = testApp();
    await post(app, "name=Alpha&key=ABC");
    await postTicket(app, "ABC", "title=One");
    expect((await app.request(`/tickets/${ref}`)).status).toBe(404);
  },
);

test("ticket descriptions are escaped", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=T&description=%3Cb%3Ebold%3C%2Fb%3E");

  const html = await (await app.request("/tickets/ABC-1")).text();
  expect(html).toContain("&lt;b&gt;bold&lt;/b&gt;");
  expect(html).not.toContain("<b>bold</b>");
});

const heading = (status: string) => new RegExp(`<h2>${status} \\(\\d+\\)</h2>`);

const column = (html: string, status: string) => {
  const sections = html.match(/<section>[\s\S]*?<\/section>/g) ?? [];
  const found = sections.find((s) => heading(status).test(s));
  if (!found) throw new Error(`no column ${status}`);
  return found;
};

test("a new ticket is in the Backlog column of the board", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=First");

  const html = await (await app.request("/projects/ABC")).text();
  const heads = ["Backlog", "Todo", "In Progress", "Done"].map((s) => html.search(heading(s)));
  expect(heads.every((i) => i >= 0)).toBe(true);
  expect([...heads].sort((a, b) => a - b)).toEqual(heads);
  expect(column(html, "Backlog")).toContain("ABC-1");
  for (const s of ["Todo", "In Progress", "Done"]) expect(column(html, s)).not.toContain("ABC-1");
});

test("a database made before statuses existed opens with tickets in Backlog", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "db-")), "old.db");
  const old = new DatabaseSync(path);
  old.exec(`
    create table projects (id integer primary key, name text not null, key text not null unique, created_at text not null default current_timestamp);
    create table tickets (id integer primary key, project_id integer not null references projects(id), number integer not null, title text not null, description text not null default '', created_at text not null default current_timestamp, unique (project_id, number));
    insert into projects (name, key) values ('Alpha', 'ABC');
    insert into tickets (project_id, number, title) values (1, 1, 'Old one');
  `);
  old.close();

  const app = createApp({ db: openDb(path), uploadDir: mkdtempSync(join(tmpdir(), "uploads-")) });
  const html = await (await app.request("/projects/ABC")).text();
  expect(column(html, "Backlog")).toContain("ABC-1");
  expect((await app.request("/tickets/ABC-1")).status).toBe(200);
  await postTicket(app, "ABC", "title=New");
  expect(column(await (await app.request("/projects/ABC")).text(), "Backlog")).toContain("ABC-2");
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("Priority: none");
  expect((await postPriority(app, "ABC-1", "priority=Low")).status).toBe(303);
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("Priority: Low");
  expect((await postKey(app, "ABC", "XYZ")).status).toBe(303);
  expect((await app.request("/tickets/XYZ-1")).status).toBe(200);
  expect((await app.request("/tickets/ABC-1")).headers.get("location")).toBe("/tickets/XYZ-1");
  expect((await deleteTicket(app, "XYZ-2")).status).toBe(303);
  await postTicket(app, "XYZ", "title=Newer");
  expect((await app.request("/tickets/XYZ-2")).status).toBe(404);
  expect((await app.request("/tickets/XYZ-3")).status).toBe(200);
});

const postPriority = (app: ReturnType<typeof createApp>, ref: string, body: string) =>
  app.request(`/tickets/${ref}/priority`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body,
  });

const priorityApp = async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=One");
  return app;
};
const ticketPage = async (app: ReturnType<typeof createApp>) =>
  (await app.request("/tickets/ABC-1")).text();

test("a new ticket has no priority", async () => {
  const page = await ticketPage(await priorityApp());
  expect(page).toContain("Priority: none");
  expect(page).toMatch(/<option value="" selected(="")?>None<\/option>/);
});

test("setting a priority shows on the ticket page, and an empty one clears it", async () => {
  const app = await priorityApp();
  const res = await postPriority(app, "ABC-1", "priority=High");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/tickets/ABC-1");
  const page = await ticketPage(app);
  expect(page).toContain("Priority: High");
  expect(page).toMatch(/<option value="High" selected(="")?>/);

  expect((await postPriority(app, "ABC-1", "priority=")).status).toBe(303);
  expect(await ticketPage(app)).toContain("Priority: none");
});

test.each(["priority=Critical", "priority=high", "other=x"])(
  "priority body %j is rejected and the priority stays",
  async (body) => {
    const app = await priorityApp();
    await postPriority(app, "ABC-1", "priority=Low");
    const res = await postPriority(app, "ABC-1", body);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Priority must be Urgent, High, Medium, Low or none.");
    expect(await ticketPage(app)).toContain("Priority: Low");
  },
);

test("setting a priority on an unknown ticket is a 404", async () => {
  const app = await priorityApp();
  expect((await postPriority(app, "ABC-9", "priority=High")).status).toBe(404);
  expect((await postPriority(app, "NOPE-1", "priority=High")).status).toBe(404);
});

test("editing a ticket or setting its status keeps the priority", async () => {
  const app = await priorityApp();
  await postPriority(app, "ABC-1", "priority=Urgent");
  await app.request("/tickets/ABC-1", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body: "title=Changed&description=d",
  });
  await app.request("/tickets/ABC-1/status", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body: "status=Done",
  });
  expect(await ticketPage(app)).toContain("Priority: Urgent");
});

const postStatus = (app: ReturnType<typeof createApp>, ref: string, body: string) =>
  app.request(`/tickets/${ref}/status`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body,
  });

const board = async (app: ReturnType<typeof createApp>) =>
  (await app.request("/projects/ABC")).text();

test("setting a status moves the ticket to that column", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=First");

  const res = await postStatus(app, "ABC-1", "status=In+Progress");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/tickets/ABC-1");

  const html = await board(app);
  expect(column(html, "In Progress")).toContain("ABC-1");
  for (const s of ["Backlog", "Todo", "Done"]) expect(column(html, s)).not.toContain("ABC-1");
  const page = await (await app.request("/tickets/ABC-1")).text();
  expect(page).toMatch(/<option value="In Progress" selected(="")?>/);
  for (const s of ["Backlog", "Todo", "Done"]) expect(page).toContain(`<option value="${s}">`);
});

test("tickets in different statuses show in their own columns", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=One");
  await postTicket(app, "ABC", "title=Two");
  await postStatus(app, "ABC-1", "status=Done");

  const html = await board(app);
  expect(column(html, "Done")).toContain("ABC-1");
  expect(column(html, "Done")).not.toContain("ABC-2");
  expect(column(html, "Backlog")).toContain("ABC-2");
  expect(column(html, "Backlog")).not.toContain("ABC-1");
});

test.each(["status=", "status=Closed", "status=done", "status=In%20progress", "other=x"])(
  "status body %j is rejected",
  async (body) => {
    const app = testApp();
    await post(app, "name=Alpha&key=ABC");
    await postTicket(app, "ABC", "title=One");

    const res = await postStatus(app, "ABC-1", body);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("Status must be Backlog, Todo, In Progress or Done.");
    expect(column(await board(app), "Backlog")).toContain("ABC-1");
  },
);

test("setting a status on an unknown ticket is a 404", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  expect((await postStatus(app, "ABC-9", "status=Done")).status).toBe(404);
  expect((await postStatus(app, "NOPE-1", "status=Done")).status).toBe(404);
});

const prioritized = async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  for (const t of ["One", "Two", "Three", "Four", "Five"]) await postTicket(app, "ABC", `title=${t}`);
  await postPriority(app, "ABC-2", "priority=Low");
  await postPriority(app, "ABC-3", "priority=Urgent");
  await postPriority(app, "ABC-4", "priority=High");
  await postPriority(app, "ABC-5", "priority=Medium");
  return app;
};

test("a board column lists Urgent first and tickets without a priority last", async () => {
  const app = await prioritized();
  const col = column(await board(app), "Backlog");
  const at = ["ABC-3", "ABC-4", "ABC-5", "ABC-2", "ABC-1"].map((k) => col.indexOf(k));
  expect(at.every((i) => i >= 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
});

test("tickets with the same priority keep their number order", async () => {
  const app = await prioritized();
  await postPriority(app, "ABC-1", "priority=High");
  const col = column(await board(app), "Backlog");
  expect(col.indexOf("ABC-1")).toBeLessThan(col.indexOf("ABC-4"));
  expect(col.indexOf("ABC-3")).toBeLessThan(col.indexOf("ABC-1"));
});

test("priority ordering holds in other columns", async () => {
  const app = await prioritized();
  for (const n of [1, 2, 3]) await postStatus(app, `ABC-${n}`, "status=Todo");
  const col = column(await board(app), "Todo");
  expect(col.indexOf("ABC-3")).toBeLessThan(col.indexOf("ABC-2"));
  expect(col.indexOf("ABC-2")).toBeLessThan(col.indexOf("ABC-1"));
});

test("a card shows its priority, and none when there is no priority", async () => {
  const app = await prioritized();
  const col = column(await board(app), "Backlog");
  expect(col).toContain("<span>Urgent</span>");
  const cards = col.match(/<li>[\s\S]*?<\/li>/g) ?? [];
  const card = cards.find((c) => c.includes("ABC-1")) ?? "";
  expect(card).not.toContain("<span>");
});

const postEdit = (app: ReturnType<typeof createApp>, ref: string, body: string) =>
  app.request(`/tickets/${ref}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body,
  });

test("a saved edit shows on the ticket page and in the list", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=Old+title&description=old+desc");

  const res = await postEdit(app, "ABC-1", "title=New+title&description=new+desc");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/tickets/ABC-1");

  const html = await (await app.request("/tickets/ABC-1")).text();
  expect(html).toContain("New title");
  expect(html).toContain("new desc");
  expect(html).not.toContain("Old title");
  const list = await (await app.request("/projects/ABC")).text();
  expect(list).toContain("ABC-1");
  expect(list).toContain("New title");
});

test("the ticket page has an edit form filled with the current values", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=Fix+login&description=Steps");

  const html = await (await app.request("/tickets/ABC-1")).text();
  expect(html).toContain('action="/tickets/ABC-1"');
  expect(html).toContain('value="Fix login"');
  expect(html).toContain(">Steps</textarea>");
});

test("an empty title is rejected and the old one stays", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=Old+title&description=old+desc");

  const res = await postEdit(app, "ABC-1", "title=%20%20&description=typed+desc");
  expect(res.status).toBe(400);
  const body = await res.text();
  expect(body).toContain("Title is required.");
  expect(body).toContain("typed desc");

  const html = await (await app.request("/tickets/ABC-1")).text();
  expect(html).toContain("Old title");
  expect(html).toContain("old desc");
  expect(html).not.toContain("typed desc");
  expect(await (await app.request("/projects/ABC")).text()).toContain("Old title");
});

test("an edited ticket keeps its number", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=One");
  await postTicket(app, "ABC", "title=Two");
  await postEdit(app, "ABC-1", "title=Edited&description=");

  const first = await app.request("/tickets/ABC-1");
  expect(first.status).toBe(200);
  expect(await first.text()).toContain("Edited");
  expect(await (await app.request("/tickets/ABC-2")).text()).toContain("Two");
  await postTicket(app, "ABC", "title=Three");
  expect((await app.request("/tickets/ABC-3")).status).toBe(200);
  const list = await (await app.request("/projects/ABC")).text();
  expect(list.match(/>ABC-1</g)).toHaveLength(1);
  expect(list).toContain("Edited");
});

test.each(["ABC-99", "nope"])("editing ticket %s is a 404", async (ref) => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  expect((await postEdit(app, ref, "title=x")).status).toBe(404);
});

test("an edited title is escaped", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=T");
  await postEdit(app, "ABC-1", "title=%3Cscript%3E&description=");

  const html = await (await app.request("/tickets/ABC-1")).text();
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
});

test("saving an edit keeps the ticket's status", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=First");
  await postStatus(app, "ABC-1", "status=In+Progress");

  const res = await postEdit(app, "ABC-1", "title=Renamed&description=d");
  expect(res.status).toBe(303);

  const html = await board(app);
  expect(column(html, "In Progress")).toContain("ABC-1");
  expect(column(html, "In Progress")).toContain("Renamed");
  for (const s of ["Backlog", "Todo", "Done"]) expect(column(html, s)).not.toContain("ABC-1");
  const page = await (await app.request("/tickets/ABC-1")).text();
  expect(page).toContain("Status: In Progress");
  expect(page).toMatch(/<option value="In Progress" selected(="")?>/);

  expect((await postEdit(app, "ABC-1", "title=%20")).status).toBe(400);
  expect(column(await board(app), "In Progress")).toContain("ABC-1");
});

// --- attachments ---

const appWithDir = () => {
  const uploadDir = mkdtempSync(join(tmpdir(), "uploads-"));
  return { app: createApp({ db: openDb(":memory:"), uploadDir }), uploadDir };
};

const upload = (app: ReturnType<typeof createApp>, ref: string, file?: File) => {
  const form = new FormData();
  if (file) form.set("file", file);
  return app.request(`/tickets/${ref}/attachments`, {
    method: "POST",
    headers: { origin: OWN_ORIGIN },
    body: form,
  });
};

const withTicket = async () => {
  const ctx = appWithDir();
  await post(ctx.app, "name=Alpha&key=ABC");
  await postTicket(ctx.app, "ABC", "title=One");
  return ctx;
};

test("an uploaded file is listed and downloads with the same bytes", async () => {
  const { app } = await withTicket();
  const bytes = new Uint8Array([0, 1, 2, 255, 254, 0, 10, 13]);
  const res = await upload(app, "ABC-1", new File([bytes], "log.bin"));

  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/tickets/ABC-1");
  const html = await (await app.request("/tickets/ABC-1")).text();
  expect(html).toContain("log.bin");
  expect(html).toContain('href="/tickets/ABC-1/attachments/1"');
  const dl = await app.request("/tickets/ABC-1/attachments/1");
  expect(dl.status).toBe(200);
  expect(new Uint8Array(await dl.arrayBuffer())).toEqual(bytes);
});

test("a file name like ../../x stays inside the upload folder", async () => {
  const { app, uploadDir } = await withTicket();
  await upload(app, "ABC-1", new File(["data"], "../../x"));

  expect(existsSync(join(uploadDir, "../../x"))).toBe(false);
  const entries = readdirSync(uploadDir);
  expect(entries).toHaveLength(1);
  expect(entries[0]).not.toBe("x");
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("../../x");
  const dl = await app.request("/tickets/ABC-1/attachments/1");
  expect(await dl.text()).toBe("data");
});

test("an uploaded HTML file is downloaded, not rendered", async () => {
  const { app } = await withTicket();
  await upload(app, "ABC-1", new File(["<script>alert(1)</script>"], "page.html", { type: "text/html" }));

  const dl = await app.request("/tickets/ABC-1/attachments/1");
  expect(dl.headers.get("content-type")).toBe("application/octet-stream");
  expect(dl.headers.get("content-disposition")).toMatch(/^attachment/);
  expect(dl.headers.get("x-content-type-options")).toBe("nosniff");
  expect(await (await app.request("/tickets/ABC-1")).text()).not.toContain("<script>");
});

test("a download whose stored file is missing on disk is a 404", async () => {
  const { app, uploadDir } = await withTicket();
  expect((await upload(app, "ABC-1", new File(["data"], "a.txt"))).status).toBe(303);
  rmSync(join(uploadDir, readdirSync(uploadDir)[0] ?? ""));

  expect((await app.request("/tickets/ABC-1/attachments/1")).status).toBe(404);
});

test("odd file names give a single-line content-disposition", async () => {
  const { app } = await withTicket();
  await upload(app, "ABC-1", new File(["x"], 'a"b\r\nSet-Cookie: x=1é.txt'));

  const header = (await app.request("/tickets/ABC-1/attachments/1")).headers.get("content-disposition");
  expect(header).toMatch(/^attachment; filename="[^\r\n]*"; filename\*=UTF-8''[^\r\n]*$/);
  expect(header).not.toContain("\n");
});

test("an empty file is rejected", async () => {
  const { app, uploadDir } = await withTicket();
  const res = await upload(app, "ABC-1", new File([], "empty.txt"));

  expect(res.status).toBe(400);
  expect(await res.text()).toContain("The file is empty.");
  expect(readdirSync(uploadDir)).toHaveLength(0);
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("No attachments yet.");
});

const MAX = 10 * 1024 * 1024;

test("a file over 10 MB is rejected with a message", async () => {
  const { app, uploadDir } = await withTicket();
  const res = await upload(app, "ABC-1", new File([new Uint8Array(MAX + 1)], "big.bin"));

  expect(res.status).toBe(413);
  expect(await res.text()).toContain("File must be 10 MB or smaller.");
  expect(readdirSync(uploadDir)).toHaveLength(0);
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("No attachments yet.");
});

test("a file of exactly 10 MB is accepted", async () => {
  const { app } = await withTicket();
  const res = await upload(app, "ABC-1", new File([new Uint8Array(MAX)], "max.bin"));

  expect(res.status).toBe(303);
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("max.bin");
});

test("a request body far over the limit is cut off with the message", async () => {
  const { app, uploadDir } = await withTicket();
  const res = await upload(app, "ABC-1", new File([new Uint8Array(MAX + 1024 * 1024)], "huge.bin"));

  expect(res.status).toBe(413);
  expect(await res.text()).toContain("File must be 10 MB or smaller.");
  expect(readdirSync(uploadDir)).toHaveLength(0);
});

test("an upload without a file is rejected", async () => {
  const { app } = await withTicket();
  const res = await upload(app, "ABC-1");

  expect(res.status).toBe(400);
  expect(await res.text()).toContain("Choose a file to upload.");
});

test("attachment routes 404 for unknown tickets and attachments", async () => {
  const { app } = await withTicket();
  await post(app, "name=Xyz&key=XYZ");
  await postTicket(app, "XYZ", "title=Other");
  await upload(app, "ABC-1", new File(["x"], "a.txt"));

  expect((await upload(app, "ABC-9", new File(["x"], "a.txt"))).status).toBe(404);
  expect((await app.request("/tickets/ABC-9/attachments/1")).status).toBe(404);
  expect((await app.request("/tickets/XYZ-1/attachments/1")).status).toBe(404);
  expect((await app.request("/tickets/ABC-1/attachments/99")).status).toBe(404);
  expect((await app.request("/tickets/ABC-1/attachments/abc")).status).toBe(404);
});

test("a ticket without files says so", async () => {
  const { app } = await withTicket();
  expect(await (await app.request("/tickets/ABC-1")).text()).toContain("No attachments yet.");
});

test("each status heading shows its number of tickets", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  for (const t of ["One", "Two", "Three"]) await postTicket(app, "ABC", `title=${t}`);
  await postStatus(app, "ABC-1", "status=Done");

  const html = await board(app);
  expect(html).toContain("<h2>Backlog (2)</h2>");
  expect(html).toContain("<h2>Done (1)</h2>");
  expect(html).toContain("<h2>Todo (0)</h2>");
});

const projectRow = async (app: ReturnType<typeof createApp>, key: string) => {
  const html = await (await app.request("/")).text();
  return html.match(/<li>.*?<\/li>/g)?.find((li) => li.includes(`href="/projects/${key}"`));
};

test("the home page shows how many tickets of a project are not Done", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  for (const t of ["One", "Two", "Three"]) await postTicket(app, "ABC", `title=${t}`);
  await postStatus(app, "ABC-1", "status=Done");
  await postStatus(app, "ABC-2", "status=In+Progress");

  expect(await projectRow(app, "ABC")).toContain("</a> 2 open</li>");
});

test("a project without open tickets shows 0 open", async () => {
  const app = testApp();
  await post(app, "name=Empty&key=EMP");
  await post(app, "name=Finished&key=FIN");
  await postTicket(app, "FIN", "title=One");
  await postStatus(app, "FIN-1", "status=Done");

  expect(await projectRow(app, "EMP")).toContain("</a> 0 open</li>");
  expect(await projectRow(app, "FIN")).toContain("</a> 0 open</li>");
});

test("one project's open tickets don't count for another", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await post(app, "name=Xyz&key=XYZ");
  await postTicket(app, "ABC", "title=a");
  await postTicket(app, "ABC", "title=b");
  await postTicket(app, "XYZ", "title=c");

  expect(await projectRow(app, "ABC")).toContain("</a> 2 open</li>");
  expect(await projectRow(app, "XYZ")).toContain("</a> 1 open</li>");
});

// --- creation date ---

/** An app with ticket ABC-1, created in the last second of a UTC day. */
const datedApp = async () => {
  const db = openDb(":memory:");
  const app = createApp({ db, uploadDir: mkdtempSync(join(tmpdir(), "uploads-")) });
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=One");
  db.prepare("update tickets set created_at = '2020-12-31 23:59:59'").run();
  return app;
};
const CREATED = "<p>Created: 2020-12-31</p>";

test("the ticket page shows the UTC creation date without a time", async () => {
  expect(await ticketPage(await datedApp())).toContain(CREATED);
});

test("editing a ticket or setting its status keeps the creation date", async () => {
  const app = await datedApp();

  expect((await postEdit(app, "ABC-1", "title=Changed&description=d")).status).toBe(303);
  const edited = await ticketPage(app);
  expect(edited).toContain("Changed");
  expect(edited).toContain(CREATED);

  expect((await postStatus(app, "ABC-1", "status=Done")).status).toBe(303);
  const moved = await ticketPage(app);
  expect(moved).toContain("Status: Done");
  expect(moved).toContain(CREATED);
});

test("the ticket page shows the project's name, also in the link back to the project", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postTicket(app, "ABC", "title=One");

  const page = await ticketPage(app);
  expect(page).toContain("<p>Project: Alpha</p>");
  expect(page).toContain('<a href="/projects/ABC">Back to Alpha</a>');
});

test("HTML in the project's name is shown as text on the ticket page", async () => {
  const app = testApp();
  await post(app, "name=%3Cb%3EAlpha%3C%2Fb%3E&key=ABC");
  await postTicket(app, "ABC", "title=One");

  const page = await ticketPage(app);
  expect(page).toContain("Project: &lt;b&gt;Alpha&lt;/b&gt;");
  expect(page).toContain("Back to &lt;b&gt;Alpha&lt;/b&gt;");
  expect(page).not.toContain("<b>Alpha</b>");
});

// --- deleting a project ---

const deleteProject = (app: ReturnType<typeof createApp>, key: string) =>
  app.request(`/projects/${key}/delete`, { method: "POST", headers: { origin: OWN_ORIGIN } });

test("the project page has a button to delete the project", async () => {
  const { app } = await withTicket();
  const html = await (await app.request("/projects/ABC")).text();

  expect(html).toMatch(
    /<form method="get" action="\/projects\/ABC\/delete"><button type="submit">Delete project<\/button><\/form>/,
  );
});

test("an empty project is deleted after confirming", async () => {
  const { app } = appWithDir();
  await post(app, "name=Alpha&key=ABC");

  const confirm = await app.request("/projects/ABC/delete");
  expect(confirm.status).toBe(200);
  const html = await confirm.text();
  expect(html).toContain("Delete Alpha (ABC)?");
  expect(html).toContain("This deletes the project with 0 tickets and 0 attachments.");
  expect(html).toContain('<form method="post" action="/projects/ABC/delete">');
  expect(html).toContain("Delete project for good");
  expect(html).toContain('<a href="/projects/ABC">Cancel</a>');

  const res = await deleteProject(app, "ABC");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/");
  expect(await (await app.request("/")).text()).toContain("No projects yet.");
  expect((await app.request("/projects/ABC")).status).toBe(404);
});

test("deleting a project also deletes its tickets, attachments and files", async () => {
  const { app, uploadDir } = await withTicket();
  await postTicket(app, "ABC", "title=Two");
  await postTicket(app, "ABC", "title=Three");
  await postStatus(app, "ABC-2", "status=Done");
  await upload(app, "ABC-1", new File(["data"], "a.txt"));

  const html = await (await app.request("/projects/ABC/delete")).text();
  expect(html).toContain("This deletes the project with 3 tickets and 1 attachment.");
  // Opening the confirmation page deletes nothing.
  expect((await app.request("/tickets/ABC-1/attachments/1")).status).toBe(200);
  expect(readdirSync(uploadDir)).toHaveLength(1);

  expect((await deleteProject(app, "ABC")).status).toBe(303);
  for (const path of ["/projects/ABC", "/tickets/ABC-1", "/tickets/ABC-1/attachments/1"]) {
    expect((await app.request(path)).status).toBe(404);
  }
  expect(readdirSync(uploadDir)).toEqual([]);
});

test("the confirmation page counts a single ticket in the singular", async () => {
  const { app } = await withTicket();
  await upload(app, "ABC-1", new File(["a"], "a.txt"));
  await upload(app, "ABC-1", new File(["b"], "b.txt"));

  const html = await (await app.request("/projects/ABC/delete")).text();
  expect(html).toContain("This deletes the project with 1 ticket and 2 attachments.");
});

test("deleting a project leaves other projects alone", async () => {
  const { app, uploadDir } = await withTicket();
  await post(app, "name=Xyz&key=XYZ");
  await postTicket(app, "XYZ", "title=Other");
  await upload(app, "XYZ-1", new File(["keep"], "keep.txt"));
  const kept = readdirSync(uploadDir);
  await upload(app, "ABC-1", new File(["gone"], "gone.txt"));

  await deleteProject(app, "ABC");

  for (const path of ["/projects/XYZ", "/tickets/XYZ-1"]) {
    expect((await app.request(path)).status).toBe(200);
  }
  expect(await (await app.request("/tickets/XYZ-1/attachments/1")).text()).toBe("keep");
  expect(readdirSync(uploadDir)).toEqual(kept);
});

test("a deleted project's key can be used again", async () => {
  const { app } = await withTicket();
  await deleteProject(app, "ABC");

  expect((await post(app, "name=Again&key=ABC")).status).toBe(303);
  expect(await (await app.request("/projects/ABC")).text()).toContain("No tickets yet.");
});

test("deleting an unknown or already deleted project is a 404", async () => {
  const { app } = await withTicket();
  expect((await app.request("/projects/NOPE/delete")).status).toBe(404);
  expect((await deleteProject(app, "NOPE")).status).toBe(404);

  await deleteProject(app, "ABC");
  expect((await app.request("/projects/ABC/delete")).status).toBe(404);
  expect((await deleteProject(app, "ABC")).status).toBe(404);
});

test("a project stays deleted when a file can't be removed", async () => {
  const { app, uploadDir } = await withTicket();
  await upload(app, "ABC-1", new File(["a"], "a.txt"));
  const [first] = readdirSync(uploadDir);
  await upload(app, "ABC-1", new File(["b"], "b.txt"));
  // A directory in place of the first file makes its removal fail.
  const blocked = join(uploadDir, first ?? "");
  rmSync(blocked);
  mkdirSync(blocked);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  try {
    expect((await deleteProject(app, "ABC")).status).toBe(303);
    expect(logged).toHaveBeenCalled();
  } finally {
    logged.mockRestore();
  }
  expect((await app.request("/projects/ABC")).status).toBe(404);
  expect(readdirSync(uploadDir)).toEqual([first]);
});

test("the confirmation page escapes the project's name", async () => {
  const { app } = appWithDir();
  await post(app, "name=%3Cscript%3Ex%3C%2Fscript%3E&key=ABC");

  const html = await (await app.request("/projects/ABC/delete")).text();
  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;script&gt;");
});

// --- deleting a ticket ---

const deleteTicket = (app: ReturnType<typeof createApp>, ref: string) =>
  app.request(`/tickets/${ref}/delete`, { method: "POST", headers: { origin: OWN_ORIGIN } });

test("the ticket page has a button to delete the ticket", async () => {
  const { app } = await withTicket();

  expect(await ticketPage(app)).toContain(
    '<form method="get" action="/tickets/ABC-1/delete"><button type="submit">Delete ticket</button></form>',
  );
});

test.each([
  [0, "0 attachments"],
  [1, "1 attachment"],
  [2, "2 attachments"],
])("the ticket confirmation page names the ticket, with %i attachment(s)", async (count, text) => {
  const { app } = await withTicket();
  for (let i = 0; i < count; i++) await upload(app, "ABC-1", new File(["a"], "a.txt"));

  const res = await app.request("/tickets/ABC-1/delete");

  expect(res.status).toBe(200);
  const html = await res.text();
  expect(html).toContain("<title>Delete ABC-1 One?</title>");
  expect(html).toMatch(/<h1>Delete ABC-1 One\?<\/h1>/);
  expect(html).toContain(`This deletes the ticket with ${text}. It can&#39;t be undone.`);
  expect(html).toContain('<form method="post" action="/tickets/ABC-1/delete">');
  expect(html).toContain("Delete ticket for good");
  expect(html).toContain('<a href="/tickets/ABC-1">Cancel</a>');
});

test("the ticket confirmation page escapes the title", async () => {
  const { app } = await withTicket();
  await postEdit(app, "ABC-1", "title=%3Cscript%3Ex%3C%2Fscript%3E");

  const html = await (await app.request("/tickets/ABC-1/delete")).text();

  expect(html).not.toContain("<script>");
  expect(html).toContain("&lt;script&gt;");
});

test("opening the ticket confirmation page and going back changes nothing", async () => {
  const { app, uploadDir } = await withTicket();
  await upload(app, "ABC-1", new File(["data"], "a.txt"));
  const before = await snapshot(app, uploadDir);

  expect((await app.request("/tickets/ABC-1/delete")).status).toBe(200);
  expect((await app.request("/tickets/ABC-1")).status).toBe(200);

  expect(await snapshot(app, uploadDir)).toEqual(before);
  expect(await (await app.request("/tickets/ABC-1/attachments/1")).text()).toBe("data");
});

test("confirming deletes the ticket with its attachments and files", async () => {
  const { app, uploadDir } = await withTicket();
  await upload(app, "ABC-1", new File(["a"], "a.txt"));
  await upload(app, "ABC-1", new File(["b"], "b.txt"));

  const res = await deleteTicket(app, "ABC-1");

  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/projects/ABC");
  expect(await board(app)).not.toContain("ABC-1");
  expect((await app.request("/tickets/ABC-1/attachments/1")).status).toBe(404);
  expect(readdirSync(uploadDir)).toEqual([]);
});

test("deleting a ticket leaves the other tickets alone", async () => {
  const { app, uploadDir } = await withTicket();
  await postTicket(app, "ABC", "title=Two");
  await upload(app, "ABC-2", new File(["keep"], "keep.txt"));
  const kept = readdirSync(uploadDir);
  await upload(app, "ABC-1", new File(["gone"], "gone.txt"));

  await deleteTicket(app, "ABC-1");

  expect((await app.request("/tickets/ABC-2")).status).toBe(200);
  expect(await (await app.request("/tickets/ABC-2/attachments/1")).text()).toBe("keep");
  expect(readdirSync(uploadDir)).toEqual(kept);
});

test("an unknown or already deleted ticket is a 404", async () => {
  const { app } = await withTicket();
  expect((await app.request("/tickets/ABC-9/delete")).status).toBe(404);
  expect((await deleteTicket(app, "ABC-9")).status).toBe(404);

  await deleteTicket(app, "ABC-1");

  expect((await app.request("/tickets/ABC-1")).status).toBe(404);
  expect((await app.request("/tickets/ABC-1/delete")).status).toBe(404);
  expect((await deleteTicket(app, "ABC-1")).status).toBe(404);
});

test.each([
  ["the highest ticket", 2, ["ABC-2"], "ABC-3"],
  ["the only ticket", 1, ["ABC-1"], "ABC-2"],
  ["two in descending order", 3, ["ABC-3", "ABC-2"], "ABC-4"],
])("a new ticket gets a new number after deleting %s", async (_what, count, deleted, next) => {
  const { app } = await withTicket();
  for (let i = 1; i < count; i++) await postTicket(app, "ABC", "title=More");
  for (const ref of deleted) await deleteTicket(app, ref);

  await postTicket(app, "ABC", "title=New");

  expect((await app.request(`/tickets/${next}`)).status).toBe(200);
  for (const ref of deleted) expect((await app.request(`/tickets/${ref}`)).status).toBe(404);
});

test("a deleted number stays unused after a restart", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "db-")), "tracker.db");
  const uploadDir = mkdtempSync(join(tmpdir(), "uploads-"));
  const a = openDb(path);
  const before = createApp({ db: a, uploadDir });
  await post(before, "name=Alpha&key=ABC");
  await postTicket(before, "ABC", "title=One");
  await deleteTicket(before, "ABC-1");
  a.close();

  const after = createApp({ db: openDb(path), uploadDir });
  await postTicket(after, "ABC", "title=New");

  expect((await after.request("/tickets/ABC-1")).status).toBe(404);
  expect((await after.request("/tickets/ABC-2")).status).toBe(200);
});

test("a ticket is deleted under a former project key", async () => {
  const { app } = await withTicket();
  await postKey(app, "ABC", "XYZ");

  const html = await (await app.request("/tickets/ABC-1/delete")).text();
  expect(html).toContain("Delete XYZ-1 One?");
  expect(html).toContain('<form method="post" action="/tickets/XYZ-1/delete">');

  const res = await deleteTicket(app, "ABC-1");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/projects/XYZ");
  expect((await app.request("/tickets/XYZ-1")).status).toBe(404);
});

test("a ticket stays deleted when a file can't be removed", async () => {
  const { app, uploadDir } = await withTicket();
  await upload(app, "ABC-1", new File(["a"], "a.txt"));
  const [first] = readdirSync(uploadDir);
  await upload(app, "ABC-1", new File(["b"], "b.txt"));
  // A directory in place of the first file makes its removal fail.
  const blocked = join(uploadDir, first ?? "");
  rmSync(blocked);
  mkdirSync(blocked);
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});

  try {
    expect((await deleteTicket(app, "ABC-1")).status).toBe(303);
    expect(logged).toHaveBeenCalledWith(
      `Could not remove the file ${first} of a deleted ticket.`,
      expect.anything(),
    );
  } finally {
    logged.mockRestore();
  }
  expect((await app.request("/tickets/ABC-1")).status).toBe(404);
  expect(readdirSync(uploadDir)).toEqual([first]);
});

const postKey = (app: ReturnType<typeof createApp>, key: string, newKey: string) =>
  app.request(`/projects/${key}/key`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: OWN_ORIGIN },
    body: new URLSearchParams({ key: newKey }).toString(),
  });

test("the project page has a form to change the key, filled with the current one", async () => {
  const { app } = await withTicket();
  const html = await (await app.request("/projects/ABC")).text();

  expect(html).toContain('<form method="post" action="/projects/ABC/key">');
  expect(html).toMatch(/<input name="key" value="ABC"\/?>/);
  expect(html).toContain("Change key</button>");
});

test("a changed key shows on the project and its tickets, which keep their numbers", async () => {
  const { app } = await withTicket();

  const res = await postKey(app, "ABC", "  XYZ  ");

  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/projects/XYZ");
  expect(await (await app.request("/")).text()).toContain("Alpha (XYZ)");
  await postTicket(app, "XYZ", "title=Two");
  const board = await (await app.request("/projects/XYZ")).text();
  expect(column(board, "Backlog")).toContain("XYZ-1");
  expect(column(board, "Backlog")).toContain("XYZ-2");
  expect(board).not.toContain("ABC");
  const ticket = await app.request("/tickets/XYZ-1");
  expect(ticket.status).toBe(200);
  expect(await ticket.text()).toContain("XYZ-1 One");
});

test("changing the key of an unknown project is a 404", async () => {
  expect((await postKey(testApp(), "ABC", "XYZ")).status).toBe(404);
});

test.each(["A", "ABCDEFG", "xyz", "X1Z", ""])("changing the key to %j is rejected", async (key) => {
  const { app } = await withTicket();

  const res = await postKey(app, "ABC", key);

  expect(res.status).toBe(400);
  const html = await res.text();
  expect(html).toContain(`<p role="alert">${KEY_MSG}</p><form method="post" action="/projects/ABC/key">`);
  expect(html).toContain(`name="key" value="${key}"`);
  expect((await app.request("/projects/ABC")).status).toBe(200);
});

test("another project's current or former key is taken", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await post(app, "name=Beta&key=DEF");
  const current = await postKey(app, "ABC", "DEF");
  expect(current.status).toBe(400);
  expect(await current.text()).toContain("Key DEF is already in use.");

  await postKey(app, "DEF", "GHI");
  const former = await postKey(app, "ABC", "DEF");
  expect(former.status).toBe(400);
  expect(await former.text()).toContain("Key DEF is already in use.");

  const home = await (await app.request("/")).text();
  expect(home).toContain("Alpha (ABC)");
  expect(home).toContain("Beta (GHI)");
});

test("a new project can't use a former key", async () => {
  const app = testApp();
  await post(app, "name=Alpha&key=ABC");
  await postKey(app, "ABC", "XYZ");

  const res = await post(app, "name=Beta&key=ABC");

  expect(res.status).toBe(400);
  expect(await res.text()).toContain("Key ABC is already in use.");
});

const expectRedirect = async (app: ReturnType<typeof createApp>, from: string, to: string) => {
  const res = await app.request(from);
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe(to);
};

test("old links lead to the renamed project and ticket, also after two changes", async () => {
  const { app } = await withTicket();
  await postKey(app, "ABC", "DEF");
  await expectRedirect(app, "/projects/ABC", "/projects/DEF");
  await expectRedirect(app, "/tickets/ABC-1", "/tickets/DEF-1");

  await postKey(app, "DEF", "XYZ");

  await expectRedirect(app, "/projects/ABC", "/projects/XYZ");
  await expectRedirect(app, "/tickets/ABC-1", "/tickets/XYZ-1");
  await expectRedirect(app, "/tickets/DEF-1", "/tickets/XYZ-1");
  expect((await app.request("/tickets/ABC-2")).status).toBe(404);
});

test("forms and downloads under an old key still work", async () => {
  const { app } = await withTicket();
  await upload(app, "ABC-1", new File(["hello"], "a.txt"));
  await postKey(app, "ABC", "XYZ");

  const res = await postStatus(app, "ABC-1", "status=Done");
  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/tickets/XYZ-1");
  const download = await app.request("/tickets/ABC-1/attachments/1");
  expect(download.status).toBe(200);
  expect(await download.text()).toBe("hello");
});

test("a project can take back its old key", async () => {
  const { app } = await withTicket();
  await postKey(app, "ABC", "XYZ");

  expect((await postKey(app, "XYZ", "ABC")).status).toBe(303);

  expect((await app.request("/projects/ABC")).status).toBe(200);
  await expectRedirect(app, "/projects/XYZ", "/projects/ABC");
  await expectRedirect(app, "/tickets/XYZ-1", "/tickets/ABC-1");
});

test("sending the current key changes nothing", async () => {
  const { app } = await withTicket();

  const res = await postKey(app, "ABC", "ABC");

  expect(res.status).toBe(303);
  expect(res.headers.get("location")).toBe("/projects/ABC");
  expect((await app.request("/projects/ABC")).status).toBe(200);
});

test("deleting a renamed project frees all its keys", async () => {
  const { app } = await withTicket();
  await postKey(app, "ABC", "XYZ");

  expect((await deleteProject(app, "XYZ")).status).toBe(303);

  for (const path of ["/projects/ABC", "/projects/XYZ", "/tickets/ABC-1", "/tickets/XYZ-1"]) {
    expect((await app.request(path)).status).toBe(404);
  }
  expect((await post(app, "name=Beta&key=ABC")).status).toBe(303);
  expect((await post(app, "name=Gamma&key=XYZ")).status).toBe(303);
});

test("old links still lead to the project after a restart", async () => {
  const path = join(mkdtempSync(join(tmpdir(), "db-")), "tracker.db");
  const uploadDir = mkdtempSync(join(tmpdir(), "uploads-"));
  const a = openDb(path);
  const before = createApp({ db: a, uploadDir });
  await post(before, "name=Alpha&key=ABC");
  await postKey(before, "ABC", "XYZ");
  a.close();

  const after = createApp({ db: openDb(path), uploadDir });

  await expectRedirect(after, "/projects/ABC", "/projects/XYZ");
});

// --- origin of form posts (CSRF) ---

const urlencoded = (body: string) => ({
  body,
  type: "application/x-www-form-urlencoded" as string | undefined,
});

const fileForm = () => {
  const form = new FormData();
  form.set("file", new File(["hello"], "note.txt"));
  // No content type here: `FormData` sets its own, with the boundary.
  return { body: form, type: undefined as string | undefined };
};

/** Every post route of the app, each with a body it accepts. */
const POSTS = [
  { path: "/projects", make: () => urlencoded("name=Website&key=WEB") },
  { path: "/projects/ABC/tickets", make: () => urlencoded("title=Two") },
  { path: "/projects/ABC/key", make: () => urlencoded("key=XYZ") },
  { path: "/projects/ABC/delete", make: () => urlencoded("") },
  { path: "/tickets/ABC-1", make: () => urlencoded("title=Changed&description=d") },
  { path: "/tickets/ABC-1/status", make: () => urlencoded("status=Done") },
  { path: "/tickets/ABC-1/priority", make: () => urlencoded("priority=Urgent") },
  { path: "/tickets/ABC-1/attachments", make: fileForm },
  { path: "/tickets/ABC-1/delete", make: () => urlencoded("") },
];

const postFrom = (
  app: ReturnType<typeof createApp>,
  { path, make }: (typeof POSTS)[number],
  headers: Record<string, string>,
) => {
  const { body, type } = make();
  return app.request(path, {
    method: "POST",
    headers: type ? { "content-type": type, ...headers } : headers,
    body,
  });
};

/** Everything a post can change, as the app shows it, plus the stored files. */
const snapshot = async (app: ReturnType<typeof createApp>, uploadDir: string) => ({
  pages: await Promise.all(
    ["/", "/projects/ABC", "/tickets/ABC-1"].map(async (path) =>
      (await app.request(path)).text(),
    ),
  ),
  files: readdirSync(uploadDir),
});

test.each(POSTS)("a post to $path from another origin changes nothing", async (route) => {
  const { app, uploadDir } = await withTicket();
  const before = await snapshot(app, uploadDir);

  const res = await postFrom(app, route, {
    origin: "https://evil.example",
    "sec-fetch-site": "cross-site",
  });

  expect(res.status).toBe(403);
  expect(await snapshot(app, uploadDir)).toEqual(before);
});

test.each(POSTS)("a post to $path from the app's own origin is accepted", async (route) => {
  const { app } = await withTicket();

  const res = await postFrom(app, route, { origin: OWN_ORIGIN, "sec-fetch-site": "same-origin" });

  expect(res.status).toBe(303);
});

test.each([
  ["another port", { origin: "http://localhost:4000", "sec-fetch-site": "same-site" }],
  ["an unknown origin", {}],
])("a delete from %s is rejected and keeps the project", async (_from, headers) => {
  const { app } = await withTicket();

  const res = await app.request("/projects/ABC/delete", { method: "POST", headers });

  expect(res.status).toBe(403);
  expect((await app.request("/projects/ABC")).status).toBe(200);
});

test("a delete from another origin keeps the ticket, its attachment and the file", async () => {
  const { app, uploadDir } = await withTicket();
  await upload(app, "ABC-1", new File(["data"], "a.txt"));
  const files = readdirSync(uploadDir);

  const res = await app.request("/tickets/ABC-1/delete", {
    method: "POST",
    headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
  });

  expect(res.status).toBe(403);
  expect((await app.request("/tickets/ABC-1")).status).toBe(200);
  expect(await (await app.request("/tickets/ABC-1/attachments/1")).text()).toBe("data");
  expect(readdirSync(uploadDir)).toEqual(files);
});
