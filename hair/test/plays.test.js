// The shared play count. Run with: node --test  (from the hair folder)
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../js/plays.js");

function fakeCounter(start) {
  const calls = [];
  let n = start;
  const fetchFn = (url, opts) => {
    calls.push({ url, method: opts.method, body: opts.body, headers: opts.headers });
    if (opts.method === "POST") n++;
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ plays: n, players: 1 }) });
  };
  return { calls, fetchFn };
}

test("numbers read with commas, and one game is singular", () => {
  assert.equal(P.format(0), "0");
  assert.equal(P.format(999), "999");
  assert.equal(P.format(1234), "1,234");
  assert.equal(P.format(1234567), "1,234,567");
  assert.equal(P.label(1), "1 GAME PLAYED");
  assert.equal(P.label(2500), "2,500 GAMES PLAYED");
  assert.equal(P.label(null), "");
});

test("loading reads the total; starting a game posts once and shows the new total", async () => {
  const c = fakeCounter(41);
  const plays = P.create(c.fetchFn, "https://counter.test/");
  assert.equal(plays.label(), "");
  await plays.load();
  assert.equal(plays.count, 41);
  const pending = plays.played();
  assert.equal(plays.count, 42, "the title moves on before the counter answers");
  await pending;
  assert.equal(plays.count, 42);
  assert.deepEqual(c.calls.map((x) => x.method), ["GET", "POST"]);
  assert.ok(c.calls.every((x) => x.url === "https://counter.test/"));
  // a simple request: no body and no headers, so no preflight
  assert.ok(c.calls.every((x) => x.body === undefined && x.headers === undefined));
});

test("no counter (offline, an error, or no fetch) leaves the count off and never throws", async () => {
  const none = P.create(undefined);
  assert.equal(await none.load(), null);
  await none.played();
  assert.equal(none.label(), "");

  const down = P.create(() => Promise.reject(new Error("offline")));
  await down.load();
  await down.played();
  assert.equal(down.label(), "");

  const broken = P.create(() => Promise.resolve({ ok: false, json: () => Promise.resolve({}) }));
  await broken.load();
  assert.equal(broken.count, null);

  const throws = P.create(() => { throw new Error("blocked"); });
  assert.equal(await throws.load(), null);
});

test("the game points at the Neon counter", () => {
  assert.match(P.URL, /^https:\/\/[a-z0-9-]+-plays\.compute\.[a-z0-9.-]+\.neon\.tech\/$/);
});
