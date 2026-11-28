export const demoQuery = "scenario=jasper-2024";
export const demoTokenKey = "jasper_demo_household";
export const inDemo = () => new URLSearchParams(window.location.search).get("scenario") === "jasper-2024";
export const storageKey = key => inDemo() ? "jasper_demo_" + key : key;

export function scenarioPath(path) {
  if (!inDemo() || typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) return path;
  const url = new URL(path, window.location.origin);
  url.searchParams.set("scenario", "jasper-2024");
  return url.pathname + url.search + url.hash;
}
