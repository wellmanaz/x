/* Hair Force One: controller and keyboard input.
 * Xbox controller through the Gamepad API (standard mapping):
 *   In menus A (0) chooses and B (1) goes back. In the maze the face
 *   buttons drop a brick wall on that side of the hero: Y (3) up, A (0)
 *   down, X (2) left, B (1) right (see pressed.wall).
 *   Menu (9) pauses on a short press (a long press is Edge's own menu).
 *   D-pad (12-15) or left stick to run the maze. View (8) is left alone.
 *   The pad is read every frame; presses that land between game steps are
 *   kept for the next step (app.js).
 * Keyboard: arrows / WASD to move, Space Z Enter = A, X = X, Esc Backspace
 * = B in menus, P = Menu, Q clears the current level. In the maze I J K L
 * drop a wall up, left, down, right, Space Z Enter and X drop one down and
 * left, and Esc pauses.
 * Edge can also send "Gamepad..." key names; those are ignored while the
 * Gamepad API is already delivering the same pad.
 * device() says which to show directions for: "pad" on an Xbox (its
 * browser says Xbox in its user agent) or once a controller is used on a
 * PC, "keys" on a PC until then, and again whenever a key is pressed there
 * (an Xbox keeps controller directions: its pad may send keys of its own).
 * Phones and tablets: device() is "touch" when the main pointer is a
 * finger (or the page is opened with ?touch=1), and as soon as the screen
 * is touched; touch.js then shows a d-pad and wall buttons, read here
 * each frame. A key or a controller switches back.
 * Edge on Xbox steers its own cursor with the pad unless a page asks for
 * the pad itself (navigator.gamepadInputEmulation = "gamepad"). The game
 * asks as the page loads and again as each game starts; browsers that do
 * not know the setting ignore it.
 */
(function () {
  "use strict";
  var HF = window.HF = window.HF || {};

  var MENU_TAP_MS = 600;
  var FIRST_REPEAT = 380, NEXT_REPEAT = 140;
  // Left stick: a round deadzone (Microsoft's suggested 0.24 for the left
  // stick, rounded up), then the main axis; the other axis as well within
  // 30 degrees of a diagonal, so a diagonal push turns at the next opening.
  var DEAD = 0.25, DIAGONAL = 0.5;

  var KEYS = {
    ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down",
    a: "left", d: "right", w: "up", s: "down", A: "left", D: "right", W: "up", S: "down",
    GamepadDPadLeft: "left", GamepadDPadRight: "right", GamepadDPadUp: "up", GamepadDPadDown: "down",
    GamepadLeftThumbstickLeft: "left", GamepadLeftThumbstickRight: "right",
    GamepadLeftThumbstickUp: "up", GamepadLeftThumbstickDown: "down",
    " ": "a", Enter: "a", z: "a", Z: "a", GamepadA: "a",
    x: "x", X: "x", GamepadX: "x",
    Escape: "b", Backspace: "b", GamepadB: "b",
    p: "menu", P: "menu", GamepadMenu: "menu",
    GamepadY: "y",
    i: "wallup", I: "wallup", k: "walldown", K: "walldown",
    j: "wallleft", J: "wallleft", l: "wallright", L: "wallright",
    q: "clear", Q: "clear"
  };
  // The side each face button drops a wall on, in the maze.
  var WALL_OF = { y: "up", a: "down", x: "left", b: "right" };
  // Keyboard keys that mean B in menus but pause in the maze, rather than
  // dropping a wall to the right.
  var ESC_KEYS = { Escape: true, Backspace: true };
  var DIRS = ["left", "right", "up", "down"];

  function create(win) {
    var nav = win.navigator;
    var keyHeld = {};
    var keyPressed = {};
    var pads = {};
    var lastPadActivity = -Infinity;
    var repeat = { dir: null, next: 0 };
    var clickQueued = false;
    var onXbox = /xbox/i.test((nav && nav.userAgent) || "");
    var touch = null;
    // A phone or tablet: a finger is the main pointer and the screen takes
    // touches. (A PC with a touch screen counts once it is touched.)
    var coarse = false;
    try {
      coarse = !!(win.matchMedia && win.matchMedia("(pointer: coarse)").matches) && (nav.maxTouchPoints || 0) > 0;
    } catch (e) { coarse = false; }
    var askedTouch = /[?&]touch=1(&|$)/.test((win.location && win.location.search) || "");
    var device = onXbox ? "pad" : (coarse || askedTouch) ? "touch" : "keys";

    function now() { return win.performance && win.performance.now ? win.performance.now() : Date.now(); }

    // Ask Edge on Xbox to hand the controller to the game.
    function claim() {
      try { nav.gamepadInputEmulation = "gamepad"; } catch (e) { /* not this browser */ }
    }
    claim();

    function padIsTalking(key) {
      return key.indexOf("Gamepad") === 0 && now() - lastPadActivity < 400;
    }

    win.addEventListener("keydown", function (e) {
      var k = KEYS[e.key];
      if (!k) return;
      e.preventDefault();
      if (padIsTalking(e.key)) return;
      if (!onXbox && e.key.indexOf("Gamepad") !== 0) device = "keys";
      if (ESC_KEYS[e.key]) k = "esc";
      if (!e.repeat) keyPressed[k] = true;
      keyHeld[k] = true;
    });
    win.addEventListener("keyup", function (e) {
      var k = KEYS[e.key];
      if (!k) return;
      e.preventDefault();
      if (ESC_KEYS[e.key]) k = "esc";
      keyHeld[k] = false;
    });
    win.addEventListener("blur", function () { keyHeld = {}; });
    win.addEventListener("gamepadconnected", function () { device = "pad"; });

    function readPad(gp) {
      var b = gp.buttons || [], ax = gp.axes || [];
      function on(i) { return !!(b[i] && (b[i].pressed || b[i].value > 0.5)); }
      var s = stick(ax[0] || 0, ax[1] || 0);
      return {
        a: on(0), b: on(1), x: on(2), y: on(3), menu: on(9),
        left: on(14) || s.left, right: on(15) || s.right,
        up: on(12) || s.up, down: on(13) || s.down
      };
    }

    function stick(x, y) {
      var out = { left: false, right: false, up: false, down: false };
      var mag = Math.sqrt(x * x + y * y);
      if (mag <= DEAD) return out;
      var ax = Math.abs(x), ay = Math.abs(y);
      if (ax >= ay || ax > mag * DIAGONAL) out[x < 0 ? "left" : "right"] = true;
      if (ay > ax || ay > mag * DIAGONAL) out[y < 0 ? "up" : "down"] = true;
      return out;
    }

    function anyDown(s) {
      for (var k in s) if (s[k]) return true;
      return false;
    }

    // Buttons already held when a pad first shows up (say, the A press that
    // opened this page from the launcher) must be let go before they count.
    function forget() {
      pads = {};
      keyHeld = {};
      keyPressed = {};
      if (touch) touch.forget();
    }

    // frameTime: the requestAnimationFrame timestamp (same clock as
    // performance.now in browsers).
    function poll(frameTime) {
      var t = frameTime != null ? frameTime : now();
      var held = { left: !!keyHeld.left, right: !!keyHeld.right, up: !!keyHeld.up, down: !!keyHeld.down };
      var pressed = { a: false, b: false, x: false, y: false, menu: false, esc: false, clear: false, wall: null,
        left: false, right: false, up: false, down: false };
      for (var k in keyPressed) if (keyPressed[k]) pressed[k] = true;
      keyPressed = {};
      // The on-screen controls: the d-pad's directions, and the wall
      // buttons as the face buttons they stand for.
      if (touch) {
        var tt = touch.take();
        DIRS.forEach(function (d) { if (tt.held[d]) held[d] = true; });
        for (var tk in tt.pressed) if (tt.pressed[tk]) pressed[tk] = true;
      }

      var list = nav.getGamepads ? nav.getGamepads() : [];
      var seen = {};
      for (var i = 0; i < (list ? list.length : 0); i++) {
        var gp = list[i];
        if (!gp || gp.connected === false) continue;
        seen[gp.index] = true;
        var cur = readPad(gp);
        var st = pads[gp.index];
        if (!st) {
          st = pads[gp.index] = { prev: cur, blocked: {}, menuAt: -1 };
          for (var bk in cur) if (cur[bk]) st.blocked[bk] = true;
          continue;
        }
        if (anyDown(cur)) { lastPadActivity = now(); device = "pad"; }
        for (var name in cur) {
          if (!cur[name]) st.blocked[name] = false;
          if (st.blocked[name]) cur[name] = false;
        }
        ["a", "b", "x", "y"].forEach(function (n) { if (cur[n] && !st.prev[n]) pressed[n] = true; });
        if (cur.menu && !st.prev.menu) st.menuAt = t;
        if (!cur.menu && st.prev.menu && st.menuAt >= 0) {
          if (t - st.menuAt < MENU_TAP_MS) pressed.menu = true;
          st.menuAt = -1;
        }
        DIRS.forEach(function (d) {
          if (cur[d]) held[d] = true;
          if (cur[d] && !st.prev[d]) pressed[d] = true;
        });
        st.prev = cur;
      }
      for (var idx in pads) if (!seen[idx]) delete pads[idx];

      // A wall drop, in the maze: a face button (Y up, A down, X left,
      // B right) or I J K L. Esc is B in menus but never a wall.
      ["up", "down", "left", "right"].forEach(function (d) { if (pressed["wall" + d] && !pressed.wall) pressed.wall = d; });
      ["y", "a", "x", "b"].forEach(function (n) { if (pressed[n] && !pressed.wall) pressed.wall = WALL_OF[n]; });
      if (pressed.esc) pressed.b = true;
      // A click or tap is A in menus, but drops no wall.
      if (clickQueued) { pressed.a = true; clickQueued = false; }

      // Menu navigation repeats while a direction is held.
      var dir = null;
      DIRS.forEach(function (d) { if (held[d] && !dir) dir = d; });
      var repeatDir = null;
      if (!dir) repeat.dir = null;
      else if (dir !== repeat.dir) { repeat.dir = dir; repeat.next = t + FIRST_REPEAT; repeatDir = dir; }
      else if (t >= repeat.next) { repeat.next = t + NEXT_REPEAT; repeatDir = dir; }
      return { held: held, pressed: pressed, nav: repeatDir };
    }

    return {
      poll: poll,
      forget: forget,
      claim: claim,
      click: function () { clickQueued = true; },
      device: function () { return device; },
      // The on-screen controls (touch.js), read with the rest.
      attach: function (t) { touch = t; },
      // A finger touched the screen: show the on-screen controls.
      useTouch: function () { if (!onXbox) device = "touch"; },
      onXbox: onXbox,
      coarse: coarse
    };
  }

  HF.input = { create: create };
})();
