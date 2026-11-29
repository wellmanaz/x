// The hero's lines. Run with: node --test  (from the hair folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Q = require("../js/quotes.js");

test("every line has an id, its words and where it is from", () => {
  const ids = new Set();
  for (const q of Q.LIST) {
    assert.match(q.id, /^[a-z]+$/);
    assert.ok(!ids.has(q.id), "duplicate id " + q.id);
    ids.add(q.id);
    assert.ok(q.text.length > 8 && q.text.length < 180, q.id + " text length " + q.text.length);
    assert.ok(q.source.length > 4 && q.source.length < 60, q.id + " source length " + q.source.length);
  }
  assert.ok(Q.LIST.length >= 12, "enough lines to go round");
});

test("no recordings ship: every line is read by the speech voice", () => {
  assert.deepEqual(Object.keys(Q.CLIPS), []);
  Q.LIST.forEach((q) => assert.equal(q.clip, null));
});

test("each line stays up long enough to read, and not forever", () => {
  Q.LIST.forEach((q) => {
    const t = Q.showFor(q);
    assert.ok(t >= 3.5 && t <= 8, q.id + " " + t);
  });
});

test("lines are dealt like cards: all of them before any comes round again, never twice in a row", () => {
  let seed = 7;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const next = Q.picker(rng);
  const n = Q.LIST.length;
  let last = null;
  for (let round = 0; round < 10; round++) {
    const seen = new Set();
    for (let i = 0; i < n; i++) {
      const q = next();
      assert.notEqual(q, last, "same line twice in a row");
      assert.ok(!seen.has(q.id), "repeated within a round: " + q.id);
      seen.add(q.id);
      last = q;
    }
    assert.equal(seen.size, n);
  }
});
