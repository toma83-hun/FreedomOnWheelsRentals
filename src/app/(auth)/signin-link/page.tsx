import { SignInLinkForm } from "@/components/auth-forms";

export const metadata = { title: "Sign in", robots: { index: false } };
// The link is used by pressing Continue (a POST), never on page load, so email link scanners can't use it up.
export default async function SignInLink({ searchParams }: { searchParams: Promise<{ token?: string; next?: string }> }) {
  const { token, next } = await searchParams;
  const safe = next && /^\/(?!\/)[\w\-/?=&%.]*$/.test(next) ? next : undefined;
  return token ? <SignInLinkForm token={token} next={safe} /> : <p>This sign-in link is incomplete. Please use the full link from your email.</p>;
}
