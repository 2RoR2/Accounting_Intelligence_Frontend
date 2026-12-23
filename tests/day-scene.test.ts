import test from "node:test";
import assert from "node:assert/strict";
import { firstName, greetingFor, sceneFor } from "../src/lib/day-scene";

test("the sky follows the hour: night, morning, noon, evening, night", () => {
  assert.deepEqual([0, 5, 6, 10, 11, 16, 17, 18, 19, 23].map(sceneFor),
    ["night", "night", "morning", "morning", "noon", "noon", "evening", "evening", "night", "night"]);
});

test("the greeting follows the hour and never says good night to someone arriving", () => {
  assert.deepEqual([3, 9, 12, 16, 17, 23].map(greetingFor),
    ["Good evening", "Good morning", "Good afternoon", "Good afternoon", "Good evening", "Good evening"]);
});

test("the greeting uses the first name, or says there", () => {
  assert.equal(firstName("  Aina Rahman "), "Aina");
  assert.equal(firstName(""), "there");
  assert.equal(firstName(null), "there");
});
