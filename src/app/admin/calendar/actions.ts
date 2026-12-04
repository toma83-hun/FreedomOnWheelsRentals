"use server";
import { adminAction, str, date, AdminInputError, revalidatePublic } from "../_lib";
import { addBlock, removeBlock } from "@/lib/booking";

const back = (fd: FormData) => `/admin/calendar?vehicle=${encodeURIComponent(str(fd, "vehicleId") || str(fd, "vehicleSel"))}&month=${encodeURIComponent(str(fd, "month"))}`;

export const block = adminAction(async (admin, fd) => {
  const kind = str(fd, "kind");
  if (!["blocked", "maintenance", "external"].includes(kind)) throw new AdminInputError("Choose a block type");
  // Checkout date is exclusive: blocking Jun 3 → Jun 5 blocks the nights of the 3rd and 4th.
  await addBlock(str(fd, "vehicleId"), date(fd, "start"), date(fd, "end"), kind as "blocked" | "maintenance" | "external", str(fd, "label", 200), admin.id);
  revalidatePublic();
  return "Dates blocked";
}, { back });

export const unblock = adminAction(async (admin, fd) => {
  await removeBlock(str(fd, "blockId"), admin.id);
  revalidatePublic();
  return "Dates unblocked";
}, { back });
