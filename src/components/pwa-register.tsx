"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Registers the service worker (auto-updating) and sends a cookieless pageview beacon. */
export function PwaRegister() {
  const path = usePathname();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then((reg) => {
      reg.update().catch(() => {});
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        w?.addEventListener("statechange", () => {
          if (w.state === "installed" && navigator.serviceWorker.controller) w.postMessage("SKIP_WAITING");
        });
      });
    }).catch(() => {});
    // Only an UPDATE (an existing worker being replaced) warrants a reload. On a first visit the new
    // worker claims the page too, and reloading then would interrupt the visitor for no reason.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // New version activated. Reload once, but never interrupt someone typing in a form.
      if (!hadController || reloaded || document.activeElement?.tagName === "INPUT" || document.activeElement?.tagName === "TEXTAREA") return;
      reloaded = true;
      window.location.reload();
    });
  }, []);
  useEffect(() => {
    if (path.startsWith("/admin")) return;
    const params = new URLSearchParams(window.location.search);
    const body = JSON.stringify({ name: "pageview", path, referrer: document.referrer || null, utm: params.get("utm_source") });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/analytics", new Blob([body], { type: "application/json" }));
    else fetch("/api/analytics", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
  }, [path]);
  return null;
}
