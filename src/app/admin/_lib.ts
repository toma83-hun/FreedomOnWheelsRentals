import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin, type User } from "@/lib/auth";
import { BookingError } from "@/lib/booking";
import { PaymentError } from "@/lib/payments";

export function isRedirect(e: unknown) {
  return typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
}

/** Wraps an admin server action: enforces admin+MFA, maps known errors to ?err=, redirects back with ?msg=. */
export function adminAction(fn: (admin: User, fd: FormData) => Promise<string | void>, opts: { back: (fd: FormData) => string; revalidate?: string[] }) {
  return async (fd: FormData) => {
    const admin = await requireAdmin();
    const back = opts.back(fd);
    let msg: string | void;
    try {
      msg = await fn(admin, fd);
    } catch (e) {
      if (isRedirect(e)) throw e;
      const known = e instanceof BookingError || e instanceof PaymentError || (e instanceof Error && e.name === "AdminInputError");
      if (!known) console.error(e);
      redirect(`${back}${back.includes("?") ? "&" : "?"}err=${encodeURIComponent(known ? (e as Error).message : "Something went wrong. Nothing was changed.")}`);
    }
    for (const p of opts.revalidate ?? []) revalidatePath(p, p.endsWith("]") ? "page" : undefined);
    redirect(`${back}${back.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg || "Saved")}`);
  };
}

export class AdminInputError extends Error { name = "AdminInputError"; }
export const str = (fd: FormData, k: string, max = 5000) => String(fd.get(k) ?? "").trim().slice(0, max);
export const int = (fd: FormData, k: string): number | null => { const v = str(fd, k); if (v === "") return null; const n = Number(v); if (!Number.isInteger(n)) throw new AdminInputError(`${k} must be a whole number`); return n; };
export const bool = (fd: FormData, k: string) => fd.get(k) === "on" || fd.get(k) === "true";
export function cents(fd: FormData, k: string): number | null {
  const v = str(fd, k).replace(/[$,\s]/g, "");
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new AdminInputError(`Invalid amount for ${k}`);
  return Math.round(n * 100);
}
export function date(fd: FormData, k: string): string {
  const v = str(fd, k);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new AdminInputError(`Please choose a valid ${k.replace("_", " ")}`);
  return v;
}
export function revalidatePublic() {
  revalidatePath("/", "layout");
}
