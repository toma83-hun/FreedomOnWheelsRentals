"use server";
import { adminAction, str } from "./_lib";
import { deliveryNote, resendEmail } from "@/lib/notify";

export const resendEmailAction = adminAction(async (_admin, fd) => {
  const d = await resendEmail(str(fd, "id", 64));
  return deliveryNote(d, "The email");
}, { back: (fd) => (str(fd, "back", 300).startsWith("/admin") ? str(fd, "back", 300) : "/admin") });
