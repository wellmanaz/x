# Your recordings for the hero's lines

Every line the hero says is one of the recordings in this folder. There is
no computer voice, and no text on screen: the clips are heard, not shown. He says one when he fires a chaser, eats a cheeseburger,
a bonus item or a brick pile, and when he clears a stage. A new line cuts
off the one before.

Which one plays is random: they are dealt like a shuffled deck, so every
recording comes round before any repeats, and the same one never plays twice
in a row. The one exception is "win so much": it plays every time a stage
is cleared, and never anywhere else.

Each recording is wired up in `js/quotes.js`:

- `LIST` says what each clip is, by id (the three Trump quotes also say
  where they came from).
- `CLIPS` has its file by the same id:

  ```js
  grab: { src: "clips/grab-them-by-the-pussy.mp3", gain: 1.76, secs: 1.6 },
  ```

  `gain` evens out how loud the clips are (above 1 turns a quiet one up),
  and `secs` is how long it runs. A plain `grab: "clips/grab.mp3"` also works, at its own level.
- `RESERVED` keeps an id for one moment only (`clear: "winning"`). That
  recording is taken out of the random deck and played just for that moment.

To add one, put the file here and add it to `LIST` and `CLIPS`. MP3 plays in
the Xbox browser. A line without a recording is never dealt, and the tests
check that every file here is used once.

Settings > Clips is On or Off. Nothing plays while Settings > Sound is off.

The background music (js/music.js) sinks down while a clip plays, so the
clip stays clear. Settings > Music turns just the music off.
