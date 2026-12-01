/* Hair Force One: lines the hero blurts out when he fires a chaser.
 * Every line is one of your recordings in the clips folder; there is no
 * computer voice. The first three are Donald Trump quotes with where they
 * came from. The rest are captions taken from each file's name; the ones
 * that may not be Trump himself say "from your clips" (or who made them)
 * in place of his name. The hero says one when he fires a chaser, eats a
 * cheeseburger, a bonus item or a brick pile, and when he clears a stage
 * (see MOMENTS). Settings > Quotes plays them, shows the bubble only, or
 * turns them off.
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
    { id: "fifth", text: "I could stand in the middle of Fifth Avenue and shoot somebody and I wouldn't lose any voters.", source: "Rally in Sioux Center, Iowa, Jan 2016" },
    { id: "words", text: "I know words. I have the best words.", source: "Rally in South Carolina, Dec 2015" },

    // The rest are captions for your recordings, from each file's name.
    { id: "fired", text: "You're fired!" },
    { id: "wrong", text: "Wrong." },
    { id: "fakenews", text: "Fake news! Phony. That's fake news." },
    { id: "timapple", text: "We appreciate it very much, Tim Apple." },
    { id: "hearcovfefe", text: "I hear covfefe." },
    { id: "chosen", text: "I am the chosen one. Somebody had to do it." },
    { id: "winning", text: "We're going to win so much, you may even get tired of winning." },
    { id: "poorly", text: "I love the poorly educated!" },
    { id: "bomb", text: "I'm gonna bomb the sh*t out of them." },
    { id: "brain", text: "I have a very, very large brain." },
    { id: "hands", text: "Look at those hands. Are they small hands?" },
    { id: "puertorico", text: "Puerto Rico!" },
    { id: "choked", text: "She choked. Choke artist." },
    { id: "quiet", text: "Quiet. Quiet. Quiet. Be quiet." },
    { id: "leave", text: "If you keep talking, I'll leave." },
    { id: "wth", text: "What the hell was that all about?" },
    { id: "lastperson", text: "You'd probably be the last person on Earth I'd tell." },
    { id: "themselves", text: "Go f*ck themselves." },
    { id: "poor", text: "I just don't want a poor person. Does that make sense?" },
    { id: "mother", text: "I'm a huge fan of your mother." },
    { id: "darling", text: "I don't think so, darling." },
    { id: "important", text: "I'm important.", credit: "Bad Lip Reading" },
    { id: "bs", text: "Bullshit!", credit: "from your clips" },
    { id: "scent", text: "A woman that looks like that has to have a special scent.", credit: "from your clips" },
    { id: "aroused", text: "Reluctantly aroused.", credit: "from your clips" },
    { id: "toupee", text: "I don't wear a toupee.", credit: "from your clips" },
    { id: "shoes", text: "I spent a long time making my shoes beautiful.", credit: "from your clips" },
    { id: "poopoo", text: "I want to go to the toilet and do a poo-poo.", credit: "from your clips" },
    { id: "kiss", text: "Kiss my robustly healthy ass cheeks until they're raw and bleeding from exhaustion.", credit: "from your clips" },
    { id: "raccoon", text: "What's the difference between a wet raccoon and Donald Trump's hair?", credit: "from your clips" },
    { id: "bingbong", text: "Bing bong!", credit: "from your clips" },
    { id: "bingremix", text: "Bing bong! Bing bong!", credit: "from your clips" },
    { id: "gabe", text: "(Gabe the dog barks a tune)", act: true, credit: "from your clips" },
    { id: "cheer", text: "(a cheerleader routine with Obama)", act: true, credit: "from your clips" }
  ];

  // Your recordings, by line id. gain evens out how loud they are (above 1
  // turns a quiet one up), and secs is how long each one runs. A plain
  // "clips/file.mp3" works too.
  var CLIPS = {
    grab:        { src: "clips/grab-them-by-the-pussy.mp3", gain: 1.76, secs: 1.6 },
    fifth:       { src: "clips/i-could-shoot-somebody-and-not-lose-voters-fifth-avenue-loyal-voters-president-trump.mp3", gain: 5.82, secs: 6.7 },
    words:       { src: "clips/i-have-the-best-words-i-know-words-i-went-to-an-ivy-league-school-highly-educated-president.mp3", gain: 1.38, secs: 7.5 },
    fired:       { src: "clips/you-re-fired.mp3", gain: 0.82, secs: 0.9 },
    wrong:       { src: "clips/donald-trump-wrong.mp3", gain: 0.78, secs: 0.7 },
    fakenews:    { src: "clips/fake-news-fake-news-phony-thats-fake-news.mp3", gain: 1.57, secs: 5.7 },
    timapple:    { src: "clips/we-appreciate-it-very-much-tim-apple-tim-apple-apple-tim-cook-donald-trump-wrong-name.mp3", gain: 2.95, secs: 2.1 },
    hearcovfefe: { src: "clips/i-hear-covfefe-trump-covfefe-yanny-laurel-brain-teaser-white-house-what-do-you-hear-i-hear-i-hear-covfefe.mp3", gain: 1.22, secs: 2.2 },
    chosen:      { src: "clips/i-am-the-chosen-one-chosen-one-somebody-had-to-do-it-the-one-savior.mp3", gain: 1.6, secs: 4.0 },
    winning:     { src: "clips/win-so-much-you-may-even-get-tired-of-winning-donald-trump-winning-trump.mp3", gain: 0.55, secs: 10.3 },
    poorly:      { src: "clips/i-love-the-poorly-educated-won-with-poorly-educated-dumb-voters-victory-speech-nevada.mp3", gain: 2.29, secs: 5.5 },
    bomb:        { src: "clips/i-m-gonna-bomb-the-sh-t-out-of-them-bomb-moab-isis-trump.mp3", gain: 0.39, secs: 3.1 },
    brain:       { src: "clips/very-very-large-a-brain-very-very-large-brain-abrain-brain-total-respect-trump-china.mp3", gain: 2.02, secs: 8.0 },
    hands:       { src: "clips/look-at-those-hands-small-hands-tiny-hands-are-they-small-hands-look-at-my-hands-president-trump.mp3", gain: 0.91, secs: 4.2 },
    puertorico:  { src: "clips/trump-loves-puerto-rico-donald-trump-president-puerto-rico-pronunciation.mp3", gain: 0.76, secs: 13.5 },
    choked:      { src: "clips/she-choked-choke-choke-artist-president-trump-choked-under-pressure.mp3", gain: 6.84, secs: 13.9 },
    quiet:       { src: "clips/quiet-quiet-quiet-be-quiet-stop-talking-shut-up-arguing-frustrated-trump.mp3", gain: 0.56, secs: 4.5 },
    leave:       { src: "clips/if-you-keep-talking-i-ll-leave-stop-talking-leaving-potus-trump.mp3", gain: 0.8, secs: 9.2 },
    wth:         { src: "clips/what-the-hell-was-that-all-about-wth-what-was-that-president-trump.mp3", gain: 1.41, secs: 2.0 },
    lastperson:  { src: "clips/you-d-probably-be-the-last-person-on-earth-i-d-tell-not-telling-you-i-wouldnt-tell-you-secret-no-comment-trump.mp3", gain: 1.72, secs: 3.9 },
    themselves:  { src: "clips/go-f-ck-themselves-donald-trump-go-fuck-themselves-trump.mp3", gain: 3.51, secs: 7.1 },
    poor:        { src: "clips/i-just-don-t-want-a-poor-person-does-that-make-sense.mp3", gain: 0.82, secs: 2.3 },
    mother:      { src: "clips/i-am-huge-fan-of-your-mother-donald-trump-im-a-huge-fan-of-your-mother-your-mother-mom-joke-mothers-day.mp3", gain: 1.08, secs: 3.4 },
    darling:     { src: "clips/i-don-t-think-so-darling-dont-think-so-not-gonna-happen-no-trump.mp3", gain: 0.55, secs: 1.3 },
    important:   { src: "clips/i-m-important-bad-lip-reading-important-donald-trump-innauguration-cocky-arrogant-trump.mp3", gain: 0.4, secs: 9.1 },
    bs:          { src: "clips/bullshit.mp3", gain: 1.48, secs: 0.9 },
    scent:       { src: "clips/a-woman-that-looks-like-that-has-to-have-special-scent.mp3", gain: 0.59, secs: 4.0 },
    aroused:     { src: "clips/aroused-reluctantly-aroused-stimulated-hard-to-get-it-aroused-impotence-potus-aroused.mp3", gain: 1.07, secs: 8.6 },
    toupee:      { src: "clips/i-don-t-wear-a-toupe.mp3", gain: 0.39, secs: 1.6 },
    shoes:       { src: "clips/i-spent-a-long-time-making-my-shoes-beautiful.mp3", gain: 0.47, secs: 4.9 },
    poopoo:      { src: "clips/i-want-to-go-to-the-toilet-and-do-a-poo-poo.mp3", gain: 2.45, secs: 3.3 },
    kiss:        { src: "clips/kiss-my-robustly-healthy-asscheeks-until-they-re-raw-and-bleeding-from-exhaustion.mp3", gain: 0.49, secs: 5.0 },
    raccoon:     { src: "clips/what-s-the-difference-between-a-wet-raccoon-and-donald-trump-s-hair-trump-a-wet-raccoon-doesnt-have-7-billion-fucking-do.mp3", gain: 0.45, secs: 13.0 },
    bingbong:    { src: "clips/trump-bing-bong-mario.mp3", gain: 0.5, secs: 10.4 },
    bingremix:   { src: "clips/bing-bong-remix.mp3", gain: 0.48, secs: 10.1 },
    gabe:        { src: "clips/gabe-the-dog-mario.mp3", gain: 0.89, secs: 30.2 },
    cheer:       { src: "clips/trump-obama-cheerleader.mp3", gain: 1.2, secs: 13.4 }

  };

  LIST.forEach(function (q) {
    var c = CLIPS[q.id];
    if (typeof c === "string") c = { src: c, gain: 1, secs: 0 };
    q.clip = c || null;
  });
  // Only lines with a recording are dealt: there is no computer voice.
  LIST = LIST.filter(function (q) { return q.clip; });

  // Seconds a line stays up: long enough to read from the couch, and while
  // a recording is playing, as long as it runs, up to 12 seconds.
  function showFor(q, voiced) {
    var words = q.text.split(/\s+/).length;
    var t = Math.max(3.5, Math.min(8, 2 + words * 0.3));
    if (voiced && q.clip && q.clip.secs) t = Math.max(t, Math.min(12, q.clip.secs + 0.5));
    return t;
  }

  // The line under the bubble: who said it, and where.
  function credit(q) {
    if (q.credit) return "\u2014 " + q.credit;
    return "\u2014 Donald Trump" + (q.source ? ", " + q.source : "");
  }

  // Which recordings fit which moment, by line id, where the file names make
  // it clear. A moment with none here, or whose only fit just played, gets
  // any of them.
  var MOMENTS = {
    fire: null,                                     // firing a chaser
    bigly: ["chosen", "important", "brain"],        // a cheeseburger
    bonus: {                                        // the bonus item, by kind
      covfefe: ["hearcovfefe"],
      trophy: ["winning", "chosen"],
      goldbar: ["poor"],
      steak: null
    },
    bricks: null,                                   // a brick pile
    clear: ["winning", "poorly", "chosen"]          // the last coin of a stage
  };

  function fitFor(moment, kind) {
    var ids = MOMENTS[moment];
    if (ids && !Array.isArray(ids)) ids = ids[kind] || null;
    return ids || [];
  }

  // One line for each moment: one that fits it if there is one, otherwise
  // the next from the shuffled deck. Never the same line twice in a row.
  function dealer(rng, list) {
    var lines = list || LIST, deck = picker(rng, lines), last = null;
    rng = rng || Math.random;
    return function next(moment, kind) {
      var fits = [];
      fitFor(moment, kind).forEach(function (id) {
        for (var i = 0; i < lines.length; i++) if (lines[i].id === id && lines[i] !== last) fits.push(lines[i]);
      });
      var q = fits.length ? fits[Math.floor(rng() * fits.length)] : deck();
      if (q === last) q = deck();
      last = q;
      return q;
    };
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

  return { LIST: LIST, CLIPS: CLIPS, MOMENTS: MOMENTS, fitFor: fitFor, showFor: showFor, credit: credit, picker: picker, dealer: dealer };
});
