# Your recordings for the hero's lines

Every time the hero fires a chaser he says one of the lines in `js/quotes.js`.
A line with a recording here plays it; the others are read out by the
browser's own speech voice.

Each recording is wired up in `CLIPS` in `js/quotes.js`, by the line's id:

```js
var CLIPS = {
  grab: { src: "clips/grab-them-by-the-pussy.mp3", gain: 1.76, secs: 1.6 },
};
```

- `gain` evens out how loud the clips are. Above 1 turns a quiet one up.
- `secs` is how long it runs. The bubble stays up that long, up to 12 seconds.
- A plain `grab: "clips/grab.mp3"` also works, at its own level.

To add one, put the file here, add a line for it to `LIST` (or use an
existing line's id) and add it to `CLIPS`. MP3 plays in the Xbox browser.
The tests check that every file here is used once.

A clip that will not load falls back to the speech voice. Settings > Quotes
picks Voice, Text only or Off, and nothing plays while Settings > Sound is off.
