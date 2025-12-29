import { redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";

export default async function Home() {
  const session = await getSession();

  if (session) {
    redirect("/onboarding");
  } else {
    redirect("/login");
  }
}
