/* Hair Force One: the latest update, shown on the title screen.
 * Keep it to a line or two, and change it each time a new version ships.
 */
(function (root) {
  "use strict";
  var NEWS = {
    date: "Dec 1",
    text: "Sharper hero from your picture, random clips, and \"win so much\" just for clearing a stage."
  };
  if (typeof module === "object" && module.exports) module.exports = NEWS;
  else { root.HF = root.HF || {}; root.HF.NEWS = NEWS; }
})(this);
