# Live server (anonymous presence)

Secondary to exploration, and opt-in. The goal is the feeling that other people are down here with you, Habbo-style, without anyone being findable.

## What other people see

- A small anonymous avatar (random colour + shape, new each session) in the room it is in.
- Preset emotes only: **shoulder-check** (bump with a stagger animation), **yell** (a shout bubble with one of a fixed set of words), **toss trash** (a can arcs and lands, then clears after a minute).
- No names, no free text chat, no profiles, no history.

## Two kinds of presence

| Mode | Default | What the server learns |
|---|---|---|
| **Wander** | Yes | The station complex and room you are walking in inside the drawing. Not tied to you physically at all. |
| **I'm here** | Off, opt-in per session | Only the station complex id. Location is checked on your device against the complex's geofence; raw coordinates never leave the phone. You get a small "here" ring. |

## Architecture

- **One room per station complex**: a Cloudflare Durable Object addressed by complex id (`fulton`, `times-sq`, ...). A Worker accepts the WebSocket upgrade and forwards it. Using the WebSocket Hibernation API, idle rooms cost nothing.
- **Messages** (JSON, batched every 100 ms):
  - client → server: `{t:"pos", room, x, y, level, heading}` at up to 10 Hz, `{t:"emote", kind, target?}`.
  - server → client: `{t:"snap", peers:[{id, room, x, y, level, heading, look}]}`, `{t:"emote", from, kind, target?}`.
- **Server rules:** clamp positions to the complex bounds, rate-limit emotes (1 per 2 s, 10 per minute), drop clients that exceed limits, cap visible peers to the 40 nearest per room (others show as a crowd density tint).
- **Client:** interpolate peers 150 ms behind, so motion stays smooth on a bad subway connection. If the socket drops, the game keeps working alone.
- **No storage.** Rooms keep only in-memory state; nothing is written to disk. Logs keep counts only.

## Privacy and safety

- Session ids are random and rotate on reload. No cookies, no accounts.
- "I'm here" sends a station id, never coordinates, and only after a clear prompt.
- No free text means nothing to moderate beyond rate limits. A per-device mute hides any avatar.
- Shoulder-checks never move another person's avatar more than a stagger; you can't push people off platforms.

## Build order

1. `net/presence.js` interface with a local mock that spawns wandering ghosts (ships in the prototype).
2. Worker + Durable Object with `pos` and `emote`, deployed to a staging subdomain.
3. "I'm here" geofences from `mta-stations` complex points.
