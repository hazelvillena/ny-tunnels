// A no-op DOM so the station can be built under Node: these tests read geometry, not pixels or labels.
const noop = () => new Proxy(() => {}, { get: (t, k) => (k === 'then' ? undefined : (t[k] ??= noop())), apply: () => noop() });
const el = () => Object.assign(noop(), { style: {}, dataset: {}, width: 0, height: 0 });
globalThis.document ??= { documentElement: el(), createElement: el };
globalThis.getComputedStyle ??= () => ({ getPropertyValue: () => '' });
globalThis.ImageData ??= class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
