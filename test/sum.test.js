import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, divide } from "../src/sum.js";

test("sum adds", () => assert.equal(sum(1, 2), 3));
test("divide divides", () => assert.equal(divide(6, 3), 2));
test("divide by zero throws", () => assert.throws(() => divide(1, 0), RangeError));
