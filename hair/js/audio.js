/* Hair Force One: little synthesized sound effects (Web Audio, no files),
 * and the hero's lines: your recordings, or the speech voice. */
(function () {
  "use strict";
  var HF = window.HF = window.HF || {};
  var ctx = null, enabled = true;

  function ac() {
    if (!enabled) return null;
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === "suspended" && ctx.resume) { try { ctx.resume(); } catch (e) { /* ignore */ } }
    return ctx;
  }

  function tone(freq, to, dur, type, vol, delay) {
    var c = ac();
    if (!c) return;
    var t0 = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || "square";
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(vol || 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol) {
    var c = ac();
    if (!c) return;
    var n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; g.gain.value = vol || 0.1;
    s.connect(g); g.connect(c.destination);
    s.start();
  }

  var coinFlip = false;
  var SOUNDS = {
    coin: function () { coinFlip = !coinFlip; tone(coinFlip ? 1568 : 1760, 0, 0.045, "triangle", 0.035); },
    bigly: function () { [262, 330, 392, 523].forEach(function (f, i) { tone(f, 0, 0.14, "sawtooth", 0.05, i * 0.06); }); tone(523, 1046, 0.35, "square", 0.04, 0.26); },
    "bigly-end": function () { tone(523, 262, 0.3, "triangle", 0.05); },
    fire: function () { tone(880, 220, 0.18, "square", 0.05); tone(196, 0, 0.22, "sawtooth", 0.05, 0.16); },
    build: function () { noise(0.08, 0.12); tone(150, 80, 0.1, "triangle", 0.09); },
    "no-build": function () { tone(160, 0, 0.07, "square", 0.03); },
    crumble: function () { noise(0.18, 0.05); },
    bricks: function () { tone(330, 0, 0.06, "square", 0.04); tone(494, 0, 0.08, "square", 0.04, 0.06); },
    elevator: function () { tone(1318, 0, 0.35, "sine", 0.07); tone(1046, 0, 0.45, "sine", 0.06, 0.18); },
    bonus: function () { tone(2093, 0, 0.06, "square", 0.04); tone(2637, 0, 0.12, "square", 0.04, 0.06); noise(0.05, 0.05); },
    "back-home": function () { tone(700, 900, 0.06, "sine", 0.02); },
    die: function () { tone(523, 98, 1.1, "square", 0.05); tone(392, 0, 0.12, "triangle", 0.05, 1.1); },
    clear: function () { [392, 523, 659, 784, 659, 784, 1046].forEach(function (f, i) { tone(f, 0, 0.12, "square", 0.05, i * 0.1); }); },
    life: function () { [784, 988, 1175, 1568].forEach(function (f, i) { tone(f, 0, 0.1, "triangle", 0.07, i * 0.08); }); },
    over: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0, 0.25, "triangle", 0.08, i * 0.22); }); },
    start: function () { [523, 523, 659, 784].forEach(function (f, i) { tone(f, 0, 0.1, "square", 0.045, i * 0.12); }); },
    move: function () { tone(440, 0, 0.03, "square", 0.03); },
    choose: function () { tone(660, 880, 0.08, "square", 0.04); }
  };

  // ---------- the hero's lines (see quotes.js) ----------
  // A line with a recording plays it; the rest are read out by the
  // browser's own speech voice. Nothing plays while Sound is off.

  var clip = null, clipGain = null;

  function speech() {
    try { return window.speechSynthesis || null; } catch (e) { return null; }
  }

  function speak(text) {
    var sp = speech();
    if (!sp || typeof window.SpeechSynthesisUtterance !== "function") return false;
    try {
      var u = new window.SpeechSynthesisUtterance(text);
      var voices = sp.getVoices ? sp.getVoices() : [];
      var v = null;
      for (var i = 0; i < voices.length && !v; i++) if (/^en-US/i.test(voices[i].lang)) v = voices[i];
      for (var k = 0; k < voices.length && !v; k++) if (/^en/i.test(voices[k].lang)) v = voices[k];
      if (v) u.voice = v;
      u.rate = 1.05;
      u.volume = 0.9;
      sp.cancel();
      sp.speak(u);
      return true;
    } catch (e) { return false; }
  }

  function hush() {
    var sp = speech();
    if (sp) { try { sp.cancel(); } catch (e) { /* ignore */ } }
    if (clip) { try { clip.pause(); } catch (e) { /* ignore */ } clip = null; }
    if (clipGain) { try { clipGain.disconnect(); } catch (e) { /* ignore */ } clipGain = null; }
  }

  // Evens out a recording's loudness. Through Web Audio when it is running,
  // which can turn a quiet clip up; otherwise the element's own volume,
  // which can only turn it down.
  function level(el, gain) {
    var c = ac();
    if (c && c.state === "running" && c.createMediaElementSource && c.createGain) {
      try {
        var src = c.createMediaElementSource(el), g = c.createGain();
        g.gain.value = gain;
        src.connect(g); g.connect(c.destination);
        clipGain = g;
        return;
      } catch (e) { /* fall back to the element's volume */ }
    }
    try { el.volume = Math.max(0, Math.min(1, gain)); } catch (e) { /* ignore */ }
  }

  function say(q) {
    if (!enabled || !q) return;
    hush();
    var rec = q.clip;
    if (rec && typeof rec === "string") rec = { src: rec, gain: 1 };
    if (rec && rec.src && typeof window.Audio === "function") {
      try {
        var el = new window.Audio(rec.src);
        clip = el;
        level(el, rec.gain || 1);
        var fallback = function () { if (clip === el) { clip = null; speak(q.text); } };
        el.addEventListener("error", fallback);
        var p = el.play();
        if (p && p.catch) p.catch(fallback);
        return;
      } catch (e) { clip = null; }
    }
    speak(q.text);
  }

  HF.audio = {
    play: function (name) { if (enabled && SOUNDS[name]) { try { SOUNDS[name](); } catch (e) { /* ignore */ } } },
    unlock: function () {
      ac();
      // Some browsers load their voices late; asking now has them ready.
      var sp = speech();
      if (sp && sp.getVoices) { try { sp.getVoices(); } catch (e) { /* ignore */ } }
    },
    setEnabled: function (on) { enabled = !!on; if (!enabled) hush(); },
    say: say,
    hush: hush
  };
})();
