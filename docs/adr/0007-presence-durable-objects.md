# 0007. Anonymous presence via one Durable Object per station complex

Date: 2026-12-05 · Status: Proposed

## Context
We want other people visible in the tunnels with emotes, no accounts, no tracking, very low running cost, and rooms that are naturally bounded (a station complex).

## Decision
A Cloudflare Worker routes WebSocket upgrades to a Durable Object named by complex id. Use the WebSocket Hibernation API so idle rooms cost nothing. Positions at ≤10 Hz, batched server broadcasts every 100 ms, preset emotes only, no persistence. Physical location ("I'm here") is resolved on-device to a complex id. See live-server.md.

Alternatives considered: a single Node server with Socket.IO (simple, but one process to babysit and pay for 24/7); Supabase Realtime / Liveblocks (fast to start, but per-connection pricing and less control over rate limits).

## Consequences
Scales by station naturally. Needs a Cloudflare account. Verify current Durable Objects pricing and limits before deploying.
