/**
 * Blog post registry.
 *
 * Metadata lives here, separate from post content, so the index page can list
 * and sort every post without importing each one's content component — the
 * same split `LEGAL_DOCUMENTS` uses in `src/lib/legal/company.ts`.
 *
 * To publish a new post:
 *   1. Add a `<slug>.tsx` file under `app/(public)/blog/posts/` that default-exports
 *      the article body (JSX, no wrapper — the shell provides that).
 *   2. Add an entry below.
 *   3. Import and map the component in `app/(public)/blog/[slug]/page.tsx`.
 */

export interface BlogPostMeta {
  slug: string;
  title: string;
  /** One or two sentences shown on the index card and used as the meta description. */
  description: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  tags: readonly string[];
}

export const BLOG_POSTS: readonly BlogPostMeta[] = [
  {
    slug: "self-hosted-is-a-requirement-not-a-preference",
    title: "Self-hosted is a compliance requirement, not a preference",
    description:
      "For a testing lab pursuing ISO/IEC 17025, where the data lives isn't an IT decision — it's often the thing that disqualifies a cloud ELN before an assessor ever looks at the audit trail.",
    date: "2026-09-05",
    tags: ["Data sovereignty", "ISO/IEC 17025"],
  },
] as const;

export function getPostMeta(slug: string): BlogPostMeta | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}

/** Newest first — the order the index and "more posts" lists use. */
export function sortedPosts(): readonly BlogPostMeta[] {
  return [...BLOG_POSTS].sort((a, b) => b.date.localeCompare(a.date));
}
