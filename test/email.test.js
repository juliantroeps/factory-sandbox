import { test } from "node:test";
import assert from "node:assert/strict";
import { isValidEmail } from "../src/email.js";

test("accepts a minimal address", () =>
  assert.equal(isValidEmail("a@b.co"), true));
test("accepts dotted local part and subdomains", () =>
  assert.equal(isValidEmail("first.last@sub.example.com"), true));

for (const value of [undefined, null, 42, {}, ["a@b.co"]]) {
  test(`rejects non-string ${JSON.stringify(value)}`, () =>
    assert.equal(isValidEmail(value), false));
}

test("rejects empty string", () => assert.equal(isValidEmail(""), false));
test("rejects missing @", () => assert.equal(isValidEmail("ab.co"), false));
test("rejects repeated @ (adjacent)", () =>
  assert.equal(isValidEmail("a@@b.co"), false));
test("rejects repeated @ (separated)", () =>
  assert.equal(isValidEmail("a@b@c.co"), false));
test("rejects empty local part", () =>
  assert.equal(isValidEmail("@b.co"), false));
test("rejects empty domain", () => assert.equal(isValidEmail("a@"), false));

for (const value of [" a@b.co", "a @b.co", "a@b.co ", "a@b.\tco", "a@b.co\n"]) {
  test(`rejects whitespace in ${JSON.stringify(value)}`, () =>
    assert.equal(isValidEmail(value), false));
}

test("rejects domain without a dot", () =>
  assert.equal(isValidEmail("a@bco"), false));
test("rejects domain starting with a dot", () =>
  assert.equal(isValidEmail("a@.b.co"), false));
test("rejects domain ending with a dot", () =>
  assert.equal(isValidEmail("a@b.co."), false));
test("rejects empty label in domain", () =>
  assert.equal(isValidEmail("a@b..co"), false));
