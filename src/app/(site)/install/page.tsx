import { Breadcrumbs, PageHero } from "@/components/ui";
import { InstallButton } from "@/components/install-button";
import { pageMeta } from "@/lib/seo";

export const generateMetadata = () => pageMeta({ title: "Get the FreedomOnWheels App", description: "Install the FreedomOnWheels Rentals app on your iPhone, Android phone or computer — no app store required.", path: "/install" });

export default function Install() {
  return (
    <>
      <PageHero eyebrow="App" title="Get the app" intro="Install FreedomOnWheels on your phone or computer for one-tap access to your trips, payments and agreements. It's free, takes seconds and doesn't need an app store. The website works fully without installing.">
        <Breadcrumbs items={[{ name: "Home", path: "/" }, { name: "Get the app" }]} />
      </PageHero>
      <section className="mx-auto grid max-w-5xl gap-6 px-4 py-14 sm:px-6 md:grid-cols-3">
        <div className="card p-6"><h2 className="text-xl font-semibold text-forest-900">iPhone & iPad</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-forest-900"><li>Open this site in <strong>Safari</strong>.</li><li>Tap the <strong>Share</strong> button (square with an arrow).</li><li>Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</li><li>To get trip notifications, open the app from your Home Screen and turn them on in your account (iOS 16.4+).</li></ol></div>
        <div className="card p-6"><h2 className="text-xl font-semibold text-forest-900">Android</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-forest-900"><li>Open this site in <strong>Chrome</strong>.</li><li>Tap <strong>Install app</strong> below, or the ⋮ menu → <strong>Install app</strong>.</li><li>Confirm. The app appears in your app drawer.</li></ol><div className="mt-4"><InstallButton /></div></div>
        <div className="card p-6"><h2 className="text-xl font-semibold text-forest-900">Desktop</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-forest-900"><li>In <strong>Chrome</strong> or <strong>Edge</strong>, click the install icon in the address bar.</li><li>Or use the button below.</li><li>On Mac Safari 17+: File → <strong>Add to Dock</strong>.</li></ol><div className="mt-4"><InstallButton /></div></div>
      </section>
    </>
  );
}
