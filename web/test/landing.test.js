import { it, expect } from 'vitest';
import { landing } from '../src/core/landing.js';

it.each([['', 'map'], ['#map', 'map'], ['#library', 'map'], ['#trains', 'map'], ['#network', 'map'], ['#no-such-place', 'map'], ['#ride', 'ride'], ['#fulton', 'station'], ['#station', 'station']])(
  'the address %s lands on: %s', (hash, mode) => expect(landing(hash, ['fulton'])).toBe(mode));
