import Link from "next/link";

export function AdminPage({ title, subtitle, actions, children, sp }: { title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode; sp?: { msg?: string; err?: string } }) {
  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold text-forest-900 sm:text-3xl">{title}</h1>{subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}</div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {sp?.msg && <p role="status" className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{sp.msg}</p>}
      {sp?.err && <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-900">{sp.err}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

export function Panel({ title, children, actions, className = "" }: { title?: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      {(title || actions) && <div className="mb-4 flex items-center justify-between gap-2">{title && <h2 className="text-lg font-semibold text-forest-900">{title}</h2>}{actions}</div>}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, href }: { label: string; value: string; hint?: string; href?: string }) {
  const inner = (<><p className="text-xs font-semibold uppercase tracking-wider text-muted">{label}</p><p className="mt-1 font-display text-3xl font-semibold text-forest-900">{value}</p>{hint && <p className="mt-1 text-xs text-muted">{hint}</p>}</>);
  return href ? <Link href={href} className="card block p-5 hover:shadow-lg">{inner}</Link> : <div className="card p-5">{inner}</div>;
}

export function Field({ label, name, defaultValue, type = "text", hint, required, step, placeholder, textarea, rows }: { label: string; name: string; defaultValue?: string | number | null; type?: string; hint?: string; required?: boolean; step?: string; placeholder?: string; textarea?: boolean; rows?: number }) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      {textarea ? <textarea className="input" id={name} name={name} defaultValue={defaultValue ?? ""} rows={rows ?? 4} placeholder={placeholder} required={required} />
        : <input className="input" id={name} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} step={step} placeholder={placeholder} inputMode={type === "number" ? "decimal" : undefined} />}
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Check({ label, name, defaultChecked, hint }: { label: string; name: string; defaultChecked?: boolean; hint?: string }) {
  return (
    <label className="flex items-start gap-3 py-1 text-sm"><input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-0.5 h-5 w-5 accent-forest-800" /><span>{label}{hint && <span className="block text-xs text-muted">{hint}</span>}</span></label>
  );
}

export function Submit({ children = "Save", tone = "dark", small }: { children?: React.ReactNode; tone?: "dark" | "primary" | "ghost" | "danger"; small?: boolean }) {
  const cls = { dark: "btn-dark", primary: "btn-primary", ghost: "btn-ghost", danger: "bg-red-700 text-white hover:bg-red-800" }[tone];
  return <button className={`btn ${cls} ${small ? "!min-h-9 !px-3 !py-1.5 text-sm" : ""}`}>{children}</button>;
}

export const dollars = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));
