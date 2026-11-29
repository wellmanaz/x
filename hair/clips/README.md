# Your own clips for the hero's lines

Every time the hero fires a chaser he says one of the lines in `js/quotes.js`.
By default the browser's own speech voice reads it out. No recordings ship
with the game.

To play a recording you have the rights to use instead, for any line:

1. Put the audio file in this folder, for example `grab.mp3`.
2. In `js/quotes.js`, add it to `CLIPS` by the line's id:

   ```js
   var CLIPS = {
     grab: "clips/grab.mp3",
   };
   ```

A clip that will not load falls back to the speech voice. Lines without a clip
keep using the voice. Settings > Quotes picks Voice, Text only or Off, and
nothing plays while Settings > Sound is off.
