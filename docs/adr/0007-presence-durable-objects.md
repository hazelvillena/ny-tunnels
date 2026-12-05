# 0007 Presence via one Durable Object per complex

Proposed, 2026-12-05

**Context.** Anonymous, cheap, naturally bounded rooms.

**Decision.** Worker routes WebSockets to a Durable Object per complex, with hibernation. Preset emotes, no storage. Location resolved on-device.

**Alternatives.** Node + Socket.IO (always-on server), Liveblocks/Supabase (per-connection pricing).

**Consequence.** Needs a Cloudflare account. Check pricing before launch.
