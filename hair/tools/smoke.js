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
  frames(100);   // let the little hero slide along the coins a way
  shot("01-title");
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
  const yBefore = g.player.y, xBefore = g.player.x;
  pad.axes[0] = 0.2; pad.axes[1] = 0.2; frames(3); pad.axes[0] = 0; pad.axes[1] = 0;
  check("small stick drift changes nothing", g.player.dx === 1 && g.player.y === yBefore && g.player.x >= xBefore);
  frames(30);
  const bricks = g.bricks;
  tap(0);
  check("A builds a wall behind the hero", g.walls.length === 1 && g.bricks === bricks - 1,
    "walls " + g.walls.length + " bricks " + g.bricks);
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
  tap(1);
  check("B in play pauses (it never leaves the game)", ui.screen === "pause");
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
  tap(1);
  for (let i = 0; i < 4; i++) tap(13);
  tap(0);
  check("back on", app.settings.music === true && ui.menu.rows[ui.menu.index].value === "On");
  tap(13);
  check("next row down is Quotes", ui.menu.rows[ui.menu.index].id === "quotes");
  tap(0);
  check("A sets Quotes to Text only, saved", app.settings.quotes === "text" &&
    JSON.parse(w.localStorage.getItem("hf:settings")).quotes === "text");
  tap(0);
  check("then Off", app.settings.quotes === "off");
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
  key("Escape"); frames(2);
  check("Esc pauses", ui.screen === "pause");
  key("Escape"); frames(2);
  check("Esc resumes", ui.screen === "game");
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
  check("and plays one of your clips at random, with its bubble", played.length === 1 && !!ui.quote &&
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
    const c = gb.chasers.find((k) => k !== skip && k.state !== "fired");
    c.state = "flee"; c.x = gb.player.x; c.y = gb.player.y; c.dx = 0; c.dy = 0;
    frames(2);
    return c;
  }
  const second = fireOne(runner);
  check("the next catch brings a different line", second.state === "fired" && ui.quote && ui.quote.q !== first && voiced() === base + 2);
  check("and stops the one before", played.every((a, i) => a.paused || i === played.length - 1 && ui.quote.q.clip));
  gb.invincible = true; // nobody catches the hero while the line is read
  frames(Math.ceil(ui.quote.t * 60) + 2);
  check("the bubble goes once it has been read", !ui.quote);

  // Quotes: Text only shows the bubble but says nothing; Off shows nothing.
  app.settings.quotes = "text";
  let before = voiced();
  fireOne(runner);
  check("Text only: a line in the bubble, no voice", !!ui.quote && voiced() === before);
  app.settings.quotes = "off";
  ui.quote = null;
  fireOne(runner);
  check("Off: no bubble and no voice", !ui.quote && voiced() === before);
  app.settings.quotes = "on";
  app.settings.sound = false; w.HF.audio.setEnabled(false);
  fireOne(runner);
  check("Sound off: the bubble still shows, the voice stays quiet", !!ui.quote && voiced() === before);
  const lastDealt = ui.quote.q;
  app.settings.sound = true; w.HF.audio.setEnabled(true);
  ui.quote = null;

  // Your recordings: every line is one, each plays its own file at its own
  // level, a quiet one turned up. There is no computer voice: a recording
  // that will not play stays quiet.
  const QL = w.HF.quotes.LIST, byId = (id) => QL.find((q) => q.id === id);
  check("every line is one of your 36 recordings, none from lip reading", QL.length === 36 && QL.every((q) => q.clip) &&
    !byId("windmill") && !byId("barbie") && !byId("important"));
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
  // The bubble for a caption: no quote marks for a stage direction, and the
  // right name under it.
  ui.quote = { q: byId("gabe"), t: 5, total: 5.5 }; frames(1);
  shot("06c-clip-caption");
  ui.quote = { q: byId("fired"), t: 5, total: 5.5 }; frames(1);
  shot("06d-clip-line");
  check("credits: the quotes keep their source, the captions say who", w.HF.quotes.credit(byId("grab")).indexOf("Access Hollywood") > 0 &&
    w.HF.quotes.credit(byId("gabe")) === "\u2014 from your clips");
  ui.quote = null;

  // A bonus item and a brick pile play a random clip too, never the one
  // kept for clearing a stage.
  const ptx = Math.round(gb.player.x), pty = Math.round(gb.player.y);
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
  shot("09-clear");
  check("the music stops for the stage clear", tune() === null);
  frames(Math.ceil(E.C.CLEAR_TIME * 60) + 3);
  check("the next stage opens with the fanfare", gc.mode === "ready" && gc.stageNum === 1 && tune() === "intro");
  tap(1);
  ui.menu.index = ui.menu.rows.length - 1; tap(0);
  check("back at the title", ui.screen === "title");
  tap(1);
  check("B on the title heads back to the launcher", ui.leaving === true);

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
