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
  {
    slug: "what-makes-an-audit-trail-tamper-evident",
    title: "What makes an audit trail actually tamper-evident",
    description:
      "Most ELNs will tell you they log every change. That's a different claim from tamper-evident, and the gap between them is exactly what an assessor is trained to probe.",
    date: "2026-09-05",
    tags: ["Audit trail", "Security"],
  },
  {
    slug: "why-elabftw-is-free-is-the-wrong-question",
    title: "Why “elabFTW is free” is the wrong question",
    description:
      "The honest answer to “why would we pay for this” isn't a feature comparison — it's that free and paid solve different problems, and most labs don't need the paid one yet.",
    date: "2026-09-05",
    tags: ["Buying guide", "Pricing"],
  },
  {
    slug: "data-sovereignty-across-the-research-industry",
    title: "Data sovereignty is becoming the industry's default constraint",
    description:
      "Data residency isn't a niche compliance concern anymore — it's the backdrop every lab, funder and regulator across the industry is now building around.",
    date: "2026-09-07",
    tags: ["Data sovereignty", "Industry trends"],
  },
  {
    slug: "sample-collection-workflows-imports-and-datasets",
    title: "From sample intake to exportable dataset: how the pipeline works",
    description:
      "A walk through what actually happens between logging a sample and handing an assessor a dataset — workflows, bulk import, file attachments, and generated extracts.",
    date: "2026-09-07",
    tags: ["Product", "Samples"],
  },
  {
    slug: "industry-growth-raises-the-compliance-bar",
    title: "A growing lab market doesn't lower the bar — it raises it",
    description:
      "More laboratories chasing accreditation doesn't make accreditation easier to get. It's exactly why boards and funders keep tightening what counts as evidence.",
    date: "2026-09-07",
    tags: ["Industry trends", "Accreditation"],
  },
] as const;

export function getPostMeta(slug: string): BlogPostMeta | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}

/** Newest first — the order the index and "more posts" lists use. */
export function sortedPosts(): readonly BlogPostMeta[] {
  return [...BLOG_POSTS].sort((a, b) => b.date.localeCompare(a.date));
}
