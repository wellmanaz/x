// Hair Force One play counter: one shared number for every player.
// Runs as a Neon Function (slug "plays") on the Neon project
// "hair-force-one"; Neon injects DATABASE_URL.
//   GET  /  -> { plays, players }
//   POST /  -> counts one game started, returns the same
// A device (a salted hash of its IP address, never the address itself)
// counts at most once every 10 seconds and 200 times a day, so a script
// can't run the number up fast. PAUSED=1 stops counting and keeps the number.
// It talks to Postgres over Neon's HTTP query endpoint, so it needs no
// packages and ships as this one file.
import crypto from "node:crypto";

const ALLOWED = ["https://wellmanaz.github.io"];

// One SQL statement over HTTPS; returns its rows.
async function query(text, params) {
  // Neon serves it at the database host with its first part swapped for
  // "api" (as Neon's own serverless driver does).
  const host = new URL(process.env.DATABASE_URL).hostname.replace(/^[^.]+\./, "api.");
  const r = await fetch("https://" + host + "/sql", {
    method: "POST",
    headers: { "Neon-Connection-String": process.env.DATABASE_URL, "content-type": "application/json" },
    body: JSON.stringify({ query: text, params: params || [] })
  });
  if (!r.ok) throw new Error("query failed: " + r.status + " " + (await r.text()).slice(0, 200));
  return (await r.json()).rows;
}

function who(request) {
  const h = request.headers;
  const fwd = String(h.get("x-forwarded-for") || "").split(",")[0].trim();
  const ip = fwd || h.get("x-real-ip") || h.get("cf-connecting-ip") || "unknown";
  return crypto.createHash("sha256").update((process.env.HASH_SALT || "") + "|" + ip).digest("hex");
}

async function totals() {
  const rows = await query(
    "SELECT (SELECT n FROM plays WHERE game = 'hair') AS plays, (SELECT count(*) FROM players) AS players");
  return { plays: Number(rows[0].plays) || 0, players: Number(rows[0].players) || 0 };
}

const COUNT = `WITH p AS (
    INSERT INTO players AS pl (who, last_at, plays, day, day_plays)
    VALUES ($1, now(), 1, current_date, 1)
    ON CONFLICT (who) DO UPDATE SET last_at = now(), plays = pl.plays + 1, day = current_date,
      day_plays = CASE WHEN pl.day = current_date THEN pl.day_plays + 1 ELSE 1 END
    WHERE pl.last_at < now() - interval '10 seconds'
      AND (pl.day <> current_date OR pl.day_plays < 200)
    RETURNING 1)
  UPDATE plays SET n = n + (SELECT count(*) FROM p) WHERE game = 'hair'`;

function reply(status, body, origin) {
  return new Response(body == null ? null : JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "vary": "Origin",
      "access-control-allow-origin": ALLOWED.includes(origin) ? origin : ALLOWED[0],
      "access-control-allow-methods": "GET, POST, OPTIONS"
    }
  });
}

export default async function handler(request) {
  const origin = request.headers.get("origin") || "";
  if (request.method === "OPTIONS") return reply(204, null, origin);
  try {
    if (request.method === "POST") {
      if (!ALLOWED.includes(origin)) return reply(403, { error: "not from the game" }, origin);
      if (process.env.PAUSED !== "1") await query(COUNT, [who(request)]);
    } else if (request.method !== "GET") {
      return reply(405, { error: "GET or POST" }, origin);
    }
    return reply(200, await totals(), origin);
  } catch (e) {
    console.error(e);
    return reply(500, { error: "count unavailable" }, origin);
  }
}
