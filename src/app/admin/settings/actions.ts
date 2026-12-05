"use server";
import { adminAction, str, int, bool, AdminInputError, revalidatePublic } from "../_lib";
import { saveSettings } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { notifyOwner } from "@/lib/notify";

const back = () => "/admin/settings";

export const saveBusiness = adminAction(async (admin, fd) => {
  const lat = str(fd, "latitude"), lng = str(fd, "longitude");
  await saveSettings("business", {
    name: str(fd, "name", 100), legalName: str(fd, "legalName", 150), slogan: str(fd, "slogan", 150), phone: str(fd, "phone", 40), email: str(fd, "email", 200),
    streetAddress: str(fd, "streetAddress", 200), locality: str(fd, "locality", 80), region: str(fd, "region", 40), postalCode: str(fd, "postalCode", 20),
    serviceArea: str(fd, "serviceArea", 1000).split(",").map((s) => s.trim()).filter(Boolean), pickupLocationNote: str(fd, "pickupLocationNote", 300), hours: str(fd, "hours", 200),
    social: { facebook: str(fd, "facebook", 200) || undefined, instagram: str(fd, "instagram", 200) || undefined, youtube: str(fd, "youtube", 200) || undefined, tiktok: str(fd, "tiktok", 200) || undefined },
    latitude: lat ? Number(lat) : null, longitude: lng ? Number(lng) : null,
  });
  await audit(admin.id, "settings.business", "settings", "business");
  revalidatePublic();
  return "Business details saved";
}, { back });

export const saveBooking = adminAction(async (admin, fd) => {
  const tiers = str(fd, "tiers", 500).split("\n").map((l) => l.match(/^\s*(\d+)\s*[:=]\s*([\d.]+)\s*%?\s*$/)).filter(Boolean).map((m) => ({ daysBefore: Number(m![1]), refundBps: Math.round(Number(m![2]) * 100) }));
  if (!tiers.length) throw new AdminInputError("Add at least one cancellation tier, e.g. '30: 100%'");
  await saveSettings("booking", {
    holdHours: int(fd, "holdHours") ?? 48, paymentWindowHours: int(fd, "paymentWindowHours") ?? 48, autoConfirm: bool(fd, "autoConfirm"),
    requireDriversLicense: bool(fd, "requireDriversLicense"), requireInsuranceProof: bool(fd, "requireInsuranceProof"), insuranceRequirementText: str(fd, "insuranceRequirementText", 2000),
    minDriverAge: int(fd, "minDriverAge") ?? null, pickupWindow: str(fd, "pickupWindow", 100), returnWindow: str(fd, "returnWindow", 100),
    cancellationTiers: tiers, cancellationPolicyText: str(fd, "cancellationPolicyText", 3000), policiesApproved: bool(fd, "policiesApproved"),
    directBookingEnabled: bool(fd, "directBookingEnabled"), fuelPolicyText: str(fd, "fuelPolicyText", 1000),
  });
  await saveSettings("payment", { depositMethod: (["authorization", "charge_and_refund", "manual"].includes(str(fd, "depositMethod")) ? str(fd, "depositMethod") : "authorization") as "authorization", depositCollectDaysBefore: int(fd, "depositCollectDaysBefore") ?? 1, depositReleaseDaysAfter: int(fd, "depositReleaseDaysAfter") ?? 3 });
  await saveSettings("site", { announcement: str(fd, "announcement", 200), generatorClaimConfirmed: bool(fd, "generatorClaimConfirmed") });
  await audit(admin.id, "settings.booking", "settings", "booking");
  revalidatePublic();
  return "Booking settings saved";
}, { back });

export const testNotification = adminAction(async (admin) => {
  await notifyOwner({ subject: "Test notification", body: "If you can read this, owner notifications are working.", url: "/admin" });
  return "Test sent — check your phone (push) or email. See the outbox below for status.";
}, { back });
