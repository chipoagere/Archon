/**
 * Prose chrome shared by every /docs page — mirrors the styling approach in
 * src/components/legal/legal-shell.tsx (utility-class prose, no typography
 * plugin) without that component's legal-specific footer/banner.
 */
export function DocsPage({
  title,
  lede,
  children,
}: {
  title: string;
  lede?: string;
  children: React.ReactNode;
}) {
  return (
    <article className="max-w-[52rem]">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {lede && <p className="mt-3 text-lg leading-relaxed text-muted-foreground">{lede}</p>}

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
          [&_table]:w-full [&_table]:text-sm
          [&_th]:border-b [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold
          [&_td]:border-b [&_td]:py-2 [&_td]:align-top [&_td]:text-muted-foreground
          [&_code]:rounded [&_code]:bg-muted [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]
        "
      >
        {children}
      </div>
    </article>
  );
}

/** A block of code or a terminal example. Not `[&_code]`-styled — this is the block form. */
export function CodeBlock({ children, label }: { children: string; label?: string }) {
  return (
    <div className="not-prose overflow-hidden rounded-lg border">
      {label && (
        <div className="border-b bg-muted/50 px-3 py-1.5 text-xs font-medium text-muted-foreground">
          {label}
        </div>
      )}
      <pre className="overflow-x-auto bg-muted/30 p-4 text-xs leading-relaxed">
        <code className="font-mono">{children}</code>
      </pre>
    </div>
  );
}
