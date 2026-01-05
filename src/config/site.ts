export const siteConfig = {
  name: "Archon",
  description:
    "Secure, compliant, and scalable Electronic Lab Notebook (ELN) and research data management platform.",
  url: process.env.NEXT_PUBLIC_APP_URL || "https://archon.africau.co.zw/",
  ogImage: "",
  links: {
    docs: "/docs",
    terms: "/terms",
    privacy: "/privacy",
  },
  author: {
    name: "Archon Team",
    url: "#",
  },
} as const;

export type SiteConfig = typeof siteConfig;
