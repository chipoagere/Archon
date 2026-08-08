import { redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";

/**
 * Shell for deployment-wide screens.
 *
 * Only checks that somebody is signed in. Whether they may see anything here is
 * decided per page by `getPlatformContext`, because authorization must not
 * depend on a layout — a page added later under this group would otherwise
 * inherit an access decision nobody wrote for it.
 */
export default async function PlatformLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  return <div className="flex min-h-screen flex-col">{children}</div>;
}
