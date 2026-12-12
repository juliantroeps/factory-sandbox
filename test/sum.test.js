import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, multiply } from "../src/sum.js";

test("sum adds", () => assert.equal(sum(1, 2), 3));
test("multiply multiplies", () => assert.equal(multiply(3, 4), 12));
