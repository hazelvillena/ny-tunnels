// A phone, upright or on its side: the layout under your thumb (styles/app.css has the same line)
export const PHONE = globalThis.matchMedia?.('(max-width:700px),(max-height:500px) and (pointer:coarse)') ?? { matches: false, addEventListener() {} };
