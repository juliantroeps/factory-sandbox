import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, clamp } from "../src/sum.js";

test("sum adds", () => assert.equal(sum(1, 2), 3));

test("clamp returns min when value is below min", () =>
  assert.equal(clamp(-5, 0, 10), 0));
test("clamp returns max when value is above max", () =>
  assert.equal(clamp(15, 0, 10), 10));
test("clamp returns value when within range", () =>
  assert.equal(clamp(5, 0, 10), 5));
test("clamp from sum.js throws RangeError when min > max", () =>
  assert.throws(() => clamp(5, 10, 0), RangeError));
