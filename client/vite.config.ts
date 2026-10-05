import { createRequire } from "node:module";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vite";

// rollup-plugin-license's CJS build pairs with an ESM-style default
// in its types, which nodenext can't call — require it instead and
// cast to the shape vite consumes.
const license = createRequire(import.meta.url)("rollup-plugin-license") as (
  options: Record<string, unknown>,
) => Plugin;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // §4.11: the shipped bundle's licenses, generated at build time —
    // the About page fetches this as a static asset (web and app://
    // shell alike; both serve dist/). Never hand-maintained. Absolute
    // path: the plugin fs-writes during generateBundle, and a bare
    // filename dies on mkdir('') under rolldown.
    license({
      thirdParty: {
        output: {
          file: resolve(import.meta.dirname, "dist/third-party-licenses.txt"),
        },
        includePrivate: false,
      },
    }),
  ],
  server: {
    proxy: {
      // Local dev: REST and room ws go through Vite to the Fastify dev
      // server, so the browser sees one origin.
      "/api": {
        target: process.env.AMPHI_DEV_SERVER ?? "http://127.0.0.1:3000",
        ws: true,
      },
    },
  },
});
