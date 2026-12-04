"use server";
import { adminAction, str, AdminInputError } from "../_lib";
import { one, q, tx } from "@/lib/db";
import { audit } from "@/lib/audit";

const back = () => "/admin/agreements";

/** Edits never overwrite: every save creates a new draft version, keeping full history. */
export const saveTemplateVersion = adminAction(async (admin, fd) => {
  const body = str(fd, "body", 100000);
  if (body.length < 50) throw new AdminInputError("Agreement text is too short");
  const last = await one<{ v: number }>("SELECT coalesce(max(version),0)::int v FROM agreement_templates WHERE name='RV Rental Agreement'");
  await q("INSERT INTO agreement_templates(name, version, body, status, change_note, created_by) VALUES ('RV Rental Agreement',$1,$2,'draft',$3,$4)", [(last?.v ?? 0) + 1, body, str(fd, "note", 300) || null, admin.id]);
  await audit(admin.id, "agreement.template_version", "agreement_template", null, { version: (last?.v ?? 0) + 1 });
  return `Saved as draft version ${(last?.v ?? 0) + 1}`;
}, { back });

export const approveTemplate = adminAction(async (admin, fd) => {
  if (fd.get("confirm") !== "on") throw new AdminInputError("Please confirm you have reviewed this agreement (ideally with an attorney)");
  const id = str(fd, "tid");
  await tx(async (c) => {
    await q("UPDATE agreement_templates SET status='retired' WHERE status='approved'", [], c);
    await q("UPDATE agreement_templates SET status='approved', approved_at=now() WHERE id=$1", [id], c);
    await audit(admin.id, "agreement.template_approve", "agreement_template", id, null, null, c);
  });
  return "Template approved — new agreements will use this version. Already-signed agreements are unchanged.";
}, { back });
