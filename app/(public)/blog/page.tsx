import type { Metadata } from "next";
import Link from "next/link";
import { IconArrowRight } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { sortedPosts } from "@/src/lib/blog/posts";

export const metadata: Metadata = {
  title: "Blog",
  description:
    "Notes on data sovereignty, laboratory accreditation, and building an electronic lab notebook that works air-gapped.",
};

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default function BlogIndexPage() {
  const posts = sortedPosts();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-16">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Blog
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          Notes from the lab bench
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
          Writing on data sovereignty, accreditation, and what it actually takes to run a
          compliant laboratory without handing your records to someone else&rsquo;s cloud.
        </p>
      </header>

      {posts.length === 0 ? (
        <p className="mt-12 text-muted-foreground">Nothing published yet — check back soon.</p>
      ) : (
        <ul className="mt-12 divide-y">
          {posts.map((post) => (
            <li key={post.slug} className="py-8 first:pt-0">
              <Link href={`/blog/${post.slug}`} className="group block">
                <div className="flex flex-wrap items-center gap-2">
                  {post.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                  <time dateTime={post.date} className="text-xs text-muted-foreground">
                    {formatDate(post.date)}
                  </time>
                </div>
                <h2 className="mt-3 text-2xl font-semibold tracking-tight group-hover:underline underline-offset-4">
                  {post.title}
                </h2>
                <p className="mt-2 leading-relaxed text-muted-foreground">{post.description}</p>
                <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium">
                  Read more
                  <IconArrowRight className="size-4" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
