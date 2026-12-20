/* Hair Force One: screens, menus, saving, and the main loop. */
(function () {
  "use strict";
  var HF = window.HF, E = HF.engine, R = HF.render, A = HF.audio, Q = HF.quotes, M = HF.music;
  var LAUNCHER = "../";
  var RES = 2;              // backing pixels per logical pixel (960x540 -> 1920x1080)
  var STEP = 1 / 60;

  var canvas = document.getElementById("game");
  var ctx = canvas.getContext("2d");
  canvas.width = 960 * RES;
  canvas.height = 540 * RES;

  function load(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key));
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function save(key, v) {
    try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage may be off */ }
  }

  var DIFFS = ["easy", "normal", "hard"];
  var settings = load("hf:settings", null) || {};
  if (DIFFS.indexOf(settings.difficulty) < 0) settings.difficulty = "normal";
  if (settings.lives !== 3 && settings.lives !== 5) settings.lives = 3;
  if (typeof settings.sound !== "boolean") settings.sound = true;
  if (typeof settings.music !== "boolean") settings.music = true;
  if (typeof settings.vibration !== "boolean") settings.vibration = true;   // phones only
  // Clips (saved as "quotes"): On plays your recordings, Off keeps them
  // quiet. They are sound only, with no text on screen. (A saved "voice"
  // from before the computer voice went is On; a saved "Text only", which
  // asked for no sound, is Off.)
  var QUOTE_MODES = ["on", "off"];
  var QUOTE_LABELS = { on: "On", off: "Off" };
  if (settings.quotes === "voice") settings.quotes = "on";
  if (settings.quotes === "text") settings.quotes = "off";
  if (QUOTE_MODES.indexOf(settings.quotes) < 0) settings.quotes = "on";
  A.setEnabled(settings.sound);
  var nextLine = Q.dealer();
  var music = M.createPlayer(A.live);
  var introN = 0;
  // The shared count of games played, for the title screen (plays.js).
  var plays = HF.plays.create(typeof window.fetch === "function" ? window.fetch.bind(window) : null);
  plays.load();

  var input = HF.input.create(window);
  // On a phone: swipe steering and a brick pad beside the maze (touch.js).
  var touch = HF.touch.create(document, window, canvas, {
    use: function () { input.useTouch(); },
    gesture: function () { A.unlock(); },
    // the way the hero is going (or facing, standing still), so a swipe
    // across it counts as a turn sooner
    heading: function () {
      var g = ui.game;
      if (ui.screen !== "game" || !g || !g.player) return null;
      var p = g.player, dx = p.dx || p.dy ? p.dx : p.face[0], dy = p.dx || p.dy ? p.dy : p.face[1];
      return dx < 0 ? "left" : dx > 0 ? "right" : dy < 0 ? "up" : dy > 0 ? "down" : null;
    }
  });
  touch.setBuzz(settings.vibration);
  input.attach(touch);
  var ui = {
    screen: "title",     // title | game | pause | over
    menu: null,          // open menu on top of the title or the game
    game: null,
    hi: Number(load("hf:hi", 0)) || 0,
    newHigh: false,
    popups: [],
    quote: null,         // the clip playing now (heard, not shown)
    clearPic: null,      // the picture up for a stage clear: { n: 1-5, t: seconds left }
    clearDeck: [],       // shuffled pictures; every picture appears once before the deck repeats
    lastClearPic: null,
    intro: null,         // the fanfare owed at the start of this stage
    acc: 0,
    last: null,
    t: 0,
    overT: 0
  };

  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------- menus ----------

  // phone: add Vibration, for a phone that can buzz (title Settings only,
  // so the pause menu stays short).
  function settingRows(phone) {
    var rows = [
      { id: "difficulty", label: "Difficulty", value: cap(settings.difficulty) },
      { id: "lives", label: "Lives", value: String(settings.lives) },
      { id: "sound", label: "Sound", value: settings.sound ? "On" : "Off" },
      { id: "music", label: "Music", value: settings.music ? "On" : "Off" },
      { id: "quotes", label: "Clips", value: QUOTE_LABELS[settings.quotes] }
    ];
    if (phone && input.device() === "touch" && touch.canBuzz) {
      rows.push({ id: "vibration", label: "Vibration", value: settings.vibration ? "On" : "Off" });
    }
    return rows;
  }

  function openMenu(kind) {
    ui.menu = { kind: kind, index: 0 };
    refreshMenu();
  }

  function refreshMenu() {
    var m = ui.menu;
    if (!m) return;
    if (m.kind === "pause") {
      m.title = "PAUSED";
      m.rows = [{ id: "resume", label: "Resume" }].concat(settingRows(), [
        { id: "restart", label: "Restart" },
        { id: "quit", label: "Quit to title" }
      ]);
      m.hint = "Difficulty and lives apply to the next game";
    } else {
      m.title = "SETTINGS";
      m.rows = settingRows(true).concat([{ id: "back", label: "Back" }]);
      m.hint = null;                     // the controls for this pad or keyboard
    }
    if (m.index >= m.rows.length) m.index = m.rows.length - 1;
  }

  function change(id, dir) {
    if (id === "difficulty") {
      var i = DIFFS.indexOf(settings.difficulty);
      settings.difficulty = DIFFS[(i + dir + DIFFS.length) % DIFFS.length];
    } else if (id === "lives") {
      settings.lives = settings.lives === 3 ? 5 : 3;
    } else if (id === "sound") {
      settings.sound = !settings.sound;
      A.setEnabled(settings.sound);
    } else if (id === "music") {
      settings.music = !settings.music;
    } else if (id === "vibration") {
      settings.vibration = !settings.vibration;
      touch.setBuzz(settings.vibration);
      if (settings.vibration) touch.buzz("build", true);   // a sample
    } else if (id === "quotes") {
      var q = QUOTE_MODES.indexOf(settings.quotes);
      settings.quotes = QUOTE_MODES[(q + dir + QUOTE_MODES.length) % QUOTE_MODES.length];
      if (settings.quotes === "off") { A.hush(); ui.quote = null; }
    } else return false;
    save("hf:settings", settings);
    refreshMenu();
    A.play("move");
    return true;
  }

  function closeMenu() {
    ui.menu = null;
    if (ui.screen === "pause") ui.screen = "game";
    input.forget();
  }

  function menuInput(inp) {
    var m = ui.menu, row = m.rows[m.index];
    if (inp.nav === "up") { m.index = (m.index + m.rows.length - 1) % m.rows.length; A.play("move"); return; }
    if (inp.nav === "down") { m.index = (m.index + 1) % m.rows.length; A.play("move"); return; }
    if (inp.nav === "left") { change(row.id, -1); return; }
    if (inp.nav === "right") { change(row.id, 1); return; }
    if (inp.pressed.b || inp.pressed.menu) { closeMenu(); return; }
    if (inp.pressed.a) choose();
  }

  // The row picked: a setting steps to its next value, anything else runs.
  function choose() {
    var row = ui.menu.rows[ui.menu.index];
    if (change(row.id, 1)) return;
    A.play("choose");
    if (row.id === "resume" || row.id === "back") closeMenu();
    else if (row.id === "restart") { ui.menu = null; startGame(); }
    else if (row.id === "quit") { ui.menu = null; toTitle(); }
  }

  // A finger on a menu: a row is picked as it is touched, and a touch
  // outside the box closes it.
  function menuTap(lx, ly) {
    var hit = R.menuHit(ui.menu, lx, ly);
    if (hit === "outside") { closeMenu(); A.play("move"); }
    else if (typeof hit === "number") { ui.menu.index = hit; choose(); }
  }

  // ---------- screens ----------

  function startGame() {
    ui.game = E.createGame({ difficulty: settings.difficulty, lives: settings.lives });
    ui.screen = "game";
    ui.menu = null;
    ui.popups = [];
    ui.quote = null;
    ui.clearPic = null;
    A.hush();
    ui.acc = 0;
    ui.pend = null;
    ui.overT = 0;
    ui.newHigh = false;
    input.forget();
    input.claim();
    ui.intro = ++introN;
    // The music opens with its own fanfare; without it, a little jingle.
    if (!settings.music) A.play("start");
    plays.played();
  }

  function toTitle() {
    plays.load();
    ui.screen = "title";
    ui.menu = null;
    ui.game = null;
    ui.quote = null;
    ui.clearPic = null;
    A.hush();
    input.forget();
  }

  function pause() {
    ui.pend = null;
    if (ui.screen !== "game") return;
    ui.screen = "pause";
    A.hush();
    ui.clearPic = null;   // the win clip is cut off, so the picture goes too
    openMenu("pause");
    A.play("move");
  }

  function leave() {
    ui.leaving = true;
    window.location.href = LAUNCHER;
  }

  // B, Esc and the browser's own Back all come here.
  function back() {
    if (ui.menu) { closeMenu(); return; }
    if (ui.screen === "game") { pause(); return; }
    if (ui.screen === "over") { toTitle(); return; }
    if (ui.screen === "title") leave();
  }

  function saveHigh() {
    var g = ui.game;
    if (g && g.score > ui.hi) {
      ui.hi = g.score;
      ui.newHigh = true;
      save("hf:hi", ui.hi);
    }
  }

  // What a phone feels (Android only; see touch.js). Turns buzz in touch.js.
  var FEEL = { build: "build", "no-build": "no-build", die: "die", fire: "fire", bigly: "bigly",
    bonus: "bonus", bricks: "bricks", "extra-life": "life", clear: "clear" };

  function events(g) {
    for (var i = 0; i < g.events.length; i++) {
      var e = g.events[i];
      if (FEEL[e.type]) touch.buzz(FEEL[e.type]);
      switch (e.type) {
        case "score":
          ui.popups.push({ text: e.pts, label: e.label, x: e.x, y: e.y, t: e.label ? 1.4 : 1.1, color: e.pts >= 800 ? "#ffd447" : "#fff" });
          break;
        case "extra-life":
          ui.popups.push({ text: "EXTRA LIFE", x: g.player.x, y: g.player.y - 1, t: 1.6, color: "#8fe07a" });
          A.play("life");
          break;
        case "fire": A.play("fire"); blurt("fire"); break;
        case "bigly": A.play("bigly"); blurt("bigly"); break;
        case "bonus": A.play("bonus"); blurt("bonus", e.kind); break;
        case "bricks": A.play("bricks"); blurt("bricks"); break;
        case "clear": A.play("clear"); saveHigh(); blurt("clear"); showClearPic(); break;
        case "game-over": A.play("over"); break;
        case "stage": ui.intro = ++introN; break;
        default: A.play(e.type);
      }
    }
    g.events.length = 0;
  }

  // When he fires a chaser, eats anything but a plain coin, or clears a
  // stage, the hero blurts out one of your recordings (see quotes.js):
  // sound only, nothing on screen, and nothing while Clips or Sound is
  // off. A new one cuts off the one before, so two never play at once.
  function blurt(moment, kind) {
    if (settings.quotes === "off" || settings.sound === false) return;
    var q = nextLine(moment, kind);
    ui.quote = { q: q, t: Q.lasts(q) };
    A.say(q);
  }

  // Clearing a stage randomly puts up one of your pictures
  // (art/clear/c1-c5.webp). It stays up while "win so much" plays, and the next stage
  // waits for it; with Clips or Sound off it stays for the usual clear
  // pause. A, B, X, Y (Enter or Space, or a tap on a phone) skips it.
  var CLEAR_PICS = 5;
  function showClearPic() {
    if (ui.clearDeck.length === 0) {
      for (var i = 1; i <= CLEAR_PICS; i++) ui.clearDeck.push(i);
      for (var j = ui.clearDeck.length - 1; j > 0; j--) {
        var k = Math.floor(Math.random() * (j + 1));
        var swap = ui.clearDeck[j];
        ui.clearDeck[j] = ui.clearDeck[k];
        ui.clearDeck[k] = swap;
      }
      if (ui.clearDeck[0] === ui.lastClearPic) {
        swap = ui.clearDeck[0];
        ui.clearDeck[0] = ui.clearDeck[1];
        ui.clearDeck[1] = swap;
      }
    }
    var n = ui.clearDeck.shift();
    ui.lastClearPic = n;
    ui.clearPic = { n: n, t: ui.quote ? ui.quote.t : E.C.CLEAR_TIME };
  }

  function updateGame(inp, dt) {
    var g = ui.game;
    if (inp.pressed.menu || inp.pressed.esc) { pause(); return; }
    if (inp.pressed.clear) E.clearLevel(g);
    var hold = false;
    if (ui.clearPic) {
      ui.clearPic.t -= dt;
      var skip = inp.pressed.a || inp.pressed.b || inp.pressed.x || inp.pressed.y || inp.pressed.wall;
      if (skip) { ui.pend = null; inp = { held: inp.held, pressed: {} }; }
      if (skip || ui.clearPic.t <= 0 || g.mode !== "clear") ui.clearPic = null;
      // Hold on the clear screen, one step short of the next stage, until
      // the picture is done.
      else if (g.modeT + STEP >= E.C.CLEAR_TIME) hold = true;
    }
    // Presses wait for the next game step, so none is lost on a frame that
    // runs no step (a fast screen, or a frame that came early). A tap too
    // short to be held at a poll still counts as held for that step.
    var pend = ui.pend || (ui.pend = { wall: null, tap: null, left: false, right: false, up: false, down: false });
    if (inp.pressed.wall) pend.wall = inp.pressed.wall;   // Y up, A down, X left, B right
    ["up", "down", "left", "right"].forEach(function (d) {
      if (inp.pressed[d]) { pend[d] = true; pend.tap = d; }
    });
    ui.acc = hold ? 0 : Math.min(ui.acc + dt, STEP * 6);
    while (ui.acc >= STEP) {
      ui.acc -= STEP;
      E.step(g, {
        left: inp.held.left || pend.left, right: inp.held.right || pend.right,
        up: inp.held.up || pend.up, down: inp.held.down || pend.down,
        tap: pend.tap, wall: pend.wall
      }, STEP);
      ui.pend = pend = { wall: null, tap: null, left: false, right: false, up: false, down: false };
    }
    events(g);
    if (g.mode !== "ready") ui.intro = null;
    ui.popups.forEach(function (p) { p.t -= dt; });
    ui.popups = ui.popups.filter(function (p) { return p.t > 0; });
    if (ui.quote && (ui.quote.t -= dt) <= 0) ui.quote = null;
    if (g.mode === "over") {
      if (ui.quote) A.hush();
      ui.quote = null;
      ui.overT += dt;
      if (ui.overT > 1.4) { saveHigh(); ui.screen = "over"; input.forget(); }
    }
  }

  function update(inp, dt) {
    if (ui.menu) { menuInput(inp); return; }
    if (ui.screen === "title") {
      if (inp.pressed.a) startGame();
      else if (inp.pressed.menu || inp.pressed.y) { openMenu("settings"); A.play("move"); }
      else if (inp.pressed.b) back();
      return;
    }
    if (ui.screen === "game") { updateGame(inp, dt); return; }
    if (ui.screen === "over") {
      if (inp.pressed.a) startGame();
      else if (inp.pressed.b || inp.pressed.menu) toTitle();
    }
  }

  function draw() {
    ctx.setTransform(RES, 0, 0, RES, 0, 0);
    var info = { hi: ui.hi, popups: ui.popups, menuOpen: !!ui.menu, news: HF.NEWS, clearPic: ui.clearPic,
      device: input.device(), xbox: input.onXbox, plays: plays.label() };
    if (ui.screen === "title") {
      R.title(ctx, info, ui.t);
    } else {
      R.frame(ctx, ui.game, info, ui.t);
      if (ui.screen === "over") R.gameOver(ctx, { score: ui.game.score, hi: ui.hi, newHigh: ui.newHigh, device: info.device });
    }
    if (ui.menu) R.menu(ctx, ui.menu, info.device);
  }

  function frame(nowMs) {
    var dt = ui.last == null ? 0 : Math.min(0.1, Math.max(0, (nowMs - ui.last) / 1000));
    ui.last = nowMs;
    ui.t += dt;
    var inp = input.poll(nowMs);
    if (inp.pressed.a || inp.pressed.b || inp.pressed.x || inp.pressed.y) A.unlock();
    var byTouch = input.device() === "touch";
    // A phone turned upright mid-game pauses it; the page asks to be
    // turned back.
    if (byTouch && ui.screen === "game" && !ui.menu && touch.portrait()) pause();
    update(inp, dt);
    touch.show(!byTouch ? "off" : ui.menu ? "menu" : ui.screen);
    playMusic();
    draw();
  }

  function playMusic() {
    var g = ui.game;
    music.update(M.want({
      music: settings.music, screen: ui.screen, menuOpen: !!ui.menu,
      mode: g && g.mode, bigly: g && g.bigly, coinsLeft: g && g.coinsLeft, coins: g && g.maze.coins,
      intro: ui.intro
    }), A.talking());
  }

  function loop(now) {
    frame(now);
    window.requestAnimationFrame(loop);
  }

  // ---------- browser hooks ----------

  function byFinger(e) { return e.pointerType === "touch" || e.pointerType === "pen"; }
  var fullOnLift = false;
  canvas.addEventListener("pointerdown", function (e) {
    A.unlock();
    if (byFinger(e)) {
      input.useTouch();
      if (ui.menu) {
        var r = canvas.getBoundingClientRect();
        if (r.width && r.height) menuTap((e.clientX - r.left) * 960 / r.width, (e.clientY - r.top) * 540 / r.height);
        return;
      }
      // This tap starts a game: on a phone, go full screen as it lifts.
      fullOnLift = ui.screen === "title" || ui.screen === "over";
    }
    input.click();
  });
  // Sound, and full screen, may only start as a finger lifts.
  canvas.addEventListener("pointerup", function (e) {
    if (!byFinger(e)) return;
    A.unlock();
    if (fullOnLift && input.coarse) fullScreen();
    fullOnLift = false;
  });

  // iPhones start sound only as a touch ends.
  document.addEventListener("touchend", function () { A.unlock(); }, { passive: true });

  // Full screen and sideways, where the phone's browser allows it (not on
  // an iPhone); otherwise the game just sits in the middle of the page.
  function fullScreen() {
    var d = document, el = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) return;
    var ask = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!ask) return;
    function sideways() {
      try {
        var o = window.screen && window.screen.orientation;
        if (o && o.lock) { var p = o.lock("landscape"); if (p && p.catch) p.catch(function () { /* not allowed */ }); }
      } catch (e) { /* not allowed */ }
    }
    try {
      var p = ask.call(el, { navigationUI: "hide" });
      if (p && p.then) p.then(sideways, function () { /* not allowed */ });
      else sideways();
    } catch (e) { /* not allowed */ }
  }

  // Keep the browser's Back inside the game: it pauses, closes menus, and
  // only leaves for the launcher from the title screen.
  if (window.history && window.history.pushState) {
    try { window.history.pushState({ hf: 1 }, ""); } catch (e) { /* ignore */ }
    window.addEventListener("popstate", function () {
      back();
      if (!ui.leaving) { try { window.history.pushState({ hf: 1 }, ""); } catch (e) { /* ignore */ } }
    });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) pause();
  });
  window.addEventListener("pageshow", function () {
    ui.last = null;
    input.forget();
  });

  HF.app = {
    ui: ui, settings: settings, frame: frame, startGame: startGame, back: back, music: music, input: input, touch: touch, plays: plays,
    leave: function () { leave(); }
  };

  if (!window.HF_MANUAL) window.requestAnimationFrame(loop);
})();
