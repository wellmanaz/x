/* Hair Force One: lines the hero blurts out when he fires a chaser.
 * Each is a remark Donald Trump made in public, or was widely reported to
 * have made, quoted word for word, with where it came from. No recordings
 * ship with the game: the browser's own speech voice reads the line, or
 * the bubble just shows it (Settings > Quotes).
 *
 * To play a recording of your own for a line instead, put the file in the
 * clips folder and add it to CLIPS below by the line's id, for example
 *   grab: "clips/grab.mp3",
 * A clip that will not load falls back to the speech voice.
 */
(function (factory) {
  var isNode = typeof module === "object" && module.exports && typeof require === "function";
  var api = factory();
  if (isNode) module.exports = api;
  else { window.HF = window.HF || {}; window.HF.quotes = api; }
})(function () {
  "use strict";

  var LIST = [
    { id: "grab", text: "Grab 'em by the pussy. You can do anything.", source: "Access Hollywood tape, recorded 2005" },
    { id: "shithole", text: "Why are we having all these people from shithole countries come here?", source: "Oval Office meeting, Jan 2018, as reported" },
    { id: "fifth", text: "I could stand in the middle of Fifth Avenue and shoot somebody and I wouldn't lose any voters.", source: "Rally in Sioux Center, Iowa, Jan 2016" },
    { id: "rapists", text: "They're bringing drugs. They're bringing crime. They're rapists. And some, I assume, are good people.", source: "Campaign launch, June 2015" },
    { id: "captured", text: "He's not a war hero. He's a war hero because he was captured. I like people who weren't captured.", source: "On John McCain, Iowa, July 2015" },
    { id: "covfefe", text: "Despite the constant negative press covfefe", source: "Tweet, May 2017" },
    { id: "genius", text: "I think that would qualify as not smart, but genius... and a very stable genius at that!", source: "Tweet, Jan 2018" },
    { id: "alone", text: "Nobody knows the system better than me, which is why I alone can fix it.", source: "Convention speech, July 2016" },
    { id: "injection", text: "And is there a way we can do something like that, by injection inside or almost a cleaning.", source: "Coronavirus briefing, April 2020" },
    { id: "votes", text: "I just want to find 11,780 votes, which is one more than we have.", source: "Call with Georgia's secretary of state, Jan 2021" },
    { id: "fine", text: "You also had people that were very fine people, on both sides.", source: "On Charlottesville, Aug 2017" },
    { id: "pets", text: "In Springfield, they're eating the dogs. The people that came in, they're eating the cats.", source: "Presidential debate, Sept 2024" },
    { id: "windmill", text: "If you have a windmill anywhere near your house, congratulations, your house just went down 75 percent in value. And they say the noise causes cancer.", source: "Republican fundraising dinner, April 2019" },
    { id: "camera", text: "Person, woman, man, camera, TV.", source: "Fox News interview, July 2020" },
    { id: "healthcare", text: "Nobody knew health care could be so complicated.", source: "Meeting with governors, Feb 2017" },
    { id: "words", text: "I know words. I have the best words.", source: "Rally in South Carolina, Dec 2015" },
    { id: "russia", text: "Russia, if you're listening, I hope you're able to find the 30,000 emails that are missing.", source: "Press conference, July 2016" },
    { id: "respect", text: "Nobody has more respect for women than I do.", source: "Presidential debate, Oct 2016" },
    { id: "nasty", text: "Such a nasty woman.", source: "Presidential debate, Oct 2016" },
    { id: "wall", text: "I will build a great, great wall on our southern border, and I will have Mexico pay for that wall.", source: "Campaign launch, June 2015" }
  ];

  // Your own recordings, by line id (see the note at the top). Empty: none.
  var CLIPS = {
  };

  LIST.forEach(function (q) { q.clip = CLIPS[q.id] || null; });

  // Seconds a line stays up: long enough to read from the couch.
  function showFor(q) {
    var words = q.text.split(/\s+/).length;
    return Math.max(3.5, Math.min(8, 2 + words * 0.3));
  }

  // Deals the lines out in a shuffled order and reshuffles when they run
  // out, so a line does not come round again until every other one has,
  // and never twice in a row.
  function picker(rng, list) {
    var lines = list || LIST, bag = [], last = null;
    rng = rng || Math.random;
    function refill() {
      bag = lines.slice();
      for (var i = bag.length - 1; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1));
        var tmp = bag[i]; bag[i] = bag[j]; bag[j] = tmp;
      }
      if (bag.length > 1 && bag[bag.length - 1] === last) {
        var t = bag[0]; bag[0] = bag[bag.length - 1]; bag[bag.length - 1] = t;
      }
    }
    return function next() {
      if (!bag.length) refill();
      last = bag.pop();
      return last;
    };
  }

  return { LIST: LIST, CLIPS: CLIPS, showFor: showFor, picker: picker };
});
