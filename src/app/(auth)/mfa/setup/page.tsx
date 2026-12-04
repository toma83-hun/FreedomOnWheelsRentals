import { redirect } from "next/navigation";
import { MfaSetupForm } from "@/components/auth-forms";
import { getSession } from "@/lib/auth";
export const metadata = { title: "Set up two-step verification" };
export default async function Setup() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.user.totp_enabled) redirect("/mfa");
  return <MfaSetupForm />;
}
