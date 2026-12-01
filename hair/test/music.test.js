"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../js/music.js");
const E = require("../js/engine.js");

// A pretend Web Audio context that writes down what the music asks of it.
function fakeCtx() {
  const log = { osc: [], gains: [], started: 0, stopped: 0 };
  function param(v) {
    const p = { value: v, calls: [] };
    for (const k of ["setValueAtTime", "linearRampToValueAtTime", "exponentialRampToValueAtTime", "setTargetAtTime", "cancelScheduledValues"]) {
      p[k] = (...a) => { p.calls.push([k, ...a]); if (k === "setTargetAtTime" || k === "setValueAtTime") p.value = a[0]; };
    }
    return p;
  }
  const c = {
    state: "running", currentTime: 0, sampleRate: 8000, destination: { connect() {} }, log,
    createOscillator() {
      const o = { type: "", frequency: param(440), connect() {}, disconnect() {},
        start(t) { o.at = t; log.started++; }, stop(t) { o.end = t; log.stopped++; } };
      log.osc.push(o);
      return o;
    },
    createGain() { const g = { gain: param(1), connect() {}, disconnect() { g.gone = true; } }; log.gains.push(g); return g; },
    createBuffer(ch, n) { return { getChannelData: () => new Float32Array(n) }; },
    createBufferSource() { return { connect() {}, start() {} }; }
  };
  return c;
}

const play = (extra) => Object.assign({ music: true, screen: "game", menuOpen: false, mode: "play", bigly: 0, coinsLeft: 200, coins: 200, intro: null }, extra);

test("notes are in tune", () => {
  assert.equal(M.hz("A4"), 440);
  assert.ok(Math.abs(M.hz("C4") - 261.63) < 0.01);
  assert.ok(Math.abs(M.hz("Bb3") - 233.08) < 0.01);
  for (const n of [...M.INTRO.lead, ...M.INTRO.bass].map((x) => x[1]).concat(M.BIGLY.lead, M.BIGLY.bass, M.SIREN.bass)) {
    assert.ok(M.hz(n) > 40 && M.hz(n) < 2200, n);
  }
});

test("the fanfare is over before the stage starts", () => {
  assert.ok(M.INTRO.steps * M.INTRO.step <= E.C.READY_TIME - 0.1);
  for (const [s, , len] of M.INTRO.lead.concat(M.INTRO.bass)) assert.ok(s + len <= M.INTRO.steps);
});

test("the siren speeds up and climbs as the gold runs out", () => {
  const levels = [];
  for (let left = 300; left >= 0; left--) levels.push(M.level(left, 300));
  assert.equal(levels[0], 0);
  assert.equal(levels[levels.length - 1], M.SIREN.half.length - 1);
  for (let i = 1; i < levels.length; i++) assert.ok(levels[i] >= levels[i - 1], "never slows down as coins go");
  for (let i = 1; i < M.SIREN.half.length; i++) {
    assert.ok(M.SIREN.half[i] < M.SIREN.half[i - 1], "faster");
    assert.ok(M.SIREN.low[i] > M.SIREN.low[i - 1] && M.SIREN.high[i] > M.SIREN.high[i - 1], "higher");
  }
});

test("what plays when", () => {
  assert.equal(M.want(play({ screen: "title" })), null);
  assert.equal(M.want(play({ screen: "pause" })), null);
  assert.equal(M.want(play({ menuOpen: true })), null);
  assert.equal(M.want(play({ music: false })), null);
  assert.equal(M.want(play({ mode: "ready" })), null, "no fanfare after losing a life");
  assert.deepEqual(M.want(play({ mode: "ready", intro: 3 })), { track: "intro", id: 3 });
  assert.deepEqual(M.want(play()), { track: "siren", level: 0 });
  assert.deepEqual(M.want(play({ coinsLeft: 10 })), { track: "siren", level: 3 });
  assert.deepEqual(M.want(play({ bigly: 5 })), { track: "bigly", hurry: false });
  assert.deepEqual(M.want(play({ bigly: 1.5 })), { track: "bigly", hurry: true });
  for (const mode of ["dying", "clear", "over"]) assert.equal(M.want(play({ mode })), null, mode);
});

test("the player keeps a little music ahead of time and never runs away", () => {
  const c = fakeCtx(), p = M.createPlayer(() => c);
  p.update(M.want(play()), false);
  const first = p.state().steps;
  assert.equal(p.state().track, "siren");
  assert.ok(first >= 1 && first <= 2);
  for (let i = 0; i < 50; i++) p.update(M.want(play()), false);   // time stands still
  assert.equal(p.state().steps, first);
  for (let i = 0; i < 600; i++) { c.currentTime += 1 / 60; p.update(M.want(play()), false); }   // ten seconds
  const steps = p.state().steps;
  assert.ok(Math.abs(steps - 10 / M.SIREN.half[0]) <= 2, steps + " half sweeps in ten seconds");
  // One wailing oscillator for the whole run, plus a bass note a step.
  const long = c.log.osc.filter((o) => o.end == null);
  assert.equal(long.length, 1);
});

test("the siren plays faster near the end of the stage", () => {
  const count = (left) => {
    const c = fakeCtx(), p = M.createPlayer(() => c);
    for (let i = 0; i < 600; i++) { c.currentTime += 1 / 60; p.update(M.want(play({ coinsLeft: left })), false); }
    return p.state().steps;
  };
  assert.ok(count(20) > count(200) * 1.6);
});

test("a cheeseburger swaps the siren for its own loop, and back", () => {
  const c = fakeCtx(), p = M.createPlayer(() => c);
  const tick = (s, n) => { for (let i = 0; i < n; i++) { c.currentTime += 1 / 60; p.update(M.want(s), false); } };
  tick(play(), 60);
  const siren = c.log.osc.find((o) => o.end == null);
  tick(play({ bigly: 6 }), 60);
  assert.equal(p.state().track, "bigly");
  assert.ok(siren.end != null, "the siren stops");
  const n = p.state().steps;
  tick(play({ bigly: 1 }), 60);
  assert.ok(p.state().steps - n > 60 / 60 / M.BIGLY.step, "it hurries at the end");
  tick(play(), 10);
  assert.equal(p.state().track, "siren");
});

test("the fanfare plays once per stage, and the music stops when it should", () => {
  const c = fakeCtx(), p = M.createPlayer(() => c);
  p.update(M.want(play({ mode: "ready", intro: 1 })), false);
  assert.equal(p.state().track, "intro");
  const notes = c.log.started;
  assert.ok(notes >= M.INTRO.lead.length + M.INTRO.bass.length);
  for (let i = 0; i < 30; i++) { c.currentTime += 1 / 60; p.update(M.want(play({ mode: "ready", intro: 1 })), false); }
  assert.equal(c.log.started, notes, "not again for the same stage");
  p.update(M.want(play({ screen: "pause" })), false);
  assert.equal(p.state().track, null);
  p.update(M.want(play({ mode: "ready", intro: 1 })), false);
  assert.equal(p.state().track, null, "back from pause: not again");
  p.update(M.want(play({ mode: "ready", intro: 2 })), false);
  assert.equal(p.state().track, "intro", "the next stage has its own");
});

test("the music sinks under a clip and comes back after", () => {
  const c = fakeCtx(), p = M.createPlayer(() => c);
  p.update(M.want(play()), false);
  const master = c.log.gains[0];
  assert.equal(master.gain.value, M.VOLUME);
  p.update(M.want(play()), true);
  assert.ok(p.state().ducked);
  assert.ok(Math.abs(master.gain.value - M.VOLUME * M.DUCK) < 1e-9);
  p.update(M.want(play()), false);
  assert.equal(master.gain.value, M.VOLUME);
});

test("no sound, no music; turning Sound off stops the wail", () => {
  const c = fakeCtx();
  let on = true;
  const p = M.createPlayer(() => (on ? c : null));
  p.update(M.want(play()), false);
  const siren = c.log.osc.find((o) => o.end == null);
  on = false;
  p.update(M.want(play()), false);
  assert.equal(p.state().track, null);
  assert.ok(siren.end != null);
  const made = c.log.osc.length;
  for (let i = 0; i < 20; i++) { c.currentTime += 0.1; p.update(M.want(play()), false); }
  assert.equal(c.log.osc.length, made, "nothing new while off");
});

test("the title's latest-update note is there and short", () => {
  const NEWS = require("../js/news.js");
  assert.ok(NEWS.date && NEWS.text, "date and text");
  assert.ok(NEWS.text.length <= 130, NEWS.text.length + " characters");
  assert.ok(!/[<>]/.test(NEWS.text));
});
