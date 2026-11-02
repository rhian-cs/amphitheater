import { withMermaid } from "vitepress-plugin-mermaid";

// base matches the future GitHub Pages project URL
// (https://<user>.github.io/amphitheater/) — set day one so links never
// re-bake; a custom domain later would drop it.
export default withMermaid({
  title: "Amphitheater",
  description: "A very small, self-hosted screen sharing app.",
  base: "/amphitheater/",

  head: [["link", { rel: "icon", href: "/amphitheater/favicon.png" }]],

  themeConfig: {
    logo: "/logo.png",
    nav: [
      { text: "Home", link: "/" },
      { text: "Getting Started", link: "/getting-started/docker" },
      { text: "Architecture", link: "/architecture/overview" },
    ],

    sidebar: [
      {
        text: "Overview",
        items: [
          { text: "What is Amphitheater?", link: "/what-is-amphitheater" },
        ],
      },
      {
        text: "Getting Started",
        items: [
          { text: "Run it with Docker", link: "/getting-started/docker" },
          { text: "A free domain (DuckDNS)", link: "/getting-started/duckdns" },
        ],
      },
      {
        text: "Architecture",
        items: [
          { text: "Overview", link: "/architecture/overview" },
          { text: "Screen sharing", link: "/architecture/screensharing" },
          { text: "Networking", link: "/architecture/networking" },
        ],
      },
      {
        text: "Usage",
        items: [{ text: "Using rooms", link: "/usage" }],
      },
      {
        text: "Administration",
        items: [{ text: "Accounts and oversight", link: "/administration" }],
      },
      {
        text: "Desktop",
        items: [
          { text: "The desktop app (Linux)", link: "/desktop" },
          { text: "The Audio Layer", link: "/audio-layer" },
        ],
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
