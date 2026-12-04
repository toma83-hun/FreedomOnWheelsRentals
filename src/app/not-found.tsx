import Link from "next/link";
import { Logo } from "@/components/brand";

export const metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center bg-sand-50 px-6 text-center">
      <Link href="/" aria-label="Home"><Logo /></Link>
      <p className="mt-12 font-display text-7xl font-semibold text-sunset-500">404</p>
      <h1 className="mt-4 text-3xl font-semibold text-forest-900">This road doesn't go anywhere</h1>
      <p className="mt-3 max-w-md text-muted">The page you're looking for has moved or doesn't exist.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3"><Link href="/" className="btn btn-primary">Go home</Link><Link href="/rvs" className="btn btn-ghost">See our RVs</Link></div>
    </main>
  );
}
