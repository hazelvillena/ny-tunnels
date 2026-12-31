// The poster's rules: which floor a thing belongs to, how far that floor is lifted, and the line that ties a stair to
// where it arrives. Floors part straight up or down, never sideways.
import { runOf, turnedOut } from '../core/shape.js';

export const tierOf = (poster, z) => poster.floors.find(f => z >= f.from && z < f.to);

// a stair, escalator or elevator rides with the floor at its foot
export const footOf = r => (r.ramp ? Math.min(r.ramp.z0, r.ramp.z1) : r.z);
export const headOf = r => (r.ramp ? Math.max(r.ramp.z0, r.ramp.z1) : r.z);

export const liftOf = (poster, arrangement, z) => arrangement.lift[tierOf(poster, z).id];

// from each stair's head to the floor it reaches, where the two have parted: { id, from, u, v, z0, z1 } in the drawing's ft
export function guidesOf(spec, poster, arrangement) {
  return spec.rooms.filter(r => r.ramp).flatMap(r => {
    const [u0, v0, u1, v1] = runOf(r), { axis, z0, z1 } = r.ramp, head = headOf(r), far = z1 > z0; // z0 at the run's low end, z1 at its high end
    const a = liftOf(poster, arrangement, footOf(r)), b = liftOf(poster, arrangement, head);
    if (a === b) return [];
    const [u, v] = turnedOut(r, axis === 'u' ? (far ? u1 : u0) : (u0 + u1) / 2, axis === 'v' ? (far ? v1 : v0) : (v0 + v1) / 2);
    return [{ id: r.id, from: tierOf(poster, footOf(r)).id, u, v, z0: head + a, z1: head + b }];
  });
}
