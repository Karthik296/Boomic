import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { logAudit } from '../utils/audit.js';
import { hashPassword, signToken, verifyPassword } from '../utils/crypto.js';

const router = Router();

router.post('/auth/register', async (req, res) => {
  try {
    const { orgName, name, email, password } = req.body || {};
    if (!orgName || !name || !email || !password) {
      res.status(400).json({ error: 'orgName, name, email, and password are required' });
      return;
    }
    const db = getDb();
    const existing = await db.get(`SELECT id FROM users WHERE email = ?`, [email.toLowerCase()]);
    if (existing) {
      res.status(409).json({ error: 'Email already registered' });
      return;
    }

    const orgId = uuid();
    const userId = uuid();
    const now = new Date().toISOString();
    const slug =
      orgName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      orgId.slice(0, 4);

    await db.run(
      `INSERT INTO organizations (id, name, slug, plan, status, created_at) VALUES (?, ?, ?, 'ENTERPRISE', 'ACTIVE', ?)`,
      [orgId, orgName.trim(), slug, now]
    );
    await db.run(
      `INSERT INTO users (id, org_id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, 'admin', ?)`,
      [userId, orgId, email.toLowerCase().trim(), name.trim(), await hashPassword(password), now]
    );

    // Default Boomi workspace folders, environments, and cloud atom
    await db.run(`INSERT INTO folders (id, org_id, parent_id, name, created_at) VALUES (?, ?, NULL, ?, ?)`, [
      uuid(),
      orgId,
      'Integrations',
      now,
    ]);
    await db.run(`INSERT INTO folders (id, org_id, parent_id, name, created_at) VALUES (?, ?, NULL, ?, ?)`, [
      uuid(),
      orgId,
      'Connections',
      now,
    ]);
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
       VALUES (?, ?, ?, 'Cloud Atom - Default', 'CLOUD', 'ONLINE', 'boomic-cloud-us-east-1', '26.12.0', ?, ?)`,
      [uuid(), orgId, devEnvId, now, now]
    );
    await db.run(
      `INSERT INTO runtimes (id, org_id, environment_id, name, type, status, host_info, version, last_heartbeat, created_at)
       VALUES (?, ?, ?, 'Prod Runtime Atom', 'ATOM', 'ONLINE', 'boomic-prod-node-01', '26.12.0', ?, ?)`,
      [uuid(), orgId, prodEnvId, now, now]
    );

    const token = signToken({
      userId,
      orgId,
      email: email.toLowerCase().trim(),
      name: name.trim(),
      role: 'admin',
    });

    res.status(201).json({
      token,
      user: { id: userId, orgId, email: email.toLowerCase().trim(), name: name.trim(), role: 'admin' },
      organization: { id: orgId, name: orgName.trim(), slug, plan: 'ENTERPRISE' },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({ error: 'email and password are required' });
      return;
    }
    const db = getDb();
    const user = await db.get<any>(`SELECT * FROM users WHERE email = ?`, [email.toLowerCase().trim()]);
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }
    const org = await db.get<any>(`SELECT * FROM organizations WHERE id = ?`, [user.org_id]);
    const token = signToken({
      userId: user.id,
      orgId: user.org_id,
      email: user.email,
      name: user.name,
      role: user.role,
    });
    res.json({
      token,
      user: { id: user.id, orgId: user.org_id, email: user.email, name: user.name, role: user.role },
      organization: org,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/auth/me', requireAuth, async (req, res) => {
  const db = getDb();
  const org = await db.get<any>(`SELECT * FROM organizations WHERE id = ?`, [req.user!.orgId]);
  res.json({ user: req.user, organization: org });
});

router.get('/org/users', requireAuth, async (req, res) => {
  const db = getDb();
  const users = await db.query<any>(
    `SELECT id, org_id, email, name, role, created_at FROM users WHERE org_id = ? ORDER BY created_at ASC`,
    [req.user!.orgId]
  );
  res.json(users);
});

router.post('/org/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { name, email, password, role } = req.body || {};
    if (!name || !email || !password) {
      res.status(400).json({ error: 'name, email, password required' });
      return;
    }
    const validRoles = ['admin', 'developer', 'operator', 'viewer'];
    const targetRole = validRoles.includes(role) ? role : 'developer';
    const db = getDb();
    const existing = await db.get(`SELECT id FROM users WHERE email = ?`, [email.toLowerCase().trim()]);
    if (existing) {
      res.status(409).json({ error: 'Email already exists' });
      return;
    }
    const id = uuid();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO users (id, org_id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user!.orgId, email.toLowerCase().trim(), name.trim(), await hashPassword(password), targetRole, now]
    );
    await logAudit({
      orgId: req.user!.orgId,
      userId: req.user!.userId,
      userEmail: req.user!.email,
      action: 'USER_CREATED',
      resourceType: 'user',
      resourceId: id,
      details: { email, role: targetRole },
    });
    res.status(201).json({ id, org_id: req.user!.orgId, email, name, role: targetRole, created_at: now });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/org/audit-logs', requireAuth, async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT * FROM audit_logs WHERE org_id = ? ORDER BY created_at DESC LIMIT 100`,
    [req.user!.orgId]
  );
  res.json(rows.map((r) => ({ ...r, details: JSON.parse(r.details_json || '{}') })));
});

export default router;
