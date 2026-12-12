import { test } from "node:test";
import assert from "node:assert/strict";
import { sum, subtract } from "../src/sum.js";

test("sum adds", () => assert.equal(sum(1, 2), 3));
test("subtract subtracts", () => assert.equal(subtract(5, 3), 2));
