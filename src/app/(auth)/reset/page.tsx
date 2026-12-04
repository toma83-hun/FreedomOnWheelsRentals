import { ResetCompleteForm, ResetRequestForm } from "@/components/auth-forms";
export const metadata = { title: "Reset password" };
export default async function Reset({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return token ? <ResetCompleteForm token={token} /> : <ResetRequestForm />;
}
