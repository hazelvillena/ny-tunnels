// How a station's depth is known (system.json depth_src, pipeline/build_system.py), as a provenance class and a word
const DEPTH = {
  documented: { cls: 'sourced', word: 'documented' },
  rises: { cls: 'derived', word: 'from MTA records' }, // platform level summed from elevator and escalator rises
  inside: { cls: 'derived', word: 'from its plan or mapped stairs' }, // library/interiors (pipeline/interior.py depths)
  survey: { cls: 'derived', word: 'laser survey' }, // library/heights.json
  estimated: { cls: 'estimated', word: 'estimated' },
  default: { cls: 'estimated', word: 'estimated' },
};
export const depthOf = s => DEPTH[s.depth_src] || DEPTH.default;
export const depthKnown = s => depthOf(s).cls !== 'estimated';
