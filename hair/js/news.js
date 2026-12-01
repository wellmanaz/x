/* Hair Force One: the latest update, shown on the title screen.
 * Keep it to a line or two, and change it each time a new version ships.
 */
(function (root) {
  "use strict";
  var NEWS = {
    date: "Dec 1",
    text: "Drop walls in any direction, play on a PC with the keyboard, and no more pop-up text."
  };
  if (typeof module === "object" && module.exports) module.exports = NEWS;
  else { root.HF = root.HF || {}; root.HF.NEWS = NEWS; }
})(this);
