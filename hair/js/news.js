/* Hair Force One: the latest update, shown on the title screen.
 * Keep it to a line or two, and change it each time a new version ships.
 */
(function (root) {
  "use strict";
  var NEWS = {
    date: "Dec 3",
    text: "Seven clips are out of the mix, and walls drop back to back with a quicker stick."
  };
  if (typeof module === "object" && module.exports) module.exports = NEWS;
  else { root.HF = root.HF || {}; root.HF.NEWS = NEWS; }
})(this);
