import Link from "next/link";
import { GalleryVerticalEnd } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { siteConfig } from "@/src/config/site";

/** The logo row shared by login, signup, forgot-password and reset-password. */
export function AuthPageHeader() {
  return (
    <div className="flex items-center justify-center gap-2 md:justify-between">
      <Link href="/" className="flex items-center gap-2 font-medium">
        <div className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-md">
          <GalleryVerticalEnd className="size-4" />
        </div>
        {siteConfig.name}
      </Link>
      <ThemeToggle className="hidden md:inline-flex" />
    </div>
  );
}
