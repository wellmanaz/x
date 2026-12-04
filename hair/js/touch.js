/* Hair Force One: on-screen controls for a phone or tablet.
 * A d-pad under the left thumb, four brick buttons under the right thumb
 * (each drops a wall that way, like Y X B A on a controller), and a small
 * button at the top right: pause in the maze, settings on the title, close
 * on a menu, back to the title after a game.
 * They show only while the game is played by touch (input.js decides),
 * sit over the side panels beside the maze, and are sized to the screen.
 * Held upright, the page asks to be turned sideways.
 * input.js reads them each frame with take(): held directions, and the
 * presses since the last read (a, b, x, y, menu, and newly held directions).
 */
(function () {
  "use strict";
  var HF = window.HF = window.HF || {};

  var PANEL = 174 / 960;     // each side panel's share of the game's width
  // The d-pad reads the thumb like a stick: nothing near the middle, then
  // the main direction, and both near a diagonal (as input.js's stick).
  var DEAD = 0.2, DIAGONAL = 0.5;
  var DIRS = ["up", "down", "left", "right"];

  function aim(dx, dy, radius) {
    var out = { left: false, right: false, up: false, down: false };
    var mag = Math.sqrt(dx * dx + dy * dy);
    if (!radius || mag <= radius * DEAD) return out;
    var ax = Math.abs(dx), ay = Math.abs(dy);
    if (ax >= ay || ax > mag * DIAGONAL) out[dx < 0 ? "left" : "right"] = true;
    if (ay > ax || ay > mag * DIAGONAL) out[dy < 0 ? "up" : "down"] = true;
    return out;
  }

  var CSS = [
    ".hf-touch{position:fixed;top:0;left:0;right:0;bottom:0;pointer-events:none;z-index:5;font-family:'Segoe UI',Arial,sans-serif;",
    "-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;touch-action:none}",
    ".hf-touch[hidden]{display:none}",
    ".hf-touch .hf-pad,.hf-touch .hf-walls{position:absolute;display:none;pointer-events:auto;touch-action:none}",
    ".hf-touch[data-mode=game] .hf-pad,.hf-touch[data-mode=game] .hf-walls{display:block}",
    ".hf-pad svg{width:100%;height:100%;display:block}",
    ".hf-pad .ring{fill:rgba(255,255,255,.06);stroke:rgba(255,255,255,.22);stroke-width:1.5}",
    ".hf-pad rect{fill:rgba(42,49,104,.9);stroke:rgba(255,255,255,.4);stroke-width:1.2}",
    ".hf-pad polygon{fill:rgba(255,255,255,.8)}",
    ".hf-pad .arm.on rect{fill:#ffd447;stroke:#fff}",
    ".hf-pad .arm.on polygon{fill:#3a2a00}",
    ".hf-walls button{position:absolute;width:40%;height:40%;margin:0;padding:0;border-radius:50%;",
    "border:2px solid #f0a48c;background:#b5452c;color:#fff;font:inherit;line-height:1;",
    "box-shadow:inset 0 -4px 0 rgba(60,12,4,.45);text-shadow:0 1px 2px #000;touch-action:none;",
    "-webkit-tap-highlight-color:transparent}",
    ".hf-walls button.on{background:#ffd447;color:#3a2a00;border-color:#fff;text-shadow:none}",
    ".hf-walls .up{left:30%;top:0}.hf-walls .down{left:30%;top:60%}",
    ".hf-walls .left{left:0;top:30%}.hf-walls .right{left:60%;top:30%}",
    ".hf-walls .brick{position:absolute;left:41%;top:45%;width:18%;height:10%;background:#b5452c;",
    "border:1px solid #f0a48c;border-radius:2px;box-sizing:border-box}",
    ".hf-touch .hf-menu{position:absolute;width:44px;height:44px;margin:0;padding:0;border-radius:50%;",
    "pointer-events:auto;border:2px solid rgba(255,255,255,.45);background:rgba(18,22,51,.85);color:#fff;",
    "font:bold 18px/1 'Segoe UI',Arial,sans-serif;touch-action:none;-webkit-tap-highlight-color:transparent}",
    ".hf-touch .hf-menu.on{background:#ffd447;color:#3a2a00}",
    ".hf-touch .hf-turn{position:absolute;top:0;left:0;right:0;bottom:0;display:none;align-items:center;justify-content:center;",
    "flex-direction:column;gap:14px;background:rgba(5,6,15,.95);color:#fff;text-align:center;",
    "pointer-events:auto;padding:24px;font-size:22px}",
    ".hf-touch.portrait .hf-turn{display:flex}",
    ".hf-turn .phone{width:46px;height:78px;border:4px solid #ffd447;border-radius:10px;",
    "transform:rotate(-90deg);margin-bottom:6px}",
    ".hf-turn small{color:#8a8fae;font-size:15px}"
  ].join("");

  var PAD_SVG = '<svg viewBox="0 0 100 100" aria-hidden="true">' +
    '<circle class="ring" cx="50" cy="50" r="48"/>' +
    '<g class="arm" data-d="up"><rect x="34" y="6" width="32" height="31" rx="5"/><polygon points="50,12 59,27 41,27"/></g>' +
    '<g class="arm" data-d="down"><rect x="34" y="63" width="32" height="31" rx="5"/><polygon points="50,88 59,73 41,73"/></g>' +
    '<g class="arm" data-d="left"><rect x="6" y="34" width="31" height="32" rx="5"/><polygon points="12,50 27,41 27,59"/></g>' +
    '<g class="arm" data-d="right"><rect x="63" y="34" width="31" height="32" rx="5"/><polygon points="88,50 73,41 73,59"/></g>' +
    '<rect x="35" y="35" width="30" height="30"/>' +
    '</svg>';

  // The wall buttons, laid out as a controller's face buttons.
  var WALLS = [
    { btn: "y", cls: "up", label: "▲", name: "Drop a wall above" },
    { btn: "x", cls: "left", label: "◀", name: "Drop a wall to the left" },
    { btn: "b", cls: "right", label: "▶", name: "Drop a wall to the right" },
    { btn: "a", cls: "down", label: "▼", name: "Drop a wall below" }
  ];
  var MENU_LABEL = { game: "II", menu: "✕", title: "☰", over: "☰" };
  var MENU_NAME = { game: "Pause", menu: "Close", title: "Settings", over: "Back to the title" };

  // doc, win: the page. canvas: the game, whose place on screen sets where
  // the controls go. hooks.use(): called as a control is touched (play is
  // by touch now). hooks.gesture(): called as a finger lifts, when the
  // browser lets a page start sound or go full screen.
  function create(doc, win, canvas, hooks) {
    hooks = hooks || {};
    var held = { left: false, right: false, up: false, down: false };
    var pressed = {};
    var mode = "off", portrait = false;
    var padId = null;
    var owner = {};          // pointer id -> the wall or menu button it pressed

    var style = doc.createElement("style");
    style.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(style);

    var root = doc.createElement("div");
    root.className = "hf-touch";
    root.hidden = true;
    root.setAttribute("data-mode", "off");

    var pad = doc.createElement("div");
    pad.className = "hf-pad";
    pad.setAttribute("role", "group");
    pad.setAttribute("aria-label", "Move");
    pad.innerHTML = PAD_SVG;
    root.appendChild(pad);
    var arms = {};
    Array.prototype.forEach.call(pad.querySelectorAll(".arm"), function (g) { arms[g.getAttribute("data-d")] = g; });

    var walls = doc.createElement("div");
    walls.className = "hf-walls";
    walls.setAttribute("role", "group");
    walls.setAttribute("aria-label", "Drop a wall");
    var brick = doc.createElement("span");
    brick.className = "brick";
    walls.appendChild(brick);
    var wallButtons = WALLS.map(function (w) {
      var b = doc.createElement("button");
      b.type = "button";
      b.className = w.cls;
      b.textContent = w.label;
      b.setAttribute("aria-label", w.name);
      b.setAttribute("data-btn", w.btn);
      walls.appendChild(b);
      return b;
    });
    root.appendChild(walls);

    var menu = doc.createElement("button");
    menu.type = "button";
    menu.className = "hf-menu";
    menu.setAttribute("data-btn", "menu");
    root.appendChild(menu);

    var turn = doc.createElement("div");
    turn.className = "hf-turn";
    turn.innerHTML = '<div class="phone"></div><div>Turn your phone sideways to play</div>' +
      "<small>Rotation lock on? Switch it off first.</small>";
    root.appendChild(turn);

    (doc.body || doc.documentElement).appendChild(root);

    function stop(e) { if (e.cancelable) e.preventDefault(); }

    // ---- the d-pad ----
    function setDirs(d) {
      DIRS.forEach(function (k) {
        if (d[k] && !held[k]) pressed[k] = true;
        held[k] = !!d[k];
        if (arms[k]) arms[k].classList.toggle("on", held[k]);
      });
    }
    function padAim(e) {
      var r = pad.getBoundingClientRect();
      setDirs(aim(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), r.width / 2));
    }
    pad.addEventListener("pointerdown", function (e) {
      stop(e);
      if (padId !== null) return;            // one thumb steers
      padId = e.pointerId;
      if (hooks.use) hooks.use();
      padAim(e);
    });

    // ---- the wall buttons and the menu button ----
    wallButtons.concat([menu]).forEach(function (b) {
      b.addEventListener("pointerdown", function (e) {
        stop(e);
        if (hooks.use) hooks.use();
        pressed[b.getAttribute("data-btn")] = true;
        b.classList.add("on");
        owner[e.pointerId] = b;
      });
    });

    // Moves and lifts are followed on the window, so a thumb that slides
    // off a control still lets go of it.
    win.addEventListener("pointermove", function (e) {
      if (e.pointerId === padId) padAim(e);
    });
    function lift(e) {
      var was = false;
      if (e.pointerId === padId) { padId = null; setDirs({}); was = true; }
      var b = owner[e.pointerId];
      if (b) { b.classList.remove("on"); delete owner[e.pointerId]; was = true; }
      if (was && e.type === "pointerup" && hooks.gesture) hooks.gesture();
    }
    win.addEventListener("pointerup", lift);
    win.addEventListener("pointercancel", lift);

    // No long-press menus, text picking or double-tap zoom on the controls.
    ["contextmenu", "selectstart", "dblclick"].forEach(function (t) { root.addEventListener(t, stop); });
    root.addEventListener("touchstart", stop, { passive: false });

    function letGo() {
      padId = null;
      setDirs({});
      for (var id in owner) owner[id].classList.remove("on");
      owner = {};
      pressed = {};
    }

    // ---- placing them ----
    function layout() {
      var vw = win.innerWidth || 0, vh = win.innerHeight || 0;
      portrait = vh > vw;
      root.classList.toggle("portrait", portrait && mode !== "off");
      var r = canvas.getBoundingClientRect();
      if (!r.width || !vw) return;
      var panel = r.width * PANEL;
      var roomL = r.left + panel, roomR = vw - (r.right - panel);
      var size = Math.max(90, Math.min(Math.min(roomL, roomR) - 14, vh * 0.46, 210));
      var top = Math.min(vh, r.bottom) - 10 - size;
      place(pad, Math.max(4, roomL / 2 - size / 2), top, size);
      place(walls, Math.min(vw - 4 - size, vw - roomR / 2 - size / 2), top, size);
      wallButtons.forEach(function (b) { b.style.fontSize = Math.round(size * 0.16) + "px"; });
      menu.style.left = (vw - 52) + "px";
      menu.style.top = Math.max(8, r.top + 8) + "px";
    }
    function place(el, x, y, size) {
      el.style.left = Math.round(x) + "px";
      el.style.top = Math.round(y) + "px";
      el.style.width = el.style.height = Math.round(size) + "px";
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
      var out = { held: { left: held.left, right: held.right, up: held.up, down: held.down }, pressed: pressed };
      pressed = {};
      return out;
    }

    return {
      take: take,
      show: show,
      layout: layout,
      forget: function () { pressed = {}; },
      mode: function () { return mode; },
      portrait: function () { return (win.innerHeight || 0) > (win.innerWidth || 0); },
      root: root
    };
  }

  HF.touch = { create: create, aim: aim };
})();
