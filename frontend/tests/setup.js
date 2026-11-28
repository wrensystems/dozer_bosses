import "@testing-library/jest-dom/vitest";

// Newer Node versions expose a broken global localStorage that shadows jsdom's.
if (typeof localStorage === "undefined" || typeof localStorage.getItem !== "function") {
  const store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
      clear: () => store.clear(),
    },
  });
}
