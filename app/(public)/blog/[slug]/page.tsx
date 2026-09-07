import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BLOG_POSTS, getPostMeta } from "@/src/lib/blog/posts";
import { BlogPost } from "../blog-shell";
import SelfHostedIsARequirementNotAPreference from "../posts/self-hosted-is-a-requirement-not-a-preference";
import WhatMakesAnAuditTrailTamperEvident from "../posts/what-makes-an-audit-trail-tamper-evident";
import WhyElabftwIsFreeIsTheWrongQuestion from "../posts/why-elabftw-is-free-is-the-wrong-question";
import DataSovereigntyAcrossTheResearchIndustry from "../posts/data-sovereignty-across-the-research-industry";
import SampleCollectionWorkflowsImportsAndDatasets from "../posts/sample-collection-workflows-imports-and-datasets";
import IndustryGrowthRaisesTheComplianceBar from "../posts/industry-growth-raises-the-compliance-bar";

/**
 * One entry per file in `posts/`. Static imports (rather than a fully dynamic
 * `import(...)` keyed by slug) so the bundler can see every post at build time.
 */
const POST_COMPONENTS: Record<string, React.ComponentType> = {
  "self-hosted-is-a-requirement-not-a-preference": SelfHostedIsARequirementNotAPreference,
  "what-makes-an-audit-trail-tamper-evident": WhatMakesAnAuditTrailTamperEvident,
  "why-elabftw-is-free-is-the-wrong-question": WhyElabftwIsFreeIsTheWrongQuestion,
  "data-sovereignty-across-the-research-industry": DataSovereigntyAcrossTheResearchIndustry,
  "sample-collection-workflows-imports-and-datasets": SampleCollectionWorkflowsImportsAndDatasets,
  "industry-growth-raises-the-compliance-bar": IndustryGrowthRaisesTheComplianceBar,
};

export async function generateStaticParams() {
  return BLOG_POSTS.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const meta = getPostMeta(slug);
  if (!meta) return {};
  return { title: meta.title, description: meta.description };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const meta = getPostMeta(slug);
  const Content = POST_COMPONENTS[slug];
  if (!meta || !Content) notFound();

  return (
    <BlogPost meta={meta}>
      <Content />
    </BlogPost>
  );
}
