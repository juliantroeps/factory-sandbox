import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, truncate } from "../src/strings.js";

test("slugify handles the example", () =>
  assert.equal(slugify("  Hello, World!  "), "hello-world"));
test("slugify collapses runs and strips edge dashes", () =>
  assert.equal(slugify("--a__b--"), "a-b"));
test("slugify throws TypeError for non-string", () => {
  assert.throws(() => slugify(42), TypeError);
  assert.throws(() => slugify(null), TypeError);
});

test("truncate returns text shorter than max unchanged", () =>
  assert.equal(truncate("hi", 5), "hi"));
test("truncate returns text unchanged at exactly max", () =>
  assert.equal(truncate("hello", 5), "hello"));
test("truncate shortens at max + 1", () => {
  const result = truncate("hello!", 5);
  assert.equal(result, "hell…");
  assert.equal(result.length, 5);
});
test("truncate throws TypeError for non-string", () => {
  assert.throws(() => truncate(42, 5), TypeError);
  assert.throws(() => truncate(null, 5), TypeError);
});
test("truncate throws RangeError for invalid max", () => {
  for (const max of [0, -1, 1.5, "5", NaN]) {
    assert.throws(() => truncate("hello", max), RangeError);
  }
});
