import { requireAdmin } from "@/lib/auth";
import { q } from "@/lib/db";
import { AdminPage, Field, Panel, Submit } from "../../_ui";
import { createManual } from "../actions";

export const metadata = { title: "Manual booking" };

export default async function NewBooking({ searchParams }: { searchParams: Promise<{ err?: string; vehicle?: string; start?: string; end?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const vehicles = await q<{ id: string; name: string }>("SELECT id, name FROM vehicles ORDER BY sort_order");
  return (
    <AdminPage title="Manual booking" subtitle="Phone bookings, repeat guests, or reservations taken on Outdoorsy/RVshare — blocks the dates immediately." sp={sp}>
      <Panel>
        <form action={createManual} className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="vehicleId">RV</label><select className="input" id="vehicleId" name="vehicleId" defaultValue={sp.vehicle}>{vehicles.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></div>
          <div><label className="label" htmlFor="source">Booked via</label><select className="input" id="source" name="source"><option value="phone">Phone / direct</option><option value="outdoorsy">Outdoorsy</option><option value="rvshare">RVshare</option><option value="repeat">Repeat guest</option><option value="referral">Referral</option><option value="other">Other</option></select></div>
          <Field label="Pickup date" name="start" type="date" required defaultValue={sp.start} />
          <Field label="Return date" name="end" type="date" required defaultValue={sp.end} />
          <Field label="Rental total ($)" name="total" type="number" step="0.01" hint="What you'll earn/charge (for revenue reports)" />
          <Field label="Security deposit ($)" name="deposit" type="number" step="0.01" />
          <Field label="Guest name" name="name" />
          <Field label="Guest email" name="email" type="email" hint="Optional — lets the guest claim an account, sign the agreement and pay online" />
          <Field label="Guest phone" name="phone" type="tel" />
          <Field label="External reference" name="externalRef" hint="e.g. marketplace booking number" />
          <div className="sm:col-span-2"><Field label="Notes" name="notes" textarea /></div>
          <div className="sm:col-span-2"><Submit tone="primary">Create booking</Submit></div>
        </form>
      </Panel>
    </AdminPage>
  );
}
