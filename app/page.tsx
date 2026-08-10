import { redirect } from "next/navigation";
import { getSession, getUserOrganizations } from "@/src/lib/auth/get-session";
import { getPilotAvailability } from "@/src/lib/licence/pilot-availability";
import { LandingPage } from "@/src/components/landing/landing-page";

/**
 * The root of the site.
 *
 * Still a junction for anyone who is signed in: send people to their work
 * rather than to a page about the product they already use. Sending them to
 * their first laboratory rather than to a chooser is deliberate — almost
 * everybody belongs to exactly one, so a chooser would be a page whose only
 * purpose is to be clicked through.
 *
 * For a signed-out visitor it is now the landing page. Pricing and the legal
 * documents were already reachable without an account; arriving at the root of
 * a product you are evaluating and being shown only a login form was the gap.
 */

/** Pilot availability is a live count, so this page must not be cached. */
export const dynamic = "force-dynamic";

export default async function RootPage() {
  const session = await getSession();

  if (!session) {
    const pilot = await getPilotAvailability();
    return <LandingPage pilot={pilot} />;
  }

  const organizations = await getUserOrganizations();
  if (organizations && organizations.length > 0) {
    redirect(`/${organizations[0].slug}`);
  }

  // Signed in but belonging to nothing yet — they still have to create a
  // laboratory before there is anything to show them.
  redirect("/onboarding");
}
