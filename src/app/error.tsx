"use client";
/* Friendly fallback when a page cannot be rendered, e.g. the database is briefly unreachable (a hosted database
 * waking up, or paused at its free monthly limit). Shows no technical details; the error is logged on the server. */
import Link from "next/link";
import { Logo } from "@/components/brand";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center bg-sand-50 px-6 text-center">
      <Link href="/" aria-label="Home"><Logo /></Link>
      <h1 className="mt-12 text-3xl font-semibold text-forest-900">We hit a bump in the road</h1>
      <p className="mt-3 max-w-md text-muted">This page is temporarily unavailable. Please try again in a few minutes.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => reset()} className="btn btn-primary">Try again</button>
        <Link href="/" className="btn btn-ghost">Go home</Link>
      </div>
    </main>
  );
}
