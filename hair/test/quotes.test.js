// The hero's lines. Run with: node --test  (from the hair folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Q = require("../js/quotes.js");

const HAIR = path.join(__dirname, "..");

test("every line has an id, its words and who said it", () => {
  const ids = new Set();
  for (const q of Q.LIST) {
    assert.match(q.id, /^[a-z]+$/);
    assert.ok(!ids.has(q.id), "duplicate id " + q.id);
    ids.add(q.id);
    assert.ok(q.text.length >= 5 && q.text.length < 180, q.id + " text length " + q.text.length);
    if (q.source) assert.ok(q.source.length > 4 && q.source.length < 60, q.id + " source length " + q.source.length);
    const by = Q.credit(q);
    assert.ok(by.startsWith("— ") && by.length < 70, q.id + " credit " + by);
  }
  assert.ok(Q.LIST.length >= 12, "enough lines to go round");
});

test("the quotes keep their sources; captions that may not be Trump don't say they are", () => {
  assert.equal(Q.credit(Q.LIST.find((q) => q.id === "grab")), "— Donald Trump, Access Hollywood tape, recorded 2005");
  assert.equal(Q.credit(Q.LIST.find((q) => q.id === "fired")), "— Donald Trump");
  assert.equal(Q.credit(Q.LIST.find((q) => q.id === "gabe")), "— from your clips");
});

test("every recording in the clips folder is used once, and every clip is there", () => {
  const files = fs.readdirSync(path.join(HAIR, "clips")).filter((f) => /\.(mp3|m4a|ogg|wav)$/i.test(f)).sort();
  const used = Object.values(Q.CLIPS).map((c) => (typeof c === "string" ? c : c.src));
  assert.equal(new Set(used).size, used.length, "a clip used twice");
  assert.deepEqual(used.map((s) => s.replace(/^clips\//, "")).sort(), files);
  for (const [id, c] of Object.entries(Q.CLIPS)) {
    assert.ok(Q.LIST.some((q) => q.id === id), "clip for a line that doesn't exist: " + id);
    assert.ok(/^clips\/[a-z0-9-]+\.mp3$/.test(c.src), id + " plays in the Xbox browser: " + c.src);
    assert.ok(c.gain >= 0.25 && c.gain <= 8, id + " gain " + c.gain);
    assert.ok(c.secs > 0 && c.secs < 60, id + " secs " + c.secs);
  }
});

test("every line has a recording: nothing is left to a computer voice", () => {
  Q.LIST.forEach((q) => assert.ok(q.clip && q.clip.src, q.id + " has no recording"));
  for (const id of ["grab", "fifth", "words"]) assert.ok(Q.LIST.find((q) => q.id === id).clip, id + " has its recording");
  for (const id of ["windmill", "covfefe", "wall", "barbie", "important"]) assert.ok(!Q.LIST.some((q) => q.id === id), id + " should be gone");
  assert.ok(!Q.CLIPS.barbie, "the Barbie Girl clip is gone");
  assert.ok(!Object.values(Q.CLIPS).some((c) => /lip-reading/.test(c.src)), "no lip-reading clips");
});

test("each line stays up long enough to read, and not forever", () => {
  Q.LIST.forEach((q) => {
    const t = Q.showFor(q);
    assert.ok(t >= 3.5 && t <= 8, q.id + " " + t);
    const v = Q.showFor(q, true);
    assert.ok(v >= t && v <= 12, q.id + " voiced " + v);
    if (q.clip && q.clip.secs + 0.5 <= 12) assert.ok(v >= q.clip.secs, q.id + " bubble outlasts its clip");
  });
});

test("clearing a stage always plays win so much, and nothing else ever does", () => {
  assert.deepEqual(Q.RESERVED, { clear: "winning" });
  assert.ok(Q.LIST.some((q) => q.id === "winning"));
  const next = Q.dealer();
  for (let i = 0; i < 300; i++) {
    assert.equal(next("clear").id, "winning");
    for (const m of ["fire", "bigly", "bonus", "bricks"]) assert.notEqual(next(m).id, "winning", m);
  }
});

test("every other moment gets a random clip: all of them come round, never twice in a row", () => {
  const others = Q.LIST.filter((q) => q.id !== "winning");
  const moments = ["fire", "bigly", "bonus", "bricks"];
  // Random, not a fixed order: two decks dealt from different seeds differ.
  const deal = (seed) => {
    const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const next = Q.dealer(rng);
    return Array.from({ length: others.length }, (_, i) => next(moments[i % 4]).id).join();
  };
  assert.notEqual(deal(11), deal(12));
  let seed = 11;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const next = Q.dealer(rng);
  // The same moment, again and again, still gets a different clip each time.
  const bigly = new Set();
  for (let i = 0; i < others.length; i++) bigly.add(next("bigly").id);
  assert.equal(bigly.size, others.length, "a cheeseburger gets every clip in turn, not a few");
  let last = null;
  const seen = new Set();
  for (let i = 0; i < 2000; i++) {
    const q = next(moments[Math.floor(rng() * moments.length)]);
    assert.ok(q && q.clip, "always one of your clips");
    assert.notEqual(q, last, "same clip twice in a row at " + i);
    last = q;
    seen.add(q.id);
  }
  assert.equal(seen.size, others.length, "every clip comes round");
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
