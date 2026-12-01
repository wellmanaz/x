/* Hair Force One: the background music, made on the spot with Web Audio
 * (no files). All three pieces are written for this game.
 *
 *   intro   a short fanfare while the hero waits at the start of a stage
 *   siren   a rising and falling wail over a soft bass, while he plays;
 *           it speeds up and climbs as the gold runs out
 *   bigly   a fast, jumpy loop while a cheeseburger lasts, faster still
 *           in its last two seconds
 *
 * The music sinks down while one of your clips plays, so the clip stays
 * clear, and it is silent on the title, in menus, and while he is caught
 * or between stages. Sound off turns it off too; Music in the settings
 * turns off just the music.
 */
(function (root, factory) {
  var M = factory();
  if (typeof module === "object" && module.exports) module.exports = M;
  else { root.HF = root.HF || {}; root.HF.music = M; }
})(this, function () {
  "use strict";

  // "A4" -> 440, "C#5" -> 554.37, "Bb3" -> 233.08
  var SEMI = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
  function hz(name) {
    var m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) return NaN;
    var n = SEMI[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + (Number(m[3]) - 4) * 12;
    return 440 * Math.pow(2, n / 12);
  }

  var VOLUME = 0.9;     // the whole of the music, under the sound effects
  var DUCK = 0.22;      // how far it sinks while a clip plays
  var AHEAD = 0.25;     // seconds of music scheduled ahead of time

  // A fanfare: [step, note, steps long]. 14 steps of 0.1 s, so it is done
  // before the 1.6 s wait at the start of a stage is over.
  var INTRO = {
    step: 0.1, steps: 14,
    lead: [[0, "C5", 1], [1, "G4", 1], [2, "C5", 1], [3, "E5", 1], [4, "G5", 2], [6, "E5", 1],
           [7, "G5", 1], [8, "A5", 1], [9, "B5", 1], [10, "C6", 4]],
    bass: [[0, "C3", 2], [2, "G2", 2], [4, "C3", 2], [6, "E3", 2], [8, "G2", 2], [10, "C3", 4]],
    drum: [0, 4, 8, 10]
  };

  // The wail: each step is half a sweep, low to high or high to low, with a
  // bass note under it. Four speeds, from a full maze to the last few coins.
  var SIREN = {
    half: [0.44, 0.37, 0.3, 0.24],     // seconds per half sweep
    low: [330, 349, 370, 392],         // Hz at the bottom of the sweep
    high: [523, 554, 587, 622],        // Hz at the top
    bass: ["E2", "E2", "C2", "D2"]
  };
  // How much of the gold is left when each faster speed starts.
  var LEVELS = [0.6, 0.35, 0.15];

  // Cheeseburger time: a run of quick notes, E minor then F major, with a
  // bass note every four.
  var BIGLY = {
    step: 0.085, hurryStep: 0.065, hurryAt: 2,
    lead: ["E5", "G5", "B5", "G5", "E5", "G5", "B5", "G5", "F5", "A5", "C6", "A5", "F5", "A5", "C6", "A5"],
    bass: ["E3", "E3", "F3", "F3"]
  };

  function level(coinsLeft, coins) {
    var f = coins > 0 ? coinsLeft / coins : 1;
    for (var i = 0; i < LEVELS.length; i++) if (f > LEVELS[i]) return i;
    return LEVELS.length;
  }

  // What should be playing. s: { music, screen, menuOpen, mode, bigly,
  // coinsLeft, coins, intro } where intro is an id for this stage's fanfare,
  // or null once it has had its turn.
  function want(s) {
    if (!s || s.music === false || s.screen !== "game" || s.menuOpen) return null;
    if (s.mode === "ready") return s.intro != null ? { track: "intro", id: s.intro } : null;
    if (s.mode !== "play") return null;
    if (s.bigly > 0) return { track: "bigly", hurry: s.bigly <= BIGLY.hurryAt };
    return { track: "siren", level: level(s.coinsLeft, s.coins) };
  }

  // ---------- playing it ----------

  // getCtx() gives a running AudioContext, or null when there is no sound.
  function createPlayer(getCtx) {
    var master = null, masterCtx = null, cur = null, introDone = null, ducked = false;

    function out(c) {
      if (!master || masterCtx !== c) {
        master = c.createGain();
        master.gain.value = VOLUME;
        master.connect(c.destination);
        masterCtx = c;
        ducked = false;
      }
      return master;
    }

    function note(c, sec, name, t, dur, type, vol) {
      var f = typeof name === "number" ? name : hz(name);
      if (!(f > 0)) return;
      var o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.setValueAtTime(vol, t + Math.max(0.011, dur * 0.6));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(sec.gain);
      o.start(t); o.stop(t + dur + 0.02);
      sec.notes++;
    }

    function drum(c, sec, t) {
      if (!c.createBuffer || !c.createBufferSource) return;
      var n = Math.floor((c.sampleRate || 44100) * 0.05), buf = c.createBuffer(1, n, c.sampleRate || 44100);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; g.gain.value = 0.05;
      s.connect(g); g.connect(sec.gain);
      s.start(t);
    }

    function section(c, name) {
      var o = out(c), g = c.createGain();
      g.gain.value = 1;
      g.connect(o);
      return { name: name, c: c, gain: g, at: c.currentTime + 0.03, i: 0, notes: 0, osc: null, oscGain: null };
    }

    // Fade out whatever is playing, and let go of it.
    function stop() {
      if (!cur) return;
      var s = cur, c = s.c;
      cur = null;
      try {
        var t = c.currentTime;
        if (s.gain.gain.cancelScheduledValues) s.gain.gain.cancelScheduledValues(t);
        s.gain.gain.setValueAtTime(s.gain.gain.value, t);
        s.gain.gain.linearRampToValueAtTime(0, t + 0.06);
        if (s.osc) s.osc.stop(t + 0.08);
      } catch (e) { /* ignore */ }
      var gone = s.gain;
      if (typeof setTimeout === "function") {
        var h = setTimeout(function () { try { gone.disconnect(); } catch (e) { /* ignore */ } }, 2500);
        if (h && h.unref) h.unref();
      }
    }

    function playIntro(c, id) {
      var s = section(c, "intro");
      var t0 = s.at, st = INTRO.step;
      INTRO.lead.forEach(function (n) { note(c, s, n[1], t0 + n[0] * st, n[2] * st * 0.95, "square", 0.035); });
      INTRO.bass.forEach(function (n) { note(c, s, n[1], t0 + n[0] * st, n[2] * st * 0.9, "triangle", 0.09); });
      INTRO.drum.forEach(function (k) { drum(c, s, t0 + k * st); });
      s.end = t0 + INTRO.steps * st;
      cur = s;
      introDone = id;
    }

    // One step of a loop, at time t. Returns how long the step lasts.
    function stepSiren(c, s, t, w) {
      var lv = Math.max(0, Math.min(SIREN.half.length - 1, w.level | 0));
      var half = SIREN.half[lv], lo = SIREN.low[lv], hi = SIREN.high[lv];
      if (!s.osc) {
        s.osc = c.createOscillator();
        s.oscGain = c.createGain();
        s.osc.type = "triangle";
        s.oscGain.gain.value = 0.045;
        s.osc.frequency.setValueAtTime(lo, t);
        s.osc.connect(s.oscGain); s.oscGain.connect(s.gain);
        s.osc.start(t);
      }
      var up = s.i % 2 === 0;
      s.osc.frequency.setValueAtTime(up ? lo : hi, t);
      s.osc.frequency.linearRampToValueAtTime(up ? hi : lo, t + half);
      note(c, s, SIREN.bass[s.i % SIREN.bass.length], t, half * 0.55, "triangle", 0.09);
      s.level = lv;
      return half;
    }

    function stepBigly(c, s, t, w) {
      var st = w.hurry ? BIGLY.hurryStep : BIGLY.step;
      note(c, s, BIGLY.lead[s.i % BIGLY.lead.length], t, st * 0.85, "square", 0.028);
      if (s.i % 4 === 0) note(c, s, BIGLY.bass[(s.i >> 2) % BIGLY.bass.length], t, st * 3.5, "triangle", 0.09);
      return st;
    }

    function update(w, talking) {
      var c = getCtx();
      if (!c) { stop(); return; }           // Sound off, or no sound yet
      if (cur && cur.c !== c) stop();
      var name = w ? w.track : null;

      if (name === "intro") {
        if (introDone !== w.id) { stop(); playIntro(c, w.id); }
      } else if (!cur || cur.name !== name) {
        stop();
        if (name === "siren" || name === "bigly") cur = section(c, name);
      }

      if (cur && cur.name !== "intro") {
        var now = c.currentTime;
        if (cur.at < now - 0.5) cur.at = now + 0.03;    // fell behind (a stall): pick up from now
        while (cur.at < now + AHEAD) {
          var len = cur.name === "siren" ? stepSiren(c, cur, cur.at, w) : stepBigly(c, cur, cur.at, w);
          cur.at += len;
          cur.i++;
        }
      }

      // Sink under a clip, come back up after it.
      var dip = !!talking;
      if (master && dip !== ducked) {
        ducked = dip;
        var t = c.currentTime;
        try {
          master.gain.cancelScheduledValues && master.gain.cancelScheduledValues(t);
          master.gain.setTargetAtTime(VOLUME * (dip ? DUCK : 1), t, dip ? 0.04 : 0.25);
        } catch (e) { master.gain.value = VOLUME * (dip ? DUCK : 1); }
      }
    }

    return {
      update: update,
      stop: stop,
      state: function () {
        return { track: cur ? cur.name : null, level: cur && cur.level != null ? cur.level : null,
                 steps: cur ? cur.i : 0, notes: cur ? cur.notes : 0, ducked: ducked };
      }
    };
  }

  return {
    hz: hz, VOLUME: VOLUME, DUCK: DUCK, INTRO: INTRO, SIREN: SIREN, BIGLY: BIGLY, LEVELS: LEVELS,
    level: level, want: want, createPlayer: createPlayer
  };
});
