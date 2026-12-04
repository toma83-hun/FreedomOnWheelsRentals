import { RegisterForm } from "@/components/auth-forms";
export const metadata = { title: "Create account" };
export default async function Register({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <RegisterForm next={(await searchParams).next} />;
}
