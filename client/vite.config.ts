import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Local dev: REST (and later ws) calls go through Vite to the
      // Fastify dev server, so the browser sees one origin.
      "/api": process.env.AMPHI_DEV_SERVER ?? "http://127.0.0.1:3000",
    },
  },
});
