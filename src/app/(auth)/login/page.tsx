import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { getSession } from "@/lib/auth";

export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const sp = await searchParams;
  const s = await getSession();
  if (s) redirect(s.user.role === "admin" ? "/admin" : sp.next ?? "/account");
  return <LoginForm next={sp.next} notice={sp.reset ? "Password updated. Please sign in." : undefined} />;
}
