import "server-only";
import { q, type Db, pool } from "./db";

export async function audit(actorId: string | null, action: string, entity?: string, entityId?: string | null, details?: unknown, ip?: string | null, db: Db = pool) {
  await q(
    "INSERT INTO audit_logs(actor_id, action, entity, entity_id, details, ip) VALUES ($1,$2,$3,$4,$5,$6)",
    [actorId, action, entity ?? null, entityId ?? null, details ? JSON.stringify(details) : null, ip ?? null],
    db,
  );
}
