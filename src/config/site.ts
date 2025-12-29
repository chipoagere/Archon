export const siteConfig = {
  name: "Acme Inc.",
  description:
    "A modern, multi-tenant dashboard built with Next.js 15 and Better Auth.",
  url: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  ogImage: "https://your-domain.com/og-image.png",
  links: {
    twitter: "https://twitter.com/yourusername",
    github: "https://github.com/yourusername/repo",
    docs: "/docs",
    terms: "/terms",
    privacy: "/privacy",
  },
  author: {
    name: "Your Name",
    url: "https://your-website.com",
  },
} as const;

export type SiteConfig = typeof siteConfig;
