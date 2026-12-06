/* Hair Force One: the latest update, shown on the title screen.
 * Keep it to a line or two, and change it each time a new version ships.
 */
(function (root) {
  "use strict";
  var NEWS = {
    date: "Dec 6",
    text: "Phones: swipe the left half to steer, flick the right half to drop a wall. No aiming needed."
  };
  if (typeof module === "object" && module.exports) module.exports = NEWS;
  else { root.HF = root.HF || {}; root.HF.NEWS = NEWS; }
})(this);
