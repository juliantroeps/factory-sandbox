import { test } from "node:test";
import assert from "node:assert/strict";
import { clamp } from "../src/clamp.js";

test("clamp returns min when value is below min", () => {
  assert.equal(clamp(-5, 0, 10), 0);
});

test("clamp returns max when value is above max", () => {
  assert.equal(clamp(15, 0, 10), 10);
});

test("clamp returns value when within range", () => {
  assert.equal(clamp(5, 0, 10), 5);
});

test("clamp returns the bound when value equals it", () => {
  assert.equal(clamp(0, 0, 10), 0);
  assert.equal(clamp(10, 0, 10), 10);
});

test("clamp allows min equal to max", () => {
  assert.equal(clamp(7, 3, 3), 3);
});

test("clamp throws RangeError when min > max", () => {
  assert.throws(() => clamp(5, 10, 0), RangeError);
});
