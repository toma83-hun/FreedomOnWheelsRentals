import "server-only";
import { q, tx } from "./db";
import { deleteFile } from "./storage";
import { audit } from "./audit";

/** Remove personal data while keeping de-identified booking & payment records for accounting. */
export async function anonymiseUser(userId: string, actorId: string) {
  const docs = await q<{ storage_key: string }>("SELECT storage_key FROM documents WHERE user_id=$1", [userId]);
  await tx(async (c) => {
    await q("DELETE FROM documents WHERE user_id=$1", [userId], c);
    await q("DELETE FROM sessions WHERE user_id=$1", [userId], c);
    await q("DELETE FROM push_subscriptions WHERE user_id=$1", [userId], c);
    await q("UPDATE agreements SET signature_image=NULL, signer_ip=NULL, signer_user_agent=NULL WHERE booking_id IN (SELECT id FROM bookings WHERE customer_id=$1)", [userId], c);
    await q("UPDATE bookings SET customer_message=NULL, delivery_address=NULL WHERE customer_id=$1", [userId], c);
    await q("UPDATE inquiries SET name='Deleted user', email='deleted@invalid', phone=NULL, message='[deleted]' WHERE user_id=$1", [userId], c);
    await q(`UPDATE users SET email = 'deleted+' || id || '@invalid', name='Deleted user', phone=NULL, password_hash=NULL, totp_secret=NULL, totp_enabled=false,
               marketing_consent=false, notes=NULL, deleted_at=now() WHERE id=$1`, [userId], c);
    await audit(actorId, "user.anonymise", "user", userId, null, null, c);
  });
  for (const d of docs) await deleteFile(d.storage_key);
}

/** Data export (CCPA "right to know"). */
export async function exportUserData(userId: string) {
  const [user, bookings, payments, agreements, documents, notifications] = await Promise.all([
    q("SELECT email, name, phone, marketing_consent, created_at FROM users WHERE id=$1", [userId]),
    q("SELECT ref, status, start_date, end_date, total_cents, created_at FROM bookings WHERE customer_id=$1", [userId]),
    q("SELECT p.purpose, p.status, p.amount_cents, p.refunded_cents, p.paid_at FROM payments p JOIN bookings b ON b.id=p.booking_id WHERE b.customer_id=$1", [userId]),
    q("SELECT a.status, a.signed_at, a.signer_name FROM agreements a JOIN bookings b ON b.id=a.booking_id WHERE b.customer_id=$1", [userId]),
    q("SELECT kind, filename, created_at FROM documents WHERE user_id=$1", [userId]),
    q("SELECT channel, subject, created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 500", [userId]),
  ]);
  return { exported_at: new Date().toISOString(), profile: user[0], bookings, payments, agreements, documents, notifications };
}
