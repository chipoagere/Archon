import { auth } from "./auth";
import { headers } from "next/headers";
import { getUserOrganizations as getUserOrganizationsQuery } from "@/src/lib/db/queries/organizations";

export async function getSession() {
  return await auth.api.getSession({
    headers: await headers(),
  });
}

export async function getUserOrganizations() {
  const session = await getSession();
  if (!session) return [];
  
  return await getUserOrganizationsQuery(session.user.id);
}

export async function checkOrganizationMembership(organizationId: string) {
  const session = await getSession();
  if (!session) return false;

  const organizations = await getUserOrganizations();
  return organizations?.find((org) => org.id === organizationId) || false;
}