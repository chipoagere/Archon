"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/src/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { useOrg } from "@/src/components/providers/org-provider";

interface SidebarNavProps extends React.HTMLAttributes<HTMLElement> {
  items: {
    href: string;
    title: string;
  }[];
}

export function SidebarNav({ className, items, ...props }: SidebarNavProps) {
  const pathname = usePathname();
  const { organization } = useOrg();

  return (
    <nav
      className={cn(
        "flex space-x-2 lg:flex-col lg:space-x-0 lg:space-y-1 overflow-x-auto",
        className
      )}
      {...props}
    >
      {items.map((item) => {
         // Construct full href relative to org
         const href = `/${organization?.slug}/settings${item.href}`;
         const isActive = pathname === href || (item.href === "" && pathname === `/${organization?.slug}/settings`);

         return (
            <Link
            key={item.href}
            href={href}
            className={cn(
                buttonVariants({ variant: "ghost" }),
                isActive
                ? "bg-muted hover:bg-muted"
                : "hover:bg-transparent hover:underline",
                "justify-start"
            )}
            >
            {item.title}
            </Link>
        )
      })}
    </nav>
  );
}
