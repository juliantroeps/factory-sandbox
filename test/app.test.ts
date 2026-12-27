import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createApp } from "../src/app";
import { openDb } from "../src/db";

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
    headers: { "content-type": "application/x-www-form-urlencoded" },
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
    headers: { "content-type": "application/x-www-form-urlencoded" },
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

const postEdit = (app: ReturnType<typeof createApp>, ref: string, body: string) =>
  app.request(`/tickets/${ref}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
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
