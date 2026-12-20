# Hair Force One play counter

The shared "GAMES PLAYED" number on the Hair Force One title screen.

- **Where it runs:** a Neon Function, slug `plays`, on the `main` branch of the
  Neon project `hair-force-one` (`curly-mud-08712799`). Source: `src/index.mjs`,
  one file with no packages.
- **Where the number lives:** that project's Postgres, table `plays`
  (`game = 'hair'`, column `n`). Table `players` keeps one row per device
  (a salted hash of its IP address, never the address) for rate limiting;
  its row count is how many different devices have played.
- **Reading it:** `GET` the function's URL (it's in `hair/js/plays.js`) returns
  `{ "plays": …, "players": … }`, or run `SELECT * FROM plays;` in the Neon console.
- **What counts:** every game started (Start on the title, Play again, Restart).
  A `POST` is only counted when it comes from `https://wellmanaz.github.io`, and
  a device counts at most once every 10 seconds and 200 times a day.

## Deploying

Zip `src/index.mjs` as `index.mjs` and deploy it with Neon's functions API
(or `neon functions deploy plays --src src/index.mjs`). Secrets: `HASH_SALT`.
Set `PAUSED=1` to stop counting and keep the number.
