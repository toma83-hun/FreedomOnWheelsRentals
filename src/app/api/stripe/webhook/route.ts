import type Stripe from "stripe";
import { stripe, handleStripeEvent } from "@/lib/payments";

export const dynamic = "force-dynamic";

/** Stripe webhook: signature-verified, idempotent (event ids recorded), amount-checked. */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const sig = req.headers.get("stripe-signature");
  if (!secret || !sig) return new Response("Webhook not configured", { status: 400 });
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(raw, sig, secret);
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }
  try {
    await handleStripeEvent(event);
  } catch (e) {
    console.error("stripe webhook error", event.type, e);
    return new Response("Processing error", { status: 500 }); // Stripe retries
  }
  return new Response("ok");
}
