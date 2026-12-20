// Browser smoke run for Hair Force One, without a real browser:
// loads index.html in jsdom, draws with @napi-rs/canvas, and drives the
// game with a fake Xbox controller and the keyboard.
//
//   npm i jsdom @napi-rs/canvas        (anywhere; set SMOKE_DEPS to that folder)
//   SMOKE_DEPS=/path/to/node_modules node tools/smoke.js [screenshot-dir]
"use strict";
const path = require("path");
const fs = require("fs");
const deps = process.env.SMOKE_DEPS || path.join(__dirname, "..", "node_modules");
const { JSDOM } = require(path.join(deps, "jsdom"));
const { createCanvas, loadImage } = require(path.join(deps, "@napi-rs/canvas"));

const shots = process.argv[2] || null;
if (shots) fs.mkdirSync(shots, { recursive: true });

let passed = 0, failed = 0;
function check(name, ok, extra) {
  if (ok) { passed++; console.log("ok   " + name); }
  else { failed++; console.log("FAIL " + name + (extra ? "  (" + extra + ")" : "")); }
}

const ROOT = path.join(__dirname, "..");
const BASE = "https://example.test/x/hair/";

// The page with its own <script src> files inlined, so no loader is needed.
function pageHtml() {
  return fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace(
    /<script src="([^"?]+)(\?[^"]*)?"><\/script>/g,
    (m, src) => "<script>\n" + fs.readFileSync(path.join(ROOT, src), "utf8") + "\n</script>");
}

function makePad() {
  const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  return {
    index: 0, id: "Xbox Wireless Controller (STANDARD GAMEPAD)", mapping: "standard", connected: true,
    buttons, axes: [0, 0, 0, 0],
    set(i, on) { buttons[i].pressed = on; buttons[i].value = on ? 1 : 0; }
  };
}

(async function main() {
  const pad = makePad();
  let padOn = false;
  const spoken = [];
  const played = [];           // recordings the game started
  const buzzes = [];           // what the phone was asked to vibrate
  const gains = [];            // the level each one was set to
  let clipFails = false;       // make the next recordings refuse to play
  const voiced = () => played.length;
  const contexts = [];         // the sound, whose clock the frames move on
  const dom = new JSDOM(pageHtml(), {
    runScripts: "dangerously",
    pretendToBeVisual: true,
    url: BASE,
    beforeParse(window) {
      window.HF_MANUAL = true;
      window.HTMLCanvasElement.prototype.getContext = function () {
        if (!this._real) this._real = createCanvas(this.width || 300, this.height || 150);
        return this._real.getContext("2d");
      };
      // A speech voice that writes down what it is asked to say.
      window.SpeechSynthesisUtterance = function (text) { this.text = text; };
      window.speechSynthesis = {
        getVoices: () => [{ lang: "en-US", name: "Test voice" }],
        speak: (u) => spoken.push(u.text),
        cancel: () => {}
      };
      // Recordings: write down which file plays, and whether it was paused.
      function FakeAudio(src) { this.src = src; this.paused = true; this.volume = 1; this.on = {}; played.push(this); }
      FakeAudio.prototype.addEventListener = function (t, f) { (this.on[t] = this.on[t] || []).push(f); };
      FakeAudio.prototype.play = function () {
        this.paused = false;
        return clipFails ? Promise.reject(new Error("not allowed")) : Promise.resolve();
      };
      FakeAudio.prototype.pause = function () { this.paused = true; };
      Object.defineProperty(window, "Audio", { value: FakeAudio, configurable: true, writable: true });
      // A Web Audio context that is running, for the sound effects and the
      // level each recording plays at.
      function param() {
        const p = { value: 1 };
        for (const k of ["setValueAtTime", "linearRampToValueAtTime", "exponentialRampToValueAtTime", "cancelScheduledValues"]) p[k] = () => {};
        p.setTargetAtTime = (v) => { p.value = v; };
        return p;
      }
      function node(extra) { return Object.assign({ connect() {}, disconnect() {}, start() {}, stop() {} }, extra); }
      window.AudioContext = function () {
        this.state = "running"; this.currentTime = 0; this.sampleRate = 44100; this.destination = node();
        contexts.push(this);
      };
      Object.assign(window.AudioContext.prototype, {
        resume() { return Promise.resolve(); },
        createOscillator() { return node({ type: "", frequency: param() }); },
        createGain() { const g = node({ gain: param() }); gains.push(g); return g; },
        createBuffer(ch, n) { return { getChannelData: () => new Float32Array(n) }; },
        createBufferSource() { return node({ buffer: null }); },
        createMediaElementSource(el) { return node({ el }); }
      });
      // An Android-style vibration motor that writes down each pattern.
      Object.defineProperty(window.navigator, "vibrate", {
        value: (pattern) => { buzzes.push(pattern); return true; }, configurable: true
      });
      Object.defineProperty(window.navigator, "getGamepads", {
        value: () => (padOn ? [pad, null, null, null] : [null, null, null, null])
      });
    }
  });
  const w = dom.window;
  await new Promise((res) => {
    if (w.document.readyState === "complete") res();
    else w.addEventListener("load", res);
  });
  const errors = [];
  w.addEventListener("error", (e) => errors.push(e.message));

  const app = w.HF.app, E = w.HF.engine, ui = app.ui;
  let now = 1000;
  function frames(n) {
    for (let i = 0; i < n; i++) {
      now += 1000 / 60;
      contexts.forEach((c) => { c.currentTime += 1 / 60; });
      app.frame(now);
    }
  }
  const tune = () => app.music.state().track;
  function tap(i) { pad.set(i, true); frames(2); pad.set(i, false); frames(2); }
  function key(k, type) { w.dispatchEvent(new w.KeyboardEvent(type || "keydown", { key: k, bubbles: true })); }
  function shot(name) {
    if (!shots) return;
    const c = w.document.getElementById("game")._real;
    fs.writeFileSync(path.join(shots, name + ".png"), c.toBuffer("image/png"));
  }

  check("scripts loaded", !!(app && E && w.HF.render && w.HF.input && w.HF.audio && w.HF.MAZES));
  frames(5);
  check("starts on the title screen", ui.screen === "title");
  shot("01b-title-without-picture");

  // The title picture: jsdom loads no images, so hand it the real file.
  const ref = (fs.readFileSync(path.join(ROOT, "js", "render.js"), "utf8").match(/"(art\/[^"?]+)/) || [])[1];
  const artFile = ref && path.join(ROOT, ref);
  check("the title picture the page asks for is in the folder", !!artFile && fs.existsSync(artFile), ref);
  check("and it is web-sized", !!artFile && fs.existsSync(artFile) && fs.statSync(artFile).size < 300 * 1024);
  if (artFile && fs.existsSync(artFile)) {
    w.HF.render.art.title = await loadImage(fs.readFileSync(artFile));
    frames(5);
    check("the title draws the picture", ui.screen === "title" && w.HF.render.art.title.width > 0);
  }

  // The hero picture, cut from the title art, drawn sharp in the maze.
  const heroRef = (fs.readFileSync(path.join(ROOT, "js", "render.js"), "utf8").match(/loadArt\("hero",\s*"(art\/[^"?]+)/) || [])[1];
  const heroFile = heroRef && path.join(ROOT, heroRef);
  check("the hero picture the page asks for is in the folder", !!heroFile && fs.existsSync(heroFile), heroRef);
  let heroPic = null;
  if (heroFile && fs.existsSync(heroFile)) {
    heroPic = await loadImage(fs.readFileSync(heroFile));
    check("and it is small, but sharp enough for a TV", fs.statSync(heroFile).size < 60 * 1024 &&
      heroPic.width >= 300 && heroPic.width > heroPic.height,
      fs.statSync(heroFile).size + " bytes, " + heroPic.width + "x" + heroPic.height);
    w.HF.render.art.hero = heroPic;
  }
  // Watch the hero picture being drawn, and which way he faces.
  const gctx = w.document.getElementById("game").getContext("2d");
  const realDraw = gctx.drawImage.bind(gctx);
  const heroDraws = { n: 0, facing: 0, glow: 0, w: 0 };
  gctx.drawImage = function (img, ...rest) {
    const m = heroPic && img === heroPic ? gctx.getTransform() : null;
    if (m && Math.hypot(m.a, m.b) > 1.5) {      // the hero himself, not the little lives along the side
      heroDraws.n++; heroDraws.facing = Math.sign(m.a); heroDraws.glow = gctx.shadowBlur;
      heroDraws.w = Math.hypot(m.a, m.b) * rest[2];
    }
    return realDraw(img, ...rest);
  };
  // Dashed lines drawn (the old wall-spot box that followed the hero was one).
  const realDash = gctx.setLineDash.bind(gctx);
  let dashes = 0;
  gctx.setLineDash = function (seg) { if (seg && seg.length) dashes++; return realDash(seg); };
  // Directions for whoever is playing: a PC with no controller gets the
  // keyboard's, a controller (or an Xbox) gets the pad's.
  const said2 = [];
  const realFill = gctx.fillText.bind(gctx), realStroke2 = gctx.strokeText.bind(gctx);
  gctx.fillText = (str, ...r) => { said2.push(String(str)); return realFill(str, ...r); };
  gctx.strokeText = (str, ...r) => { said2.push(String(str)); return realStroke2(str, ...r); };
  frames(100);   // let the little hero slide along the coins a way
  shot("01-title");
  check("on a PC with no controller the title gives keyboard directions", app.input.device() === "keys" &&
    said2.includes("Press Enter to start") && said2.includes("Drop a wall: I up, K down, J left, L right") &&
    said2.some((x) => /Arrows or WASD: move/.test(x)) && said2.some((x) => /Plug it in/.test(x)) &&
    !said2.some((x) => /Use game controls/.test(x)));
  gctx.fillText = realFill; gctx.strokeText = realStroke2;
  const fakeWin = (ua) => ({ navigator: { userAgent: ua, getGamepads: () => [] }, addEventListener() {}, performance: { now: () => 0 } });
  const xboxWin = { navigator: { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0", getGamepads: () => [] }, ls: {},
    addEventListener(t, f) { (this.ls[t] = this.ls[t] || []).push(f); }, performance: { now: () => 0 } };
  const xboxIn = w.HF.input.create(xboxWin);
  (xboxWin.ls.keydown || []).forEach((f) => f({ key: "ArrowDown", repeat: false, preventDefault() {} }));
  check("on an Xbox, keys the controller may send keep the controller directions", xboxIn.device() === "pad");
  check("Edge on an Xbox gets controller directions from the start",
    w.HF.input.create(fakeWin("Mozilla/5.0 (Windows NT 10.0; Win64; x64; Xbox; Xbox Series X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0")).device() === "pad" &&
    w.HF.input.create(fakeWin("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0")).device() === "keys");
  const newsCtx = w.document.getElementById("game").getContext("2d");
  const news = w.HF.render.newsLines(newsCtx, w.HF.NEWS, w.HF.render.NEWS_W);
  check("the title shows the latest update, whole, in two lines at most, at full size", news.length >= 1 && news.length <= 2 &&
    !news.cut && news[0].size === 15 && news[0].label.indexOf(w.HF.NEWS.date) > 0,
    JSON.stringify(news));
  check("the page asks Edge for the controller as it loads", w.navigator.gamepadInputEmulation === "gamepad");

  // The A press that opened the page is still held when the pad appears.
  pad.set(0, true);
  padOn = true;
  frames(5);
  check("a held A from the launcher does not start a game", ui.screen === "title");
  check("once the controller is used, the directions switch to it", app.input.device() === "pad");
  pad.set(0, false);
  frames(2);
  w.navigator.gamepadInputEmulation = "mouse";   // as if Edge had taken it back
  tap(0);
  check("A starts a game", ui.screen === "game" && ui.game && ui.game.mode === "ready");
  check("and the game asks for the controller again", w.navigator.gamepadInputEmulation === "gamepad");
  check("the music opens with its fanfare", tune() === "intro");
  shot("02-ready");
  frames(Math.ceil(E.C.READY_TIME * 60) + 5);
  check("after the stage banner the maze is live", ui.game.mode === "play");
  check("and the siren plays", tune() === "siren" && app.music.state().steps > 0);

  const g = ui.game;
  g.invincible = true;
  const x0 = g.player.x;
  pad.set(14, true); frames(40); pad.set(14, false); frames(1);
  check("D-pad left runs left", g.player.x < x0 - 2, "moved " + (g.player.x - x0).toFixed(2));
  check("the hero is drawn from his picture, facing left", heroDraws.n > 0 && heroDraws.facing === -1, JSON.stringify(heroDraws));
  check("and big enough to read on a TV (about two tiles wide, in full pixels)", heroDraws.w >= 80 && heroDraws.w <= 110,
    heroDraws.w.toFixed(1) + " px");
  check("and picks up gold", g.score > 0 && g.coinsLeft < g.maze.coins);
  pad.axes[0] = 0.9; frames(20); pad.axes[0] = 0; frames(1);
  check("left stick turns round", g.player.dx === 1);
  check("and the picture turns with him", heroDraws.facing === 1);
  check("no dashed box follows him round the maze", dashes === 0, dashes + " dashed outlines");
  const yBefore = g.player.y, xBefore = g.player.x;
  pad.axes[0] = 0.15; pad.axes[1] = 0.15; frames(3); pad.axes[0] = 0; pad.axes[1] = 0;
  check("small stick drift changes nothing", g.player.dx === 1 && g.player.y === yBefore && g.player.x >= xBefore);
  pad.axes[0] = -0.3; frames(2); pad.axes[0] = 0; frames(1);
  check("a light push on the stick (30%) turns him round", g.player.dx === -1);
  pad.axes[0] = 0.9; frames(3); pad.axes[0] = 0; frames(1);
  frames(30);
  // The face buttons drop a wall on that side of him: Y up, A down, X left,
  // B right, only onto open floor.
  function standStill(gg) {
    const hx = Math.round(gg.player.x), hy = Math.round(gg.player.y);
    Object.assign(gg.player, { x: hx, y: hy, cx: hx, cy: hy, dx: 0, dy: 0, want: null });
    return [hx, hy];
  }
  const [hx, hy] = standStill(g);
  g.bricks = 6;
  const sides = { 3: "up", 0: "down", 2: "left", 1: "right" };
  const step1 = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  const tried = [];
  for (const btn of [2, 3, 0, 1]) {
    if (g.walls.length >= E.C.MAX_WALLS) break;
    const dir = sides[btn], d = step1[dir];
    const room = E.wallSpot(g, dir);
    const n = g.walls.length;
    tap(btn);
    const w2 = g.walls[g.walls.length - 1];
    const ok = room ? g.walls.length === n + 1 && w2.x === hx + d[0] && w2.y === hy + d[1] : g.walls.length === n;
    tried.push(dir + (room ? ":built" : ":no room") + (ok ? "" : ":WRONG"));
    if (!ok) break;
  }
  check("each face button drops a wall on its own side, only where there is room", ui.screen === "game" &&
    tried.length >= 2 && tried.every((t) => !/WRONG/.test(t)) && tried.some((t) => /built/.test(t)), tried.join(" "));
  check("and none of them pause the game any more", ui.screen === "game");
  frames(20);
  shot("03-play");

  // Short Menu press pauses; a long hold is left to Edge.
  pad.set(9, true); frames(50); pad.set(9, false); frames(2);
  check("holding Menu (Edge's own menu) does not pause", ui.screen === "game");
  tap(9);
  check("a short Menu press pauses", ui.screen === "pause" && ui.menu && ui.menu.kind === "pause");
  check("the music stops while paused", tune() === null);
  shot("04-pause");
  const t0 = g.t;
  frames(30);
  check("the game is frozen while paused", g.t === t0);
  tap(1);
  check("B resumes", ui.screen === "game" && !ui.menu);
  tap(9);
  check("Menu pauses again", ui.screen === "pause");
  for (let i = 0; i < 3; i++) tap(13);
  const row = ui.menu.rows[ui.menu.index];
  check("D-pad moves down the menu", row.id === "sound", row.id);
  tap(0);
  check("A toggles sound off and it is saved", app.settings.sound === false &&
    JSON.parse(w.localStorage.getItem("hf:settings")).sound === false);
  tap(0);
  check("and back on", app.settings.sound === true);
  tap(13);
  check("next row down is Music", ui.menu.rows[ui.menu.index].id === "music" && ui.menu.rows[ui.menu.index].value === "On");
  tap(0);
  check("A turns the music off, saved", app.settings.music === false &&
    JSON.parse(w.localStorage.getItem("hf:settings")).music === false);
  tap(1); frames(10);
  check("and the game plays on without it", ui.screen === "game" && tune() === null);
  tap(9);
  for (let i = 0; i < 4; i++) tap(13);
  tap(0);
  check("back on", app.settings.music === true && ui.menu.rows[ui.menu.index].value === "On");
  tap(13);
  check("next row down is Clips, just On or Off", ui.menu.rows[ui.menu.index].id === "quotes" &&
    ui.menu.rows[ui.menu.index].label === "Clips" && ui.menu.rows[ui.menu.index].value === "On");
  tap(0);
  check("A turns Clips off, saved", app.settings.quotes === "off" && ui.menu.rows[ui.menu.index].value === "Off" &&
    JSON.parse(w.localStorage.getItem("hf:settings")).quotes === "off");
  tap(0);
  check("then back to On", app.settings.quotes === "on" && ui.menu.rows[ui.menu.index].value === "On");
  tap(12); tap(12); tap(12); tap(12);
  check("up to Difficulty", ui.menu.rows[ui.menu.index].id === "difficulty");
  pad.set(15, true); frames(2); pad.set(15, false); frames(2);
  check("right changes the difficulty", app.settings.difficulty === "hard");
  pad.set(14, true); frames(2); pad.set(14, false); frames(2);
  check("left changes it back", app.settings.difficulty === "normal");
  tap(1);
  check("B closes the pause menu", ui.screen === "game");
  frames(2);
  check("and the siren comes back", tune() === "siren");

  // Browser Back (Edge's B in browsing mode) pauses instead of leaving.
  w.dispatchEvent(new w.PopStateEvent("popstate", { state: null }));
  frames(1);
  check("browser Back pauses the game", ui.screen === "pause" && !ui.leaving);
  ui.menu.index = ui.menu.rows.length - 1;
  tap(0);
  check("Quit to title", ui.screen === "title" && !ui.game);
  tap(9);
  check("Menu on the title opens settings", ui.menu && ui.menu.kind === "settings");
  shot("05-settings");
  tap(1);
  check("B closes settings", !ui.menu && ui.screen === "title");

  // Keyboard, and Edge's Gamepad* key names while the pad is talking.
  padOn = false;
  frames(30);
  key(" "); frames(2); key(" ", "keyup");
  check("Space starts a game from the keyboard", ui.screen === "game");
  frames(Math.ceil(E.C.READY_TIME * 60) + 5);
  ui.game.invincible = true;
  const kx = ui.game.player.x;
  key("ArrowRight"); frames(30); key("ArrowRight", "keyup"); frames(1);
  check("arrow keys run", ui.game.player.x > kx + 1);
  {
    const seen = [];
    const rf = gctx.fillText.bind(gctx);
    gctx.fillText = (str, ...r) => { seen.push(String(str)); return rf(str, ...r); };
    frames(1);
    gctx.fillText = rf;
    check("playing on the keyboard, the side panel shows its keys", app.input.device() === "keys" &&
      ["I", "J", "K", "L", "Esc or P: pause"].every((k) => seen.includes(k)) && !seen.includes("Y"));
    shot("03b-keyboard");
  }
  const [kxx, kyy] = standStill(ui.game);
  ui.game.bricks = 6; ui.game.walls = [];
  const jRoom = E.wallSpot(ui.game, "left");
  key("j"); frames(2); key("j", "keyup");
  check("J drops a wall to his left from the keyboard", jRoom ? ui.game.walls.length === 1 &&
    ui.game.walls[0].x === kxx - 1 && ui.game.walls[0].y === kyy : ui.game.walls.length === 0);
  const nWalls = ui.game.walls.length;
  key("Escape"); frames(2);
  check("Esc pauses, and drops no wall", ui.screen === "pause" && ui.game.walls.length === nWalls);
  key("Escape"); frames(2);
  check("Esc resumes", ui.screen === "game");
  {
    // On a 120 Hz screen every other frame runs no game step. Presses on
    // those frames used to be dropped; now they wait for the next step.
    const fast = (n) => {
      for (let i = 0; i < (n || 1); i++) {
        now += 1000 / 120;
        contexts.forEach((c) => { c.currentTime += 1 / 120; });
        app.frame(now);
      }
    };
    fast(2);
    const gk = ui.game;
    const WALL_KEY = { up: "i", down: "k", left: "j", right: "l" };
    let dropped = 0, tries = 0;
    for (const d of ["up", "down", "left", "right"]) {
      standStill(gk); gk.walls = []; gk.bricks = 6; ui.acc = 0;
      if (!E.wallSpot(gk, d)) continue;
      tries++;
      key(WALL_KEY[d]); fast(1); key(WALL_KEY[d], "keyup");   // this frame runs no step
      fast(1);
      if (gk.walls.length === 1) dropped++;
    }
    check("at 120 frames a second every wall key drops a wall", tries > 0 && dropped === tries, dropped + " of " + tries);
    standStill(gk); gk.walls = [];
    const [tx, ty] = [Math.round(gk.player.x), Math.round(gk.player.y)];
    const ARROW = { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" };
    const STEP1 = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const way = ["left", "right", "up", "down"].find((d) => E.heroOpen(gk, tx + STEP1[d][0], ty + STEP1[d][1]));
    key(ARROW[way]); key(ARROW[way], "keyup");   // down and up between two frames
    fast(10);
    check("a key tap shorter than a frame still moves him", gk.player.dx === STEP1[way][0] && gk.player.dy === STEP1[way][1] &&
      (gk.player.x !== tx || gk.player.y !== ty), way);
  }
  padOn = true;
  frames(3);
  pad.set(15, true); frames(3);
  const pauseBefore = ui.screen;
  key("GamepadMenu"); frames(2); key("GamepadMenu", "keyup");
  pad.set(15, false); frames(2);
  check("Gamepad* keys are ignored while the pad API is active", pauseBefore === "game" && ui.screen === "game");

  // Go bigly, fire a chaser, see the popup.
  const gb = ui.game;
  gb.invincible = false;
  E.step(gb, {}, 0);
  const burgerAt = gb.maze.item.indexOf(2);
  gb.player.x = gb.player.cx = burgerAt % gb.maze.W;
  gb.player.y = gb.player.cy = Math.floor(burgerAt / gb.maze.W);
  gb.player.dx = 0; gb.player.dy = 0;
  frames(2);
  check("a cheeseburger goes bigly", gb.bigly > 0 && gb.chasers.some((c) => c.state === "flee"));
  check("and the music switches to its cheeseburger loop", tune() === "bigly");
  check("the hero grows and glows gold", heroDraws.glow > 0 && heroDraws.w > 110, JSON.stringify(heroDraws));
  check("sinking under the clip", app.music.state().ducked === true);
  check("and plays one of your clips at random", played.length === 1 && !!ui.quote &&
    ui.quote.q.id !== "winning" && played[0].src === ui.quote.q.clip.src, ui.quote && ui.quote.q.id);
  const base = played.length;
  const runner = gb.chasers.find((c) => c.state === "flee");
  runner.x = gb.player.x; runner.y = gb.player.y; runner.dx = 0; runner.dy = 0;
  frames(2);
  check("touching a scared chaser fires it", runner.state === "fired" && ui.popups.some((p) => p.label));
  check("and the hero says one of his lines", !!ui.quote && w.HF.quotes.LIST.indexOf(ui.quote.q) >= 0);
  const said = ui.quote.q;
  check("played from your recording, cutting off the one before", voiced() === base + 1 && said.clip &&
    played[base].src === said.clip.src && !played[base].paused && played[0].paused,
    JSON.stringify({ id: said.id, played: played.map((a) => a.src) }));
  shot("06-bigly");
  const first = ui.quote.q;
  // Line a chaser up on the hero, scared, so the next step fires it.
  function fireOne(skip) {
    const c = gb.chasers.find((k) => k !== skip && k.state !== "fired") || gb.chasers.find((k) => k !== skip);
    c.state = "flee"; c.x = gb.player.x; c.y = gb.player.y; c.dx = 0; c.dy = 0;
    frames(2);
    return c;
  }
  const second = fireOne(runner);
  check("the next catch brings a different line", second.state === "fired" && ui.quote && ui.quote.q !== first && voiced() === base + 2);
  check("and stops the one before", played.every((a, i) => a.paused || i === played.length - 1 && ui.quote.q.clip));
  gb.invincible = true; // nobody catches the hero while the line is read
  frames(Math.ceil(ui.quote.t * 60) + 2);
  check("it counts as done once the clip has played", !ui.quote);

  // Clips are heard, not shown: no words of the line are drawn.
  const realText = gctx.fillText.bind(gctx), realStroke = gctx.strokeText.bind(gctx);
  const drawn = [];
  gctx.fillText = (str, ...r) => { drawn.push(String(str)); return realText(str, ...r); };
  gctx.strokeText = (str, ...r) => { drawn.push(String(str)); return realStroke(str, ...r); };
  const third = fireOne(runner);
  frames(10);
  const heard = ui.quote && ui.quote.q;
  check("a clip plays with no pop-up text box", third.state === "fired" && !!heard &&
    !drawn.some((d) => heard.text.indexOf(d.replace(/[“”]/g, "")) >= 0 && d.length > 3) &&
    !drawn.some((d) => /^— /.test(d)), heard && heard.id);
  gctx.fillText = realText; gctx.strokeText = realStroke;
  const lastDealt = heard;

  // Clips off, or Sound off: nothing plays.
  app.settings.quotes = "off";
  ui.quote = null;
  let before = voiced();
  fireOne(runner);
  check("Clips off: no clip", !ui.quote && voiced() === before);
  app.settings.quotes = "on";
  app.settings.sound = false; w.HF.audio.setEnabled(false);
  fireOne(runner);
  check("Sound off: no clip either", !ui.quote && voiced() === before);
  app.settings.sound = true; w.HF.audio.setEnabled(true);
  ui.quote = null;

  // Your recordings: every line is one, each plays its own file at its own
  // level, a quiet one turned up. There is no computer voice: a recording
  // that will not play stays quiet.
  const QL = w.HF.quotes.LIST, byId = (id) => QL.find((q) => q.id === id);
  const PULLED = ["windmill", "barbie", "important", "bs", "scent", "aroused", "toupee", "shoes", "poopoo", "kiss"];
  const clipFiles = fs.readdirSync(path.join(ROOT, "clips")).filter((f) => f.endsWith(".mp3"));
  check("every line is one of your 29 recordings, none of the ones you pulled", QL.length === 29 && QL.every((q) => q.clip) &&
    PULLED.every((id) => !byId(id)), PULLED.filter(byId).join(" "));
  check("and every recording in the folder is in the mix, with no file missing", clipFiles.length === QL.length &&
    QL.every((q) => clipFiles.includes(q.clip.src.replace("clips/", ""))));
  let n = played.length;
  w.HF.audio.say(byId("choked"));
  const choked = played[n];
  check("a line plays its own file", played.length === n + 1 && choked.src === byId("choked").clip.src);
  check("a quiet recording is turned up", gains.length && gains[gains.length - 1].gain.value === byId("choked").clip.gain &&
    byId("choked").clip.gain > 1);
  w.HF.audio.say(byId("fired"));
  check("the next one stops it", choked.paused && played[played.length - 1].src === byId("fired").clip.src);
  clipFails = true;
  w.HF.audio.say({ id: "x", text: "no recording here", clip: null });
  w.HF.audio.say(byId("wrong"));
  await new Promise((r) => setTimeout(r, 0));
  check("a line with no recording, or one that will not play, stays quiet", spoken.length === 0);
  clipFails = false;
  w.HF.audio.hush();

  // A bonus item and a brick pile play a random clip too, never the one
  // kept for clearing a stage.
  const ptx = Math.round(gb.player.x), pty = Math.round(gb.player.y);
  // stand him still on his tile, so both land under him
  Object.assign(gb.player, { x: ptx, y: pty, cx: ptx, cy: pty, dx: 0, dy: 0, want: null });
  let pn = played.length;
  gb.bonus = { x: ptx, y: pty, t: 5, kind: "covfefe" };
  frames(2);
  check("a bonus item plays a random clip", played.length === pn + 1 && !!ui.quote &&
    played[pn].src === ui.quote.q.clip.src && ui.quote.q.id !== "winning" && ui.quote.q !== lastDealt,
    ui.quote && ui.quote.q.id);
  pn = played.length;
  gb.maze.item[pty * gb.maze.W + ptx] = 3;
  frames(2);
  check("a brick pile plays a clip, and cuts off the last one", played.length === pn + 1 && played[pn - 1].paused &&
    !!ui.quote && played[pn].src === ui.quote.q.clip.src);
  ui.quote = null;
  w.HF.audio.hush();
  gb.invincible = false;

  // Game over and back to the title.
  gb.lives = 1;
  gb.bigly = 0;
  gb.chasers.forEach((c) => { if (c.state === "flee") c.state = "chase"; });
  const hunter = gb.chasers.find((c) => c !== runner);
  hunter.state = "chase"; hunter.dx = 0; hunter.dy = 0;
  hunter.x = gb.player.x; hunter.y = gb.player.y;
  frames(3);
  check("a chaser catches the hero", gb.mode === "dying");
  frames(40);
  shot("07-dying");
  frames(Math.ceil((E.C.DYING_TIME + 2) * 60));
  check("losing the last life shows Game Over", ui.screen === "over");
  check("no music on Game Over", tune() === null);
  shot("08-game-over");
  tap(0);
  check("A plays again", ui.screen === "game" && ui.game !== gb);

  // The stage-clear pictures the page asks for (art/clear/c1-c5).
  for (let n = 1; n <= 5; n++) {
    const f = path.join(ROOT, "art", "clear", "c" + n + ".webp");
    check("clear picture c" + n + " is in the folder", fs.existsSync(f) && fs.statSync(f).size < 300 * 1024);
    if (fs.existsSync(f)) w.HF.render.art["clear" + n] = await loadImage(fs.readFileSync(f));
  }

  // Clearing a stage plays "win so much", kept for it alone.
  const gc = ui.game;
  gc.invincible = true;
  for (let i = 0; i < 600 && gc.mode !== "play"; i++) frames(1);
  const ctx_ = Math.round(gc.player.x), cty = Math.round(gc.player.y), ci = cty * gc.maze.W + ctx_;
  for (let i = 0; i < gc.maze.item.length; i++) if (gc.maze.item[i] === 1) gc.maze.item[i] = 0;
  gc.maze.item[ci] = 1; gc.coinsLeft = 1;
  pn = played.length;
  frames(2);
  check("clearing a stage plays win so much", gc.mode === "clear" && played.length === pn + 1 && !!ui.quote &&
    ui.quote.q.id === "winning" && played[pn].src === ui.quote.q.clip.src, gc.mode + " " + (ui.quote && ui.quote.q.id));
  check("clearing a stage puts up the first clear picture", !!ui.clearPic && ui.clearPic.n === 1 &&
    Math.abs(ui.clearPic.t - ui.quote.t) < 0.1, JSON.stringify(ui.clearPic));
  shot("09-clear");
  check("the music stops for the stage clear", tune() === null);
  frames(Math.ceil(E.C.CLEAR_TIME * 60) + 3);
  check("the next stage waits while the picture and win so much play", gc.mode === "clear" && gc.stageNum === 0 && !!ui.clearPic);
  shot("09b-clear-held");
  tap(0);
  check("A skips the picture", !ui.clearPic);
  frames(3);
  check("the next stage opens with the fanfare", gc.mode === "ready" && gc.stageNum === 1 && tune() === "intro");
  // The next clear shows the next picture, and with Clips off it stays
  // for the usual clear pause only.
  for (let i = 0; i < 600 && gc.mode !== "play"; i++) frames(1);
  for (let i = 0; i < gc.maze.item.length; i++) if (gc.maze.item[i] === 1) gc.maze.item[i] = 0;
  const qx = Math.round(gc.player.x), qy = Math.round(gc.player.y);
  gc.maze.item[qy * gc.maze.W + qx] = 1; gc.coinsLeft = 1;
  const quotesWas = app.settings ? app.settings.quotes : null;
  if (app.settings) app.settings.quotes = "off";
  w.HF.audio.hush(); ui.quote = null;
  frames(2);
  check("the second clear shows the second picture", gc.mode === "clear" && !!ui.clearPic && ui.clearPic.n === 2,
    gc.mode + " " + JSON.stringify(ui.clearPic));
  frames(Math.ceil(E.C.CLEAR_TIME * 60) + 4);
  check("with Clips off the next stage comes after the usual pause", gc.mode === "ready" && gc.stageNum === 2 && !ui.clearPic,
    gc.mode + " " + gc.stageNum);
  if (app.settings) app.settings.quotes = quotesWas;
  tap(9);
  ui.menu.index = ui.menu.rows.length - 1; tap(0);
  check("back at the title", ui.screen === "title");
  tap(1);
  check("B on the title heads back to the launcher", ui.leaving === true);

  // ---- on a phone: swipe steering and the brick pad beside the maze ----
  ui.leaving = false;
  padOn = false;
  frames(2);
  check("off a phone nothing asks to vibrate", buzzes.length === 0, JSON.stringify(buzzes));
  {
    const phoneWin = (search, coarse) => ({
      navigator: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
        getGamepads: () => [], maxTouchPoints: coarse ? 5 : 0 },
      location: { search: search || "" },
      matchMedia: (q) => ({ matches: !!coarse && q === "(pointer: coarse)" }),
      addEventListener() {}, performance: { now: () => 0 }
    });
    check("a phone gets touch controls from the start; a PC only with ?touch=1",
      w.HF.input.create(phoneWin("", true)).device() === "touch" &&
      w.HF.input.create(phoneWin("", false)).device() === "keys" &&
      w.HF.input.create(phoneWin("?touch=1", false)).device() === "touch");
    const sw = w.HF.touch.swipeWay;
    check("a swipe counts once it has gone far enough and clearly one way",
      sw(5, 3, 14) === null && sw(20, 2, 14) === "right" && sw(-3, -30, 14) === "up" && sw(2, 16, 14) === "down" &&
      sw(15, 13, 14) === null && sw(28, 20, 14) === null && sw(40, 36, 14) === "right" && sw(-16, 1, 14) === "left");
    const tw = w.HF.touch.turnWay;
    check("a stray across his way counts as a turn sooner, if it leans more across than along",
      tw(2, 13, 20, "x") === "down" && tw(2, 11, 20, "x") === null && tw(15, -12, 20, "x") === "up" && tw(30, 13, 20, "x") === null &&
      tw(-13, 4, 20, "y") === "left" && tw(9, 40, 20, "y") === null && tw(40, 0, 20, "x") === null && tw(0, 30, 20, null) === null);
    const ps = w.HF.touch.padSide;
    check("the brick pad reads which side of its middle a touch lands on",
      ps(2, 2, 200) === null && ps(-50, 10, 200) === "left" && ps(30, -60, 200) === "up" && ps(70, 69, 200) === "right" && ps(0, 90, 200) === "down");
  }
  const T = app.touch, troot = T.root, cv = w.document.getElementById("game");
  check("off a phone the on-screen controls stay hidden", troot.hidden === true && app.input.device() !== "touch");
  // A phone held sideways: 844 x 390, the game 693 x 390 in the middle.
  const setScreen = (vw, vh) => {
    w.innerWidth = vw; w.innerHeight = vh;
    const gh = Math.min(vh, vw * 9 / 16), gw = gh * 16 / 9, gl = (vw - gw) / 2, gt = (vh - gh) / 2;
    cv.getBoundingClientRect = () => ({ left: gl, top: gt, right: gl + gw, bottom: gt + gh, width: gw, height: gh, x: gl, y: gt });
    w.dispatchEvent(new w.Event("resize"));
  };
  setScreen(844, 390);
  const finger = (el, type, x, y, id) => el.dispatchEvent(new w.PointerEvent(type, {
    pointerId: id || 7, pointerType: "touch", clientX: x || 0, clientY: y || 0, bubbles: true, cancelable: true, isPrimary: true }));
  const press = (el, id) => { finger(el, "pointerdown", 0, 0, id); frames(2); finger(el, "pointerup", 0, 0, id); frames(1); };
  const toScreen = (lx, ly) => { const r = cv.getBoundingClientRect(); return [r.left + lx * r.width / 960, r.top + ly * r.height / 540]; };
  const menuBtn = troot.querySelector(".hf-menu"), steer = troot.querySelector(".hf-steer");
  const walls = troot.querySelector(".hf-walls"), padEl = walls.querySelector(".pad");
  const px = (el, k) => parseFloat(el.style[k]);
  // the brick pad on screen: its left, top and size
  const padBox = () => ({ x: px(walls, "left") + px(padEl, "left"), y: px(walls, "top") + px(padEl, "top"), s: px(padEl, "width") });
  {
    app.input.useTouch();
    const seen = [];
    const rf = gctx.fillText.bind(gctx), rs = gctx.strokeText.bind(gctx);
    gctx.fillText = (str, ...r) => { seen.push(String(str)); return rf(str, ...r); };
    gctx.strokeText = (str, ...r) => { seen.push(String(str)); return rs(str, ...r); };
    frames(40);   // "Tap to start" blinks
    gctx.fillText = rf; gctx.strokeText = rs;
    shot("20-phone-title");
    check("touched, the title gives phone directions and shows the settings button", ui.screen === "title" &&
      seen.includes("Tap to start") && seen.includes("Drop a wall: flick that way on the right half") &&
      seen.some((x) => /Left half: swipe to steer/.test(x)) && !troot.hidden && troot.getAttribute("data-mode") === "title" &&
      menuBtn.textContent === "☰");
    const b = padBox(), mazeR = toScreen(780, 0)[0];
    check("the screen splits down the middle, a half for each thumb; the brick pad fills the right-hand panel",
      px(steer, "left") === 0 && px(steer, "width") === 422 && px(steer, "height") === 390 &&
      px(walls, "left") === 422 && px(walls, "width") === 422 && px(walls, "top") === 0 && px(walls, "height") === 390 &&
      b.s >= 150 && b.x >= mazeR && b.x + b.s <= 844 && b.y + b.s <= 390,
      [px(steer, "width"), px(walls, "left"), b.x, b.y, b.s, mazeR].map(Math.round).join(" "));
  }
  {
    const [x, y] = toScreen(480, 300);
    finger(cv, "pointerdown", x, y); frames(2); finger(cv, "pointerup", x, y);
    for (let i = 0; i < 400 && ui.game && ui.game.mode !== "play"; i++) frames(1);
    check("a tap on the title starts a game, with the swipe area and brick pad up", ui.screen === "game" &&
      ui.game.mode === "play" && troot.getAttribute("data-mode") === "game" && menuBtn.textContent === "II");
  }
  const gt = ui.game;
  gt.invincible = true;
  {
    const seen = [];
    const rf = gctx.fillText.bind(gctx);
    gctx.fillText = (str, ...r) => { seen.push(String(str)); return rf(str, ...r); };
    frames(1);
    gctx.fillText = rf;
    shot("21-phone-play");
    check("on a phone the side panels keep the score up top and leave the bottom to the thumbs",
      seen.includes("SCORE") && seen.includes("BRICKS") && !seen.includes("WHO'S CHASING") && !seen.includes("Menu: pause"));
  }
  // The gestures run on a clock the test moves by hand.
  let fake = 100000;
  w.performance.now = () => fake;
  check("a phone's swipe has to go about 6% of the screen's height", Math.abs(T.reach() - 390 * 0.06) < 0.01, T.reach());
  {
    const STEP1 = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const BACK = { up: "down", down: "up", left: "right", right: "left" };
    const [tx, ty] = standStill(gt);
    const way = ["left", "right", "up", "down"].find((dd) => E.heroOpen(gt, tx + STEP1[dd][0], ty + STEP1[dd][1]));
    gt.player.face = STEP1[BACK[way]];       // facing the other way: going `way` is going back
    const nb = buzzes.length;
    // a thumb lands on the maze itself and swipes 30 px
    const [sx, sy] = toScreen(300, 270);
    finger(steer, "pointerdown", sx, sy, 3);
    finger(steer, "pointermove", sx + STEP1[way][0] * 18, sy + STEP1[way][1] * 18, 3);
    const early = gt.player.want;
    fake += 30;
    finger(steer, "pointermove", sx + STEP1[way][0] * 30, sy + STEP1[way][1] * 30, 3);
    frames(12);
    const lit = steer.querySelector('.arrow[data-d="' + way + '"]').classList.contains("on");
    check("a swipe back anywhere on the left runs him that way (a smaller one does nothing), lights that arrow and buzzes", !early && lit &&
      steer.classList.contains("down") && gt.player.dx === STEP1[way][0] && gt.player.dy === STEP1[way][1] &&
      (gt.player.x !== tx || gt.player.y !== ty) && buzzes.length === nb + 1 && buzzes[nb] === 8, way + " " + JSON.stringify(buzzes.slice(nb)));
    // the thumb stays down and swipes back: counted from where it was, not where it landed
    const back = BACK[way];
    fake += 200;
    finger(steer, "pointermove", sx + STEP1[way][0] * 30 + STEP1[back][0] * 30, sy + STEP1[way][1] * 30 + STEP1[back][1] * 30, 3);
    frames(2);
    const lit2 = steer.querySelector('.arrow[data-d="' + back + '"]').classList.contains("on") &&
      !steer.querySelector('.arrow[data-d="' + way + '"]').classList.contains("on");
    const want = gt.player.want;
    check("swiping back without lifting the thumb turns him round", lit2 && want &&
      want[0] === STEP1[back][0] && want[1] === STEP1[back][1], back);
    finger(steer, "pointerup", 0, 0, 3);
    frames(1);
    const w3 = gt.player.want;
    // a swipe that hooks sideways at its end: one turn, not two
    standStill(gt);
    const nb2 = buzzes.length;
    const side = (way === "left" || way === "right") ? "up" : "left";
    finger(steer, "pointerdown", sx, sy, 4);
    fake += 40; finger(steer, "pointermove", sx + STEP1[way][0] * 32, sy + STEP1[way][1] * 32, 4);
    fake += 40; finger(steer, "pointermove", sx + STEP1[way][0] * 34 + STEP1[side][0] * 30, sy + STEP1[way][1] * 34 + STEP1[side][1] * 30, 4);
    fake += 200; finger(steer, "pointermove", sx + STEP1[way][0] * 34 + STEP1[side][0] * 32, sy + STEP1[way][1] * 34 + STEP1[side][1] * 32, 4);
    const hooked = steer.querySelector('.arrow[data-d="' + way + '"]').classList.contains("on") && buzzes.length === nb2 + 1;
    finger(steer, "pointerup", 0, 0, 4);
    frames(1);
    check("lifting the thumb lets go of the controls but he keeps the way he was told",
      !steer.classList.contains("down") && !steer.querySelector(".arrow.on") && w3 && w3[0] === STEP1[back][0] && w3[1] === STEP1[back][1]);
    check("a swipe that hooks sideways at its end turns him once, not twice", hooked, way + " then " + side);
  }
  {
    // A thumb that creeps (40 px over a second) turns nothing; a quick
    // swipe from there still does.
    fake += 1000;
    const tookOver = w.performance.now() === fake;
    standStill(gt);
    gt.player.face = [0, -1];                 // facing up: creeping down is along his way
    const nb = buzzes.length;
    const [sx, sy] = toScreen(300, 200);
    finger(steer, "pointerdown", sx, sy, 6);
    for (let i = 1; i <= 10; i++) { fake += 100; finger(steer, "pointermove", sx, sy + i * 4, 6); }
    const crept = !steer.querySelector(".arrow.on") && buzzes.length === nb && !gt.player.want;
    fake += 16;
    finger(steer, "pointermove", sx, sy + 65, 6);
    const quick = steer.querySelector('.arrow[data-d="down"]').classList.contains("on") && buzzes.length === nb + 1;
    finger(steer, "pointerup", sx, sy + 65, 6);
    frames(1);
    check("a thumb creeping slowly along his way turns nothing; a quick swipe from there still does", tookOver && crept && quick,
      [tookOver, crept, quick].join(" "));
  }
  {
    // Across his way, a turn is logged as soon as the thumb strays far
    // enough, however slowly, mid-swipe or not.
    const T14 = T.reach() * 0.6;
    const lit = (d) => steer.querySelector('.arrow[data-d="' + d + '"]').classList.contains("on");
    standStill(gt);
    gt.player.face = [1, 0];                  // facing right
    let nb = buzzes.length;
    const [sx, sy] = toScreen(300, 200);
    fake += 1000;
    finger(steer, "pointerdown", sx, sy, 11);
    let early = false;
    for (let i = 1; i <= 3; i++) { fake += 100; finger(steer, "pointermove", sx, sy + i * 4, 11); early = early || lit("down"); }
    fake += 100; finger(steer, "pointermove", sx, sy + 16, 11);
    const slow = !early && lit("down") && buzzes.length === nb + 1 && 16 >= T14 && 12 < T14;
    finger(steer, "pointerup", sx, sy + 16, 11); frames(1);
    // drifting along his way first, then straying up: still a turn
    standStill(gt); gt.player.face = [1, 0]; nb = buzzes.length;
    fake += 1000; finger(steer, "pointerdown", sx, sy, 12);
    fake += 60; finger(steer, "pointermove", sx + 10, sy, 12);
    const notYet = !steer.querySelector(".arrow.on");
    fake += 60; finger(steer, "pointermove", sx + 12, sy - 15, 12);
    const mid = notYet && lit("up") && buzzes.length === nb + 1;
    finger(steer, "pointerup", sx + 12, sy - 15, 12); frames(1);
    // a quick swipe back with a wobble is still back, not a turn
    standStill(gt); gt.player.face = [1, 0]; nb = buzzes.length;
    fake += 1000; finger(steer, "pointerdown", sx, sy, 13);
    fake += 30; finger(steer, "pointermove", sx - 20, sy + 8, 13);
    fake += 30; finger(steer, "pointermove", sx - 40, sy + 16, 13);
    const back = lit("left") && !lit("down") && buzzes.length === nb + 1;
    finger(steer, "pointerup", sx - 40, sy + 16, 13); frames(1);
    check("a thumb straying across his way logs that turn at once, even slowly or mid-swipe; a wobbly swipe back is still back",
      slow && mid && back, [slow, mid, back].join(" "));
    // a long swipe carries on, then hooks: one turn; a later stray: the next turn
    standStill(gt); gt.player.face = [1, 0]; nb = buzzes.length;
    fake += 1000; finger(steer, "pointerdown", sx, sy, 14);
    fake += 40; finger(steer, "pointermove", sx, sy - 18, 14);           // turn up
    gt.player.face = [0, -1];                 // say he takes it at once: the hook is now across his way
    for (let i = 1; i <= 6; i++) { fake += 60; finger(steer, "pointermove", sx, sy - 18 - i * 12, 14); }   // carries on up
    fake += 60; finger(steer, "pointermove", sx + 25, sy - 92, 14);      // the hook
    fake += 60; finger(steer, "pointermove", sx + 27, sy - 92, 14);
    const once = lit("up") && buzzes.length === nb + 1;
    fake += 300; finger(steer, "pointermove", sx + 29, sy - 92, 14);
    fake += 200; finger(steer, "pointermove", sx + 29 + 16, sy - 92, 14); // a deliberate stray right
    const next = lit("right") && buzzes.length === nb + 2;
    finger(steer, "pointerup", sx + 45, sy - 92, 14); frames(1);
    check("a long swipe that hooks at its end turns him once; straying across afterwards is the next turn", once && next, [once, next].join(" "));
  }
  {
    const [hx2, hy2] = standStill(gt);
    gt.bricks = 6; gt.walls = [];
    const step1 = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const b = padBox(), cx = b.x + b.s / 2, cy = b.y + b.s / 2;
    // the drawn buttons, a touch between two of them, and the top of the column
    const spots = {
      left: [cx - b.s * 0.36, cy], up: [cx + b.s * 0.12, cy - b.s * 0.3],
      right: [cx + b.s * 0.33, cy - b.s * 0.28], down: [cx, cy + b.s * 0.4]
    };
    const tried = [];
    const nb = buzzes.length;
    let built = 0, litAll = true;
    for (const dir of ["left", "up", "right", "down"]) {
      const dd = step1[dir], room = E.wallSpot(gt, dir), n = gt.walls.length;
      finger(walls, "pointerdown", spots[dir][0], spots[dir][1], 9);
      frames(2);
      finger(walls, "pointerup", spots[dir][0], spots[dir][1], 9);
      litAll = litAll && walls.querySelector(".b." + dir).classList.contains("on");
      frames(1);
      const w2 = gt.walls[gt.walls.length - 1];
      const ok = room ? gt.walls.length === n + 1 && w2.x === hx2 + dd[0] && w2.y === hy2 + dd[1] : gt.walls.length === n;
      if (room) built++;
      tried.push(dir + (room ? ":built" : ":no room") + (ok ? "" : ":WRONG"));
    }
    frames(10);
    check("a tap on any side of the brick pad drops a wall that side, even between the buttons", ui.screen === "game" &&
      litAll && tried.every((t) => !/WRONG/.test(t)) && built > 0 && !walls.querySelector(".b.on"), tried.join(" "));
    check("each wall buzzes; a press with no room buzzes twice short",
      buzzes.slice(nb).every((p) => p === 18 || JSON.stringify(p) === "[8,50,8]") &&
      buzzes.slice(nb).filter((p) => p === 18).length === built, JSON.stringify(buzzes.slice(nb)));
    // a thumb resting on the right half away from the pad, then lifting;
    // and a long press on the pad itself
    standStill(gt);
    gt.bricks = 6;
    const n = gt.walls.length;
    finger(walls, "pointerdown", cx, 20, 9); frames(2); finger(walls, "pointerup", cx, 20, 9); frames(1);
    const [rx, ry] = toScreen(640, 300);
    finger(walls, "pointerdown", rx, ry, 9); frames(2); finger(walls, "pointerup", rx, ry, 9); frames(1);
    finger(walls, "pointerdown", cx - b.s * 0.36, cy, 9); fake += 600; frames(2); finger(walls, "pointerup", cx - b.s * 0.36, cy, 9); frames(1);
    check("a thumb resting on the right half and lifting drops nothing, off the pad or on it", gt.walls.length === n,
      gt.walls.length - n);
    {
      // a flick from wherever the right thumb lands, here on the maze's right side
      const [fhx, fhy] = standStill(gt);
      gt.bricks = 6; gt.walls = [];
      const dir = ["up", "down", "left", "right"].find((dd) => E.wallSpot(gt, dd));
      const dd = step1[dir], [fx, fy] = toScreen(700, 300);
      finger(walls, "pointerdown", fx, fy, 11);
      const spotOn = walls.querySelector(".spot").classList.contains("on");
      finger(walls, "pointermove", fx + dd[0] * 20, fy + dd[1] * 20, 11);
      const tooShort = gt.walls.length === 0;
      finger(walls, "pointermove", fx + dd[0] * 40, fy + dd[1] * 40, 11);
      frames(2);
      const w4 = gt.walls[0];
      const dropped = tooShort && gt.walls.length === 1 && w4.x === fhx + dd[0] && w4.y === fhy + dd[1];
      finger(walls, "pointermove", fx + dd[0] * 40 - dd[1] * 70, fy + dd[1] * 40 - dd[0] * 70, 11);
      finger(walls, "pointerup", fx + dd[0] * 40 - dd[1] * 70, fy + dd[1] * 40 - dd[0] * 70, 11);
      frames(12);
      check("a flick anywhere on the right half drops a wall that way at once, one per touch", spotOn && dropped &&
        gt.walls.length === 1 && !walls.querySelector(".spot.on") && !walls.querySelector(".b.on") && !steer.querySelector(".arrow.on"),
        dir + " " + [spotOn, dropped, gt.walls.length].join(" "));
    }
    const nw = gt.walls.length;
    const [mx, my] = toScreen(300, 270);
    finger(steer, "pointerdown", mx, my, 5); frames(2); finger(steer, "pointerup", mx, my, 5); frames(1);
    check("a tap on the maze without a swipe drops no wall and turns nothing", gt.walls.length === nw && ui.screen === "game" &&
      !steer.querySelector(".arrow.on"));
  }
  delete w.performance.now;
  press(menuBtn);
  check("the II button pauses, and turns into a close button", ui.screen === "pause" && ui.menu &&
    troot.getAttribute("data-mode") === "menu" && menuBtn.textContent === "✕");
  check("the pause menu keeps to the usual rows (Vibration lives in Settings)", !ui.menu.rows.some((r) => r.id === "vibration"));
  {
    const m = ui.menu, L = w.HF.render.menuLayout(m), si = m.rows.findIndex((r) => r.id === "sound");
    const [sx, sy] = toScreen(480, L.y + 82 + si * L.rowH + L.rowH / 2 - 4);
    finger(cv, "pointerdown", sx, sy); frames(1); finger(cv, "pointerup", sx, sy);
    check("tapping a menu row picks it", app.settings.sound === false && ui.menu.index === si);
    finger(cv, "pointerdown", sx, sy); frames(1); finger(cv, "pointerup", sx, sy);
    check("and again turns it back", app.settings.sound === true);
    const [ox, oy] = toScreen(60, 40);
    finger(cv, "pointerdown", ox, oy); frames(2); finger(cv, "pointerup", ox, oy);
    check("a tap outside the menu closes it and play goes on", ui.screen === "game" && !ui.menu &&
      troot.getAttribute("data-mode") === "game");
  }
  setScreen(390, 844);
  frames(2);
  check("turned upright mid-game, it pauses and asks to be turned sideways", ui.screen === "pause" &&
    troot.classList.contains("portrait"));
  setScreen(844, 390);
  frames(1);
  check("turned back, the note goes and the pause menu waits", ui.screen === "pause" && !troot.classList.contains("portrait"));
  press(menuBtn);
  check("the close button resumes", ui.screen === "game" && !ui.menu);
  {
    press(menuBtn);
    const m = ui.menu, L = w.HF.render.menuLayout(m), qi = m.rows.findIndex((r) => r.id === "quit");
    const [qx, qy] = toScreen(480, L.y + 82 + qi * L.rowH + L.rowH / 2 - 4);
    finger(cv, "pointerdown", qx, qy); frames(2); finger(cv, "pointerup", qx, qy);
    check("Quit to title by touch", ui.screen === "title" && !ui.game && troot.getAttribute("data-mode") === "title");
    press(menuBtn);
    check("the settings button on the title opens settings", ui.menu && ui.menu.kind === "settings");
    const tapRow = (id) => {
      const mm = ui.menu, LL = w.HF.render.menuLayout(mm), i = mm.rows.findIndex((r) => r.id === id);
      const [vx, vy] = toScreen(480, LL.y + 82 + i * LL.rowH + LL.rowH / 2 - 4);
      finger(cv, "pointerdown", vx, vy); frames(1); finger(cv, "pointerup", vx, vy); frames(1);
      return i;
    };
    const nb = buzzes.length;
    const vi = tapRow("vibration");
    const offOk = vi >= 0 && app.settings.vibration === false && buzzes.length === nb && T.buzz("build", true) === false &&
      JSON.parse(w.localStorage.getItem("hf:settings")).vibration === false;
    tapRow("vibration");
    check("Settings has Vibration on a phone: off stops the buzzing, on gives a sample", offOk &&
      app.settings.vibration === true && buzzes.length === nb + 1 && buzzes[nb] === 18, JSON.stringify(buzzes.slice(nb)));
    shot("22-phone-settings");
    press(menuBtn);
    check("and closes them", !ui.menu && ui.screen === "title");
  }
  {
    // An iPhone: no vibration API, so the brick pad is the label of a
    // hidden switch, whose tick the finger's own tap sets off.
    const iWin = {
      navigator: { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1", maxTouchPoints: 5 },
      innerWidth: 844, innerHeight: 390, addEventListener() {}, setTimeout() {}
    };
    const styles = w.document.querySelectorAll("style").length;
    const it = w.HF.touch.create(w.document, iWin, cv, {});
    const lab = it.root.querySelector(".hf-walls"), sw = w.document.getElementById("hf-haptic");
    let bubbled = false;
    const spy = () => { bubbled = true; };
    it.root.addEventListener("click", spy);
    const was = sw && sw.checked;
    lab.click();
    const flipped = sw && sw.checked !== was;
    it.setBuzz(false);
    const offFor = lab.htmlFor;
    it.setBuzz(true);
    check("on an iPhone the brick pad is the label of a hidden switch: a tap flips it (the tick), and goes no further",
      lab.tagName === "LABEL" && lab.htmlFor === "hf-haptic" && sw && sw.type === "checkbox" && sw.hasAttribute("switch") &&
      flipped && !bubbled && it.ios && it.canBuzz && offFor === "" && it.buzz("build", true) === false);
    it.root.remove(); sw.remove();
    const all = w.document.querySelectorAll("style");
    if (all.length > styles) all[all.length - 1].remove();
  }
  key("ArrowLeft"); frames(1); key("ArrowLeft", "keyup"); frames(1);
  check("a key press brings the keyboard directions back and hides the touch controls",
    app.input.device() === "keys" && troot.hidden === true);

  // Draw every maze mid-play for a look.
  if (shots) {
    ui.leaving = false;
    padOn = false;
    for (let s = 0; s < E.MAZES.length; s++) {
      ui.game = E.createGame({ seed: 5, stage: s, invincible: true });
      ui.screen = "game"; ui.menu = null;
      const gg = ui.game;
      for (let i = 0; i < 60 * 8; i++) {
        const dirs = ["left", "up", "right", "down"];
        const inp = {}; inp[dirs[Math.floor(i / 50) % 4]] = true;
        inp.build = i === 60 * 7;
        E.step(gg, inp, 1 / 60);
      }
      if (s === 1) gg.bonus = { x: gg.maze.bonus.x, y: gg.maze.bonus.y, t: 5, kind: "trophy" };
      if (s === 2) { gg.bigly = 5; gg.chasers.forEach((c) => { if (c.state === "chase") c.state = "flee"; }); }
      gg.events.length = 0;
      frames(1);
      shot("1" + s + "-" + E.MAZES[s].key);
    }
  }

  check("the computer voice never spoke", spoken.length === 0, JSON.stringify(spoken));
  check("no script errors", errors.length === 0, errors.join("; "));
  console.log("\n" + passed + " passed, " + failed + " failed");
  w.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
