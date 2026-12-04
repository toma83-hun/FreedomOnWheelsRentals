"use server";
import { adminAction, str, AdminInputError } from "../_lib";
import { one, q } from "@/lib/db";
import { anonymiseUser } from "@/lib/privacy";
import { audit } from "@/lib/audit";

const back = (fd: FormData) => `/admin/customers/${str(fd, "id")}`;

export const saveCustomerNotes = adminAction(async (admin, fd) => {
  await q("UPDATE users SET notes=$2 WHERE id=$1 AND role='customer'", [str(fd, "id"), str(fd, "notes", 5000) || null]);
  return "Notes saved";
}, { back });

export const anonymiseCustomer = adminAction(async (admin, fd) => {
  if (str(fd, "confirm") !== "DELETE") throw new AdminInputError("Type DELETE to confirm");
  const id = str(fd, "id");
  const u = await one<{ role: string }>("SELECT role FROM users WHERE id=$1", [id]);
  if (u?.role !== "customer") throw new AdminInputError("Only customer accounts can be deleted here");
  const open = await one<{ n: number }>("SELECT count(*)::int n FROM bookings WHERE customer_id=$1 AND status IN ('requested','approved','confirmed','in_progress')", [id]);
  if (open?.n) throw new AdminInputError("Customer has active bookings — cancel or complete them first");
  await anonymiseUser(id, admin.id);
  await audit(admin.id, "customer.anonymise", "user", id);
  return "Customer personal data deleted";
}, { back: () => "/admin/customers" });

export const inquiryStatus = adminAction(async (admin, fd) => {
  const s = str(fd, "status");
  if (!["new", "replied", "closed"].includes(s)) throw new AdminInputError("Invalid");
  await q("UPDATE inquiries SET status=$2 WHERE id=$1", [str(fd, "inquiryId"), s]);
  return "Inquiry updated";
}, { back: () => "/admin/inquiries" });
