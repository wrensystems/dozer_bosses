import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { offlinePackBuild } from "./offlinePackBuild.mjs";
import { mapShellBuild } from "./mapShellBuild.mjs";

export default defineConfig({
  plugins: [react(), offlinePackBuild(), mapShellBuild()],
  build: {
    rollupOptions: {
      input: {
        app: "index.html",
        map: "map/index.html",
        mapLicences: "map/licences.html",
      },
    },
  },
  server: {
    host: true,
    watch: process.env.CHOKIDAR_USEPOLLING ? { usePolling: true } : undefined,
    proxy: { "/api": process.env.VITE_PROXY_TARGET || "http://localhost:8000" },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./tests/setup.js",
    include: ["tests/**/*.test.{js,jsx}"],
  },
});
