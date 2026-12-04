/* Hair Force One: the latest update, shown on the title screen.
 * Keep it to a line or two, and change it each time a new version ships.
 */
(function (root) {
  "use strict";
  var NEWS = {
    date: "Dec 4",
    text: "Now on phones: hold it sideways, steer with your left thumb and drop walls with your right."
  };
  if (typeof module === "object" && module.exports) module.exports = NEWS;
  else { root.HF = root.HF || {}; root.HF.NEWS = NEWS; }
})(this);
