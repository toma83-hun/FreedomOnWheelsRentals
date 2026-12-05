/** Plain-English names for payment purposes, shared by guest pages, owner pages, emails and Stripe line items. */
export const PAYMENT_PURPOSE_LABEL: Record<string, string> = {
  reservation: "Reservation payment",
  balance: "Remaining balance",
  full: "Rental payment in full",
  deposit_hold: "Refundable security deposit (card hold)",
  deposit_charge: "Refundable security deposit",
  damage: "Damage charge",
  extra_charge: "Additional charge",
  manual: "Payment recorded by owner",
};
export const paymentLabel = (purpose: string) => PAYMENT_PURPOSE_LABEL[purpose] ?? purpose.replace(/_/g, " ");
