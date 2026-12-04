import Link from "next/link";
import { Logo } from "@/components/brand";
import { PreviewBanner } from "@/components/ui";

export const metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-sand-100 to-sand-50">
      <PreviewBanner />
      <main id="main" className="mx-auto flex max-w-md flex-col px-5 py-12">
        <Link href="/" className="self-center" aria-label="Home"><Logo /></Link>
        <div className="card mt-10 p-6 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
