import { v4 as uuid } from 'uuid';
import { getDb } from './database.js';
import { hashPassword } from '../utils/crypto.js';

export async function seedIfEmpty(): Promise<void> {
  const db = getDb();
  const count = await db.get<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM organizations`);
  if ((count?.cnt ?? 0) > 0) return;

  const now = new Date().toISOString();
  const orgId = uuid();
  const userId = uuid();

  await db.run(
    `INSERT INTO organizations (id, name, slug, plan, status, created_at) VALUES (?, 'Acme Enterprise iPaaS', 'acme-enterprise', 'ENTERPRISE', 'ACTIVE', ?)`,
    [orgId, now]
  );
  await db.run(
    `INSERT INTO users (id, org_id, email, name, password_hash, role, created_at) VALUES (?, ?, 'admin@boomic.io', 'Karthikeya Admin', ?, 'admin', ?)`,
    [userId, orgId, await hashPassword('Admin@123'), now]
  );

  // Clean empty root folders
  for (const name of ['Integrations', 'Connections', 'Profiles & Maps']) {
    await db.run(
      `INSERT INTO folders (id, org_id, parent_id, name, created_at) VALUES (?, ?, NULL, ?, ?)`,
      [uuid(), orgId, name, now]
    );
  }

  // Default Environments & Runtimes
  const devEnvId = uuid();
  const prodEnvId = uuid();
  await db.run(
    `INSERT INTO environments (id, org_id, name, classification, created_at) VALUES (?, ?, 'Development', 'TEST', ?)`,
    [devEnvId, orgId, now]
  );
  await db.run(
    `INSERT INTO environments (id, org_id, name, classification, created_at) VALUES (?, ?, 'Production', 'PROD', ?)`,
    [prodEnvId, orgId, now]
  );

  await db.run(
    `INSERT INTO runtimes (id, org_id, environment_id, name, type, status, host_info, version, last_heartbeat, created_at)
     VALUES (?, ?, ?, 'Cloud Atom - US-East-1', 'CLOUD', 'ONLINE', 'boomic-cloud-east-01', '26.12.0', ?, ?)`,
    [uuid(), orgId, devEnvId, now, now]
  );
  await db.run(
    `INSERT INTO runtimes (id, org_id, environment_id, name, type, status, host_info, version, last_heartbeat, created_at)
     VALUES (?, ?, ?, 'Prod Molecule - Cluster-A', 'MOLECULE', 'ONLINE', 'prod-k8s-cluster-a', '26.12.0', ?, ?)`,
    [uuid(), orgId, prodEnvId, now, now]
  );
}
