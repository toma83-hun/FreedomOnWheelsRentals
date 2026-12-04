import { redirect } from "next/navigation";
import { MfaForm } from "@/components/auth-forms";
import { getSession } from "@/lib/auth";
export const metadata = { title: "Verify" };
export default async function Mfa({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.user.totp_enabled) redirect("/mfa/setup");
  return <MfaForm next={(await searchParams).next} />;
}
