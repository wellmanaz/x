/* Hair Force One: the shared count of games played, shown on the title
 * screen. Every game started (from the title, Play again or Restart) is
 * posted once to a small counter on Neon (see the counter folder at the top
 * of the repository); the title shows the total for every player. If the
 * counter can't be reached the title just leaves the count off.
 */
(function (factory) {
  var isNode = typeof module === "object" && module.exports && typeof require === "function";
  var api = factory();
  if (isNode) module.exports = api;
  else { window.HF = window.HF || {}; window.HF.plays = api; }
})(function () {
  "use strict";

  var URL = "https://br-sweet-bonus-bm9w0byv-plays.compute.c-18.us-east-1.aws.neon.tech/";

  // 1234567 -> "1,234,567"
  function format(n) {
    return String(Math.max(0, Math.floor(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  // The words on the title screen, or "" while the count isn't known.
  function label(n) {
    if (typeof n !== "number" || !isFinite(n)) return "";
    return format(n) + (n === 1 ? " GAME PLAYED" : " GAMES PLAYED");
  }

  // fetchFn: window.fetch (none in tests or an old browser: then nothing is
  // sent and the count stays unknown).
  function create(fetchFn, url) {
    url = url || URL;
    var me = { count: null, sent: 0 };
    function ask(method) {
      if (typeof fetchFn !== "function") return Promise.resolve(null);
      var p;
      try {
        // No body and no extra headers, so the browser sends it straight
        // away without asking the counter first.
        p = fetchFn(url, { method: method, cache: "no-store" });
      } catch (e) { return Promise.resolve(null); }
      return Promise.resolve(p).then(function (r) {
        return r && r.ok ? r.json() : null;
      }).then(function (body) {
        if (body && typeof body.plays === "number") me.count = body.plays;
        return me.count;
      }, function () { return me.count; });
    }
    // Read the total (page load, back to the title).
    me.load = function () { return ask("GET"); };
    // A game started: count it, and show the new total straight away.
    me.played = function () {
      me.sent++;
      if (typeof me.count === "number") me.count++;
      return ask("POST");
    };
    me.label = function () { return label(me.count); };
    return me;
  }

  return { URL: URL, create: create, format: format, label: label };
});
