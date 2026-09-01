import type { Metadata } from "next";
import { DocsSidebar } from "./docs-sidebar";

export const metadata: Metadata = {
  title: {
    template: "%s — Archon Docs",
    default: "Documentation — Archon",
  },
};

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl gap-10 px-6 py-10">
      <aside className="hidden w-56 shrink-0 md:block">
        <div className="sticky top-24">
          <DocsSidebar />
        </div>
      </aside>
      <div className="min-w-0 flex-1 pb-20">{children}</div>
    </div>
  );
}
