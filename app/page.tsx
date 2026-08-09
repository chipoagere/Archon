import { redirect } from "next/navigation";
import { getSession, getUserOrganizations } from "@/src/lib/auth/get-session";

/**
 * The root of the site.
 *
 * There is no longer a public face to Archon — no landing page, no pricing, no
 * marketing. This deployment is the application itself, so "/" is not a
 * destination, it is a junction: send people to their work if they are signed
 * in, and to the door if they are not.
 *
 * Sending a signed-in user to their first laboratory rather than to a chooser
 * is deliberate. Almost everybody belongs to exactly one, so a chooser would be
 * a page whose only purpose is to be clicked through.
 */
export default async function RootPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const organizations = await getUserOrganizations();
  if (organizations && organizations.length > 0) {
    redirect(`/${organizations[0].slug}`);
  }

  // Signed in but belonging to nothing yet — they still have to create a
  // laboratory before there is anything to show them.
  redirect("/onboarding");
}
