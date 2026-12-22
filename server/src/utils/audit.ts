import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';

export async function logAudit(params: {
  orgId: string;
  userId: string;
  userEmail: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details?: Record<string, any>;
}): Promise<void> {
  const db = getDb();
  await db.run(
    `INSERT INTO audit_logs (id, org_id, user_id, user_email, action, resource_type, resource_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuid(),
      params.orgId,
      params.userId,
      params.userEmail,
      params.action,
      params.resourceType,
      params.resourceId,
      JSON.stringify(params.details ?? {}),
      new Date().toISOString(),
    ]
  );
}
