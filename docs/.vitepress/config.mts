import { withMermaid } from "vitepress-plugin-mermaid";

// base matches the future GitHub Pages project URL
// (https://<user>.github.io/amphitheater/) — set day one so links never
// re-bake; a custom domain later would drop it.
export default withMermaid({
  title: "Amphitheater",
  description: "A very small, self-hosted screen sharing app.",
  base: "/amphitheater/",

  themeConfig: {
    nav: [{ text: "Home", link: "/" }],

    sidebar: [
      {
        text: "Overview",
        items: [{ text: "What is Amphitheater?", link: "/" }],
      },
    ],

    search: { provider: "local" },
  },

  // mermaid rides CJS deps (fastdom et al.) that vite's dev-time
  // optimizer must prebundle or ESM default-export interop breaks —
  // the plugin's documented workaround for strict-pnpm setups.
  vite: {
    optimizeDeps: {
      include: ["mermaid"],
    },
  },
});
