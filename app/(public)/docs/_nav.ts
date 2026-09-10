export const DOCS_NAV = [
  {
    title: "Overview",
    items: [{ href: "/docs", label: "Getting started" }],
  },
  {
    title: "Deployment",
    items: [{ href: "/docs/deployment", label: "Deploying Archon" }],
  },
  {
    title: "Using Archon",
    items: [{ href: "/docs/guide", label: "The lab workflow" }],
  },
  {
    title: "Desktop app",
    items: [{ href: "/docs/desktop", label: "Downloads & offline mode" }],
  },
  {
    title: "Connecting other systems",
    items: [
      { href: "/docs/api", label: "API reference" },
      { href: "/docs/webhooks", label: "Webhooks" },
    ],
  },
  {
    title: "Help",
    items: [
      { href: "/docs/faq", label: "FAQ" },
      { href: "/docs/support", label: "Support" },
    ],
  },
] as const;
