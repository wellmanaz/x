/* Hair Force One: on-screen controls for a phone or tablet.
 *
 * The screen is split down the middle, one half for each thumb, and
 * neither half cares where the thumb is, only which way it moves, so a
 * thumb that drifts (there are no buttons to feel) still works.
 *
 * Steering, left half (the maze included): the thumb sets the way he goes
 * next, and he takes it at the next opening (so it can come early).
 * A turn (across the way he is going) is logged as soon as the thumb
 * strays that way by about 3.6% of the screen's height, at any speed,
 * mid-swipe or not; it only has to lean more across than along. Going
 * straight back takes a quick, clear swipe of about 6% (a thumb creeping
 * along his way turns nothing: only the last third of a second counts).
 * The thumb can stay down and keep steering; each new way counts from
 * where the last one was read. While the thumb carries on the way it just
 * turned, and for a moment after, movement is ignored, so the hook at the
 * end of a swipe is not a second turn. A ring shows under the thumb.
 *
 * Walls, right half: flick the way the wall should go, from wherever the
 * thumb lands. A quick tap on the brick pad itself reads which side of its
 * middle it lands on (above, below, left or right), as the drawn buttons
 * show; a thumb resting elsewhere on the right half and lifting drops
 * nothing. One wall per touch.
 *
 * A small button at the top right pauses in the maze, opens settings on
 * the title, closes a menu, and goes back to the title after a game.
 * Held upright, the page asks to be turned sideways.
 *
 * Haptics: Android phones buzz through the Vibration API (buzz(), called
 * by app.js on a turn, a wall, a catch and so on). iPhones have no such
 * API; the one buzz a page can get there is the tick of a switch control
 * that the finger itself taps, so the right half is the label of a hidden
 * switch, and each tap on it ticks (as the finger lifts). Swipes and
 * flicks cannot tick on an iPhone.
 *
 * input.js reads it all each frame with take(): held directions, and the
 * presses since the last read (a, b, x, y, menu, and newly set ways).
 */
(function () {
  "use strict";
  var HF = window.HF = window.HF || {};

  var PANEL = 174 / 960;     // each side panel's share of the game's width
  var SWITCH_ID = "hf-haptic";

  // The way a swipe points, once it has gone far enough (reach) and is
  // clearly more one way than the other; null until then.
  function swipeWay(dx, dy, reach) {
    var ax = Math.abs(dx), ay = Math.abs(dy), far = Math.sqrt(dx * dx + dy * dy);
    if (far < reach) return null;
    if (Math.max(ax, ay) < 1.5 * Math.min(ax, ay) && far < 2.5 * reach) return null;
    return ax >= ay ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
  }

  // A turn: the thumb strays across the way he is going (along is "x" when
  // he runs left or right, "y" when up or down) by TURN of a reach, and
  // more across than along by BIAS; null otherwise.
  function turnWay(dx, dy, reach, along) {
    if (along !== "x" && along !== "y") return null;
    var across = along === "x" ? dy : dx, by = Math.abs(along === "x" ? dx : dy);
    if (Math.abs(across) < reach * TURN || Math.abs(across) < BIAS * by) return null;
    return along === "x" ? (across < 0 ? "up" : "down") : (across < 0 ? "left" : "right");
  }

  // The side of the brick pad a touch lands on, from its middle.
  function padSide(dx, dy, size) {
    if (Math.sqrt(dx * dx + dy * dy) < size * 0.06) return null;
    return Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
  }

  var BTN_OF = { up: "y", left: "x", right: "b", down: "a" };   // as the face buttons
  var QUICK = 300;          // ms: a swipe must cover its reach within this
  var COOL = 150;           // ms after a turn when movement is ignored
  var TURN = 0.6;           // a turn counts at this share of a reach...
  var BIAS = 0.7;           // ...once it is this much across for each bit along
  var STRAY = 1000;         // ms a turn may take to stray far enough
  var FLICK = 1.25;         // a flick goes this many reaches (a tap may roll a little)
  var TAP = 300;            // ms: a touch held longer is a resting thumb, not a tap
  var PAD_EDGE = 0.12;      // a tap this far outside the drawn pad still counts
  var FLASH = 8;            // frames a tapped brick button stays lit
  var DIRS = ["up", "down", "left", "right"];

  // Android buzz patterns (milliseconds on, off, on...).
  var BUZZ = {
    turn: 8, build: 18, "no-build": [8, 50, 8], bricks: 12, bonus: 12,
    fire: 30, bigly: [20, 40, 40], life: [15, 30, 15, 30, 15],
    die: [60, 40, 120], clear: [30, 60, 30, 60, 80]
  };

  var CSS = [
    ".hf-touch{position:fixed;top:0;left:0;right:0;bottom:0;pointer-events:none;z-index:5;",
    "font-family:'Segoe UI',Arial,sans-serif;-webkit-user-select:none;user-select:none;",
    "-webkit-touch-callout:none;touch-action:none}",
    ".hf-touch[hidden]{display:none}",
    ".hf-touch .hf-steer,.hf-touch .hf-walls{position:absolute;display:none;pointer-events:auto;",
    "touch-action:none;-webkit-tap-highlight-color:transparent}",
    ".hf-touch[data-mode=game] .hf-steer,.hf-touch[data-mode=game] .hf-walls{display:block}",
    ".hf-steer .ring{position:absolute;border-radius:50%;box-sizing:border-box;pointer-events:none}",
    ".hf-steer .ghost{border:2px dashed rgba(255,255,255,.28);transition:opacity .2s}",
    ".hf-steer .ghost span{position:absolute;left:0;right:0;top:50%;margin-top:-.6em;text-align:center;",
    "color:rgba(255,255,255,.45);font-weight:bold;letter-spacing:.08em}",
    ".hf-steer.down .ghost{opacity:0}",
    ".hf-steer .live{display:none;border:3px solid rgba(255,212,71,.75);background:rgba(255,212,71,.08)}",
    ".hf-steer.down .live{display:block}",
    ".hf-steer .knob{position:absolute;border-radius:50%;background:rgba(255,212,71,.85);",
    "box-shadow:0 0 12px rgba(255,212,71,.7);pointer-events:none;display:none}",
    ".hf-steer.down .knob{display:block}",
    ".hf-steer .arrow{position:absolute;width:0;height:0;pointer-events:none;display:none}",
    ".hf-steer.down .arrow.on{display:block}",
    ".hf-walls .pad{position:absolute;pointer-events:none}",
    ".hf-walls .spot{position:absolute;display:none;border-radius:50%;box-sizing:border-box;pointer-events:none;",
    "border:3px solid rgba(255,212,71,.6);background:rgba(255,212,71,.08)}",
    ".hf-walls .spot.on{display:block}",
    ".hf-walls .b{position:absolute;width:44%;height:44%;border-radius:50%;box-sizing:border-box;",
    "border:2px solid #f0a48c;background:#b5452c;color:#fff;display:flex;align-items:center;",
    "justify-content:center;box-shadow:inset 0 -4px 0 rgba(60,12,4,.45);text-shadow:0 1px 2px #000;line-height:1}",
    ".hf-walls .b.on{background:#ffd447;color:#3a2a00;border-color:#fff;text-shadow:none;",
    "box-shadow:0 0 16px rgba(255,212,71,.8)}",
    ".hf-walls .up{left:28%;top:0}.hf-walls .down{left:28%;top:56%}",
    ".hf-walls .left{left:0;top:28%}.hf-walls .right{left:56%;top:28%}",
    ".hf-walls .brick{position:absolute;left:41%;top:45%;width:18%;height:10%;background:#b5452c;",
    "border:1px solid #f0a48c;border-radius:2px;box-sizing:border-box}",
    ".hf-touch .hf-menu{position:absolute;width:44px;height:44px;margin:0;padding:0;border-radius:50%;",
    "pointer-events:auto;border:2px solid rgba(255,255,255,.45);background:rgba(18,22,51,.85);color:#fff;",
    "font:bold 18px/1 'Segoe UI',Arial,sans-serif;touch-action:none;-webkit-tap-highlight-color:transparent}",
    ".hf-touch .hf-menu.on{background:#ffd447;color:#3a2a00}",
    ".hf-touch .hf-turn{position:absolute;top:0;left:0;right:0;bottom:0;display:none;align-items:center;",
    "justify-content:center;flex-direction:column;gap:14px;background:rgba(5,6,15,.95);color:#fff;",
    "text-align:center;pointer-events:auto;padding:24px;font-size:22px}",
    ".hf-touch.portrait .hf-turn{display:flex}",
    ".hf-turn .phone{width:46px;height:78px;border:4px solid #ffd447;border-radius:10px;",
    "transform:rotate(-90deg);margin-bottom:6px}",
    ".hf-turn small{color:#8a8fae;font-size:15px}",
    "#" + SWITCH_ID + "{position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1;margin:0}"
  ].join("");

  var WALLS = [
    { side: "up", label: "▲" }, { side: "left", label: "◀" },
    { side: "right", label: "▶" }, { side: "down", label: "▼" }
  ];
  var MENU_LABEL = { game: "II", menu: "✕", title: "☰", over: "☰" };
  var MENU_NAME = { game: "Pause", menu: "Close", title: "Settings", over: "Back to the title" };

  // An iPhone or iPad (iPads say Macintosh, but take touches).
  function isIOS(nav) {
    var ua = (nav && nav.userAgent) || "";
    return /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && (nav.maxTouchPoints || 0) > 1);
  }

  // doc, win: the page. canvas: the game, whose place on screen sets where
  // the controls go. hooks.use(): called as a control is touched (play is
  // by touch now). hooks.gesture(): called as a finger lifts, when the
  // browser lets a page start sound. hooks.heading(): the way the hero is
  // going ("left", "right", "up", "down" or null).
  function create(doc, win, canvas, hooks) {
    hooks = hooks || {};
    var nav = win.navigator || {};
    var ios = isIOS(nav);
    var canVibrate = typeof nav.vibrate === "function";
    var buzzOn = true;
    var held = { left: false, right: false, up: false, down: false };
    var pressed = {};
    var mode = "off", portrait = false;
    var reach = 24;          // how far a swipe goes before it counts (px)
    var turnedAt = -1e9;     // when the last turn was read
    var steerId = null, anchor = null, start = null, way = null;
    var trail = [];          // the steering thumb's points since the last turn (STRAY ms at most), {x, y, t}
    var owner = {};          // pointer id -> the brick button or menu button it pressed
    var wallTouch = {};      // pointer id -> {x, y, done} for a touch on the right half
    var flashes = [];        // tapped brick buttons still lit: {el, n}
    var box = { x: 0, y: 0, size: 0 };   // the brick pad, on screen

    var style = doc.createElement("style");
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);

    var root = doc.createElement("div");
    root.className = "hf-touch";
    root.hidden = true;
    root.setAttribute("data-mode", "off");

    // ---- the steering area ----
    var steer = doc.createElement("div");
    steer.className = "hf-steer";
    steer.setAttribute("aria-label", "Swipe to steer");
    var ghost = doc.createElement("div");
    ghost.className = "ring ghost";
    ghost.innerHTML = "<span>SWIPE</span>";
    var live = doc.createElement("div");
    live.className = "ring live";
    var knob = doc.createElement("div");
    knob.className = "knob";
    var arrows = {};
    DIRS.forEach(function (d) {
      var a = doc.createElement("div");
      a.className = "arrow";
      a.setAttribute("data-d", d);
      arrows[d] = a;
      steer.appendChild(a);
    });
    steer.appendChild(ghost);
    steer.appendChild(live);
    steer.appendChild(knob);
    root.appendChild(steer);

    // ---- the brick pad: on an iPhone, the label of a hidden switch ----
    var haptic = null;
    if (ios) {
      haptic = doc.createElement("input");
      haptic.type = "checkbox";
      haptic.id = SWITCH_ID;
      haptic.setAttribute("switch", "");
      haptic.setAttribute("aria-hidden", "true");
      haptic.tabIndex = -1;
    }
    var walls = doc.createElement(ios ? "label" : "div");
    walls.className = "hf-walls";
    walls.setAttribute("aria-label", "Drop a wall");
    if (ios) walls.htmlFor = SWITCH_ID;
    var pad = doc.createElement("div");
    pad.className = "pad";
    var brick = doc.createElement("span");
    brick.className = "brick";
    pad.appendChild(brick);
    var wallBtn = {};
    WALLS.forEach(function (w) {
      var b = doc.createElement("span");
      b.className = "b " + w.side;
      b.textContent = w.label;
      wallBtn[w.side] = b;
      pad.appendChild(b);
    });
    walls.appendChild(pad);
    var spot = doc.createElement("div");
    spot.className = "spot";
    walls.appendChild(spot);
    root.appendChild(walls);

    var menu = doc.createElement("button");
    menu.type = "button";
    menu.className = "hf-menu";
    root.appendChild(menu);

    var turn = doc.createElement("div");
    turn.className = "hf-turn";
    turn.innerHTML = '<div class="phone"></div><div>Turn your phone sideways to play</div>' +
      "<small>Rotation lock on? Switch it off first.</small>";
    root.appendChild(turn);

    var body = doc.body || doc.documentElement;
    body.appendChild(root);
    if (haptic) body.appendChild(haptic);

    function stop(e) { if (e.cancelable) e.preventDefault(); }
    function now(e) {
      var p = win.performance;
      return p && p.now ? p.now() : (e && e.timeStamp) || Date.now();
    }
    function use() { if (hooks.use) hooks.use(); }

    // ---- steering ----
    function setWay(d) {
      DIRS.forEach(function (k) {
        held[k] = k === d;
        arrows[k].classList.toggle("on", k === d);
      });
      if (d && d !== way) { pressed[d] = true; buzz("turn"); }
      way = d;
    }
    function ring(el, cx, cy, r) {
      el.style.left = Math.round(cx - r) + "px";
      el.style.top = Math.round(cy - r) + "px";
      el.style.width = el.style.height = Math.round(r * 2) + "px";
    }
    function showStick(x, y) {
      var R = Math.max(reach * 2.4, 44), sr = steer.getBoundingClientRect();
      // the ring trails the thumb when it wanders off
      var dx = x - start.x, dy = y - start.y, far = Math.sqrt(dx * dx + dy * dy);
      if (far > R) { start.x = x - dx * R / far; start.y = y - dy * R / far; }
      ring(live, start.x - sr.left, start.y - sr.top, R);
      var k = Math.max(18, R * 0.45);
      knob.style.left = Math.round(x - sr.left - k / 2) + "px";
      knob.style.top = Math.round(y - sr.top - k / 2) + "px";
      knob.style.width = knob.style.height = Math.round(k) + "px";
      DIRS.forEach(function (d) {
        var a = arrows[d], s = Math.round(R * 0.28);
        var ax = start.x - sr.left + (d === "left" ? -R - s * 0.6 : d === "right" ? R + s * 0.6 : 0);
        var ay = start.y - sr.top + (d === "up" ? -R - s * 0.6 : d === "down" ? R + s * 0.6 : 0);
        a.style.left = Math.round(ax - s) + "px";
        a.style.top = Math.round(ay - s) + "px";
        a.style.border = s + "px solid transparent";
        var side = { up: "Bottom", down: "Top", left: "Right", right: "Left" }[d];
        a.style["border" + side + "Color"] = "rgba(255,212,71,.9)";
      });
    }
    steer.addEventListener("pointerdown", function (e) {
      stop(e);
      use();
      if (steerId !== null) return;            // one thumb steers
      steerId = e.pointerId;
      anchor = { x: e.clientX, y: e.clientY, t: now(e) };
      trail = [anchor];
      start = { x: e.clientX, y: e.clientY };
      way = null;
      turnedAt = -1e9;                         // a new touch is a new swipe
      steer.classList.add("down");
      showStick(e.clientX, e.clientY);
    });
    // Where the thumb was ms ago (or where this way was last read).
    function was(t, ms) {
      var b = trail[0];
      for (var i = 1; i < trail.length && t - trail[i].t >= ms; i++) b = trail[i];
      return b;
    }
    // The way he is going ("x" or "y"), from the game, or else the last swipe.
    function along() {
      var h = (hooks.heading && hooks.heading()) || way;
      return h === "left" || h === "right" ? "x" : h === "up" || h === "down" ? "y" : null;
    }
    function steerMove(e) {
      if (e.pointerId !== steerId) return;
      var t = now(e), here = { x: e.clientX, y: e.clientY, t: t };
      if (t - turnedAt < COOL) {
        // Just turned: the rest of that swipe, and its hook, count for
        // nothing, for as long as the thumb carries on that way.
        var last = trail[trail.length - 1], sx = here.x - last.x, sy = here.y - last.y;
        var on = way === "left" ? -sx : way === "right" ? sx : way === "up" ? -sy : way === "down" ? sy : 0;
        if (on > 0 && on >= Math.abs(way === "left" || way === "right" ? sy : sx)) turnedAt = t;
        anchor = here;
        trail = [here];
        showStick(e.clientX, e.clientY);
        return;
      }
      trail.push(here);
      while (trail.length > 2 && t - trail[1].t >= STRAY) trail.shift();
      // a turn, from wherever the thumb was when it started to stray
      var from = trail[0];
      var d = turnWay(here.x - from.x, here.y - from.y, reach, along());
      // any other way (back the way he came): a quick, clear swipe
      if (!d) {
        from = was(t, QUICK);
        d = swipeWay(here.x - from.x, here.y - from.y, reach);
      }
      if (d) {
        if (d !== way) turnedAt = t;
        setWay(d);
        anchor = here;          // the next swipe counts from here
        trail = [here];
      }
      showStick(e.clientX, e.clientY);
    }

    // ---- the brick pad ----
    // A flick drops its wall as soon as it is a flick; a tap drops one as
    // the thumb lifts, by the side of the pad it landed on.
    function dropWall(side, id, hold) {
      pressed[BTN_OF[side]] = true;
      var b = wallBtn[side];
      b.classList.add("on");
      if (hold) owner[id] = b;
      else flashes.push({ el: b, n: FLASH });
    }
    walls.addEventListener("pointerdown", function (e) {
      // On an iPhone the tap must go on to click the switch (that is the
      // tick), so it is not cancelled there.
      if (!ios) stop(e);
      use();
      wallTouch[e.pointerId] = { x: e.clientX, y: e.clientY, t: now(e), done: false };
      var wr = walls.getBoundingClientRect(), r = Math.max(reach * 1.6, 30);
      spot.style.left = Math.round(e.clientX - wr.left - r) + "px";
      spot.style.top = Math.round(e.clientY - wr.top - r) + "px";
      spot.style.width = spot.style.height = Math.round(r * 2) + "px";
      spot.classList.add("on");
    });
    function wallMove(e) {
      var w = wallTouch[e.pointerId];
      if (!w || w.done) return;
      var d = swipeWay(e.clientX - w.x, e.clientY - w.y, reach * FLICK);
      if (d) { w.done = true; dropWall(d, e.pointerId, true); }
    }
    function wallLift(e) {
      var w = wallTouch[e.pointerId];
      if (!w) return false;
      delete wallTouch[e.pointerId];
      if (!Object.keys(wallTouch).length) spot.classList.remove("on");
      // a quick tap on the brick pad (or just off its edge)
      var m = box.size * PAD_EDGE;
      var onPad = w.x >= box.x - m && w.x <= box.x + box.size + m && w.y >= box.y - m && w.y <= box.y + box.size + m;
      if (!w.done && e.type === "pointerup" && onPad && now(e) - w.t <= TAP) {
        var side = padSide(w.x - (box.x + box.size / 2), w.y - (box.y + box.size / 2), box.size);
        if (side) dropWall(side, e.pointerId, false);
      }
      return true;
    }
    if (ios) walls.addEventListener("click", function (e) { e.stopPropagation(); });

    menu.addEventListener("pointerdown", function (e) {
      stop(e);
      use();
      pressed.menu = true;
      menu.classList.add("on");
      owner[e.pointerId] = menu;
    });

    // Moves and lifts are followed on the window, so a thumb that slides
    // off a control still lets go of it.
    win.addEventListener("pointermove", function (e) { steerMove(e); wallMove(e); });
    function lift(e) {
      var was = wallLift(e);
      if (e.pointerId === steerId) {
        steerId = null;
        steer.classList.remove("down");
        DIRS.forEach(function (k) { held[k] = false; arrows[k].classList.remove("on"); });
        way = null;
        was = true;
      }
      var b = owner[e.pointerId];
      if (b) { b.classList.remove("on"); delete owner[e.pointerId]; was = true; }
      if (was && e.type === "pointerup" && hooks.gesture) hooks.gesture();
    }
    win.addEventListener("pointerup", lift);
    win.addEventListener("pointercancel", lift);

    // No long-press menus, text picking, scrolling or double-tap zoom on
    // the controls (but the iPhone's brick pad must keep its click).
    ["contextmenu", "selectstart", "dblclick"].forEach(function (t) { root.addEventListener(t, stop); });
    steer.addEventListener("touchstart", stop, { passive: false });
    menu.addEventListener("touchstart", stop, { passive: false });
    if (!ios) walls.addEventListener("touchstart", stop, { passive: false });

    function letGo() {
      steerId = null;
      steer.classList.remove("down");
      DIRS.forEach(function (k) { held[k] = false; arrows[k].classList.remove("on"); });
      way = null;
      turnedAt = -1e9;
      for (var id in owner) owner[id].classList.remove("on");
      owner = {};
      wallTouch = {};
      spot.classList.remove("on");
      flashes.forEach(function (f) { f.el.classList.remove("on"); });
      flashes = [];
      trail = [];
      pressed = {};
    }

    // ---- placing them ----
    function layout() {
      var vw = win.innerWidth || 0, vh = win.innerHeight || 0;
      portrait = vh > vw;
      root.classList.toggle("portrait", portrait && mode !== "off");
      reach = Math.max(18, Math.min(36, Math.min(vw, vh) * 0.06));
      var r = canvas.getBoundingClientRect();
      if (!r.width || !vw) return;
      var panel = r.width * PANEL;
      var roomL = r.left + panel, roomR = vw - (r.right - panel);
      var bottom = Math.min(vh, r.bottom) - 10;
      // the brick pad: as big as the right-hand column allows
      var size = Math.max(100, Math.min(roomR - 12, vh * 0.56, 240));
      var padX = Math.min(vw - 4 - size, vw - roomR / 2 - size / 2), padY = bottom - size;
      // the right half of the screen is for walls, the left half steers
      var split = Math.round(vw / 2);
      place(walls, split, 0, vw - split, vh);
      place(pad, padX - split, padY, size, size);
      box = { x: padX, y: padY, size: size };
      Object.keys(wallBtn).forEach(function (k) { wallBtn[k].style.fontSize = Math.round(size * 0.17) + "px"; });
      place(steer, 0, 0, split, vh);
      var g = Math.max(90, Math.min(roomL - 16, vh * 0.42, 200));
      ring(ghost, roomL / 2, bottom - g / 2, g / 2);
      ghost.firstChild.style.fontSize = Math.round(g * 0.12) + "px";
      menu.style.left = (vw - 52) + "px";
      menu.style.top = Math.max(8, r.top + 8) + "px";
    }
    function place(el, x, y, w, h) {
      el.style.left = Math.round(x) + "px";
      el.style.top = Math.round(y) + "px";
      el.style.width = Math.round(w) + "px";
      el.style.height = Math.round(h) + "px";
    }
    function relayout() { layout(); win.setTimeout(layout, 120); }
    win.addEventListener("resize", relayout);
    win.addEventListener("orientationchange", relayout);
    doc.addEventListener("fullscreenchange", relayout);
    if (win.visualViewport && win.visualViewport.addEventListener) win.visualViewport.addEventListener("resize", relayout);

    // mode: "game", "title", "over", "menu" (a menu is open), or "off".
    function show(m) {
      if (m === mode) return;
      if (mode === "game" || m === "off") letGo();
      mode = m;
      root.hidden = m === "off";
      root.setAttribute("data-mode", m);
      menu.textContent = MENU_LABEL[m] || "";
      menu.setAttribute("aria-label", MENU_NAME[m] || "Menu");
      layout();
    }

    function take() {
      flashes = flashes.filter(function (f) {
        if (--f.n > 0) return true;
        if (!Object.keys(owner).some(function (id) { return owner[id] === f.el; })) f.el.classList.remove("on");
        return false;
      });
      var out = { held: { left: held.left, right: held.right, up: held.up, down: held.down }, pressed: pressed };
      pressed = {};
      return out;
    }

    // A buzz for something that happened in the game (Android only).
    // always: buzz outside the maze too (the sample in Settings).
    function buzz(kind, always) {
      if (!buzzOn || !canVibrate || (mode !== "game" && !always) || !BUZZ[kind]) return false;
      try { return nav.vibrate(BUZZ[kind]) !== false; } catch (e) { return false; }
    }

    // Vibration on or off (the Settings row); on an iPhone this switches
    // the brick pad's tick.
    function setBuzz(on) {
      buzzOn = !!on;
      if (ios) walls.htmlFor = buzzOn ? SWITCH_ID : "";
    }

    return {
      take: take,
      show: show,
      layout: layout,
      buzz: buzz,
      setBuzz: setBuzz,
      // Can this phone buzz at all from a web page?
      canBuzz: canVibrate || ios,
      ios: ios,
      forget: function () { pressed = {}; },
      reach: function () { return reach; },
      mode: function () { return mode; },
      portrait: function () { return (win.innerHeight || 0) > (win.innerWidth || 0); },
      root: root
    };
  }

  HF.touch = { create: create, swipeWay: swipeWay, turnWay: turnWay, padSide: padSide, BUZZ: BUZZ };
})();
