# Your recordings for the hero's lines

Every line the hero says is one of the recordings in this folder. There is
no computer voice. He says one when he fires a chaser, eats a cheeseburger,
a bonus item or a brick pile, and when he clears a stage. A new line cuts
off the one before.

Which one plays is random: they are dealt like a shuffled deck, so every
recording comes round before any repeats, and the same one never plays twice
in a row. The one exception is "win so much": it plays every time a stage
is cleared, and never anywhere else.

Each recording is wired up in `js/quotes.js`:

- `LIST` has its caption (the bubble's words) and credit, by id.
- `CLIPS` has its file by the same id:

  ```js
  grab: { src: "clips/grab-them-by-the-pussy.mp3", gain: 1.76, secs: 1.6 },
  ```

  `gain` evens out how loud the clips are (above 1 turns a quiet one up),
  and `secs` is how long it runs, so the bubble stays up that long, up to
  12 seconds. A plain `grab: "clips/grab.mp3"` also works, at its own level.
- `RESERVED` keeps an id for one moment only (`clear: "winning"`). That
  recording is taken out of the random deck and played just for that moment.

To add one, put the file here and add it to `LIST` and `CLIPS`. MP3 plays in
the Xbox browser. A line without a recording is never dealt, and the tests
check that every file here is used once.

Settings > Quotes is On (recording and bubble), Text only (bubble, no
sound) or Off. Nothing plays while Settings > Sound is off.

The background music (js/music.js) sinks down while a clip plays, so the
clip stays clear. Settings > Music turns just the music off.
