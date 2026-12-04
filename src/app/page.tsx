import { redirect } from "next/navigation";
import { portalHome, requireUser } from "@/lib/auth/context";

/** Sends each person to the portal for their highest role. */
export default async function Home() {
  const ctx = await requireUser();
  redirect(portalHome(ctx));
}
