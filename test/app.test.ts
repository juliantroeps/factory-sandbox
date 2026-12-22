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
