import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, truncate, capitalize, wordCount } from "../src/strings.js";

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
test("capitalize upper-cases the first character only", () => {
  assert.equal(capitalize("hello World"), "Hello World");
  assert.equal(capitalize("Hello"), "Hello");
  assert.equal(capitalize("hELLO"), "HELLO");
});
test("capitalize returns empty string for empty string", () =>
  assert.equal(capitalize(""), ""));
test("capitalize throws TypeError for non-string", () => {
  assert.throws(() => capitalize(42), TypeError);
  assert.throws(() => capitalize(null), TypeError);
});

test("wordCount counts whitespace-separated words", () => {
  assert.equal(wordCount("hello world"), 2);
  assert.equal(wordCount("  one \t two\nthree  "), 3);
});
test("wordCount returns 0 for empty or all-whitespace string", () => {
  assert.equal(wordCount(""), 0);
  assert.equal(wordCount(" \t\n "), 0);
});
test("wordCount throws TypeError for non-string", () => {
  assert.throws(() => wordCount(42), TypeError);
  assert.throws(() => wordCount(null), TypeError);
});
