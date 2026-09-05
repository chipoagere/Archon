import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { sortedPosts, type BlogPostMeta } from "@/src/lib/blog/posts";

function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Chrome shared by every blog post: back link, title, date, tags, and prose
 * styling. Mirrors `src/components/legal/legal-shell.tsx` so long-form content
 * reads consistently across the site.
 */
export function BlogPost({
  meta,
  children,
}: {
  meta: BlogPostMeta;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto w-full max-w-[46rem] px-6 py-14">
      <nav className="mb-8 text-sm">
        <Link href="/blog" className="text-muted-foreground hover:text-foreground">
          &larr; All posts
        </Link>
      </nav>

      <div className="flex flex-wrap items-center gap-2">
        {meta.tags.map((tag) => (
          <Badge key={tag} variant="outline">
            {tag}
          </Badge>
        ))}
      </div>

      <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{meta.title}</h1>

      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{meta.description}</p>

      <time dateTime={meta.date} className="mt-6 block border-y py-3 text-sm text-muted-foreground">
        {formatDate(meta.date)}
      </time>

      <div
        className="
          mt-8 space-y-5 text-[0.95rem] leading-7
          [&_h2]:mt-11 [&_h2]:scroll-mt-24 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight
          [&_h3]:mt-8 [&_h3]:text-base [&_h3]:font-semibold
          [&_p]:text-muted-foreground
          [&_li]:text-muted-foreground
          [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-1.5
          [&_ol]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1.5
          [&_strong]:font-semibold [&_strong]:text-foreground
          [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-foreground
        "
      >
        {children}
      </div>

      <MorePosts current={meta.slug} />
    </article>
  );
}

function MorePosts({ current }: { current: string }) {
  const others = sortedPosts().filter((post) => post.slug !== current);
  if (others.length === 0) return null;

  return (
    <nav className="mt-16 border-t pt-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        More posts
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {others.map((post) => (
          <li key={post.slug}>
            <Link
              href={`/blog/${post.slug}`}
              className="text-sm underline underline-offset-4 hover:text-foreground"
            >
              {post.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
