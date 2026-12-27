import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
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

// --- attachments ---

const appWithDir = () => {
  const uploadDir = mkdtempSync(join(tmpdir(), "uploads-"));
  return { app: createApp({ db: openDb(":memory:"), uploadDir }), uploadDir };
};

const upload = (app: ReturnType<typeof createApp>, ref: string, file?: File) => {
  const form = new FormData();
  if (file) form.set("file", file);
  return app.request(`/tickets/${ref}/attachments`, { method: "POST", body: form });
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
