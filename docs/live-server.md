# Live server

Opt-in, anonymous, secondary to exploring.

## What others see

A random anonymous avatar in your room. Preset emotes only: shoulder-check, yell, toss trash. No names, no chat, no history.

## Presence modes

| Mode | Server learns |
|---|---|
| Wander (default) | The room you walk in the drawing |
| I'm here (opt-in) | Only a station id, checked on your device |

## Design

- One Cloudflare Durable Object per complex, WebSocket Hibernation (idle rooms cost nothing).
- Clients send position ≤10 Hz; server broadcasts every 100 ms.
- Server clamps positions, rate-limits emotes, shows the 40 nearest peers.
- Clients interpolate peers 150 ms behind. Offline still works.
- Nothing stored. Ids rotate on reload.

## Order

1. Local mock (in the prototype).
2. Worker + Durable Object on staging.
3. "I'm here" geofences.
