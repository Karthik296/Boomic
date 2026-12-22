import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { parseCsvToObjects } from '../engine/pathUtils.js';
import {
  createRevision,
  sanitizeComponentForResponse,
  syncDependencies,
} from '../services/componentService.js';
import { logAudit } from '../utils/audit.js';
import type { ComponentType, ProfileField } from '../types.js';

const router = Router();
router.use(requireAuth);

// --- FOLDERS ---
router.get('/folders', async (req, res) => {
  const db = getDb();
  const folders = await db.query(
    `SELECT * FROM folders WHERE org_id = ? ORDER BY name ASC`,
    [req.user!.orgId]
  );
  res.json(folders);
});

router.post('/folders', requireRole('admin', 'developer'), async (req, res) => {
  const { name, parentId } = req.body || {};
  if (!name?.trim()) {
    res.status(400).json({ error: 'Folder name required' });
    return;
  }
  const db = getDb();
  const id = uuid();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO folders (id, org_id, parent_id, name, created_at) VALUES (?, ?, ?, ?, ?)`,
    [id, req.user!.orgId, parentId || null, name.trim(), now]
  );
  res.status(201).json({ id, org_id: req.user!.orgId, parent_id: parentId || null, name: name.trim(), created_at: now });
});

router.delete('/folders/:id', requireRole('admin', 'developer'), async (req, res) => {
  const db = getDb();
  const used = await db.get(`SELECT id FROM components WHERE folder_id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  if (used) {
    res.status(400).json({ error: 'Cannot delete non-empty folder' });
    return;
  }
  await db.run(`DELETE FROM folders WHERE id = ? AND org_id = ?`, [req.params.id, req.user!.orgId]);
  res.json({ deleted: true });
});

// --- COMPONENTS ---
router.get('/components', async (req, res) => {
  const db = getDb();
  const { type, folderId, q } = req.query as Record<string, string>;
  let sql = `SELECT * FROM components WHERE org_id = ?`;
  const params: any[] = [req.user!.orgId];
  if (type) {
    sql += ` AND type = ?`;
    params.push(type);
  }
  if (folderId) {
    sql += ` AND folder_id = ?`;
    params.push(folderId);
  }
  if (q) {
    sql += ` AND LOWER(name) LIKE ?`;
    params.push(`%${q.toLowerCase()}%`);
  }
  sql += ` ORDER BY updated_at DESC`;
  const rows = await db.query(sql, params);
  res.json(rows.map(sanitizeComponentForResponse));
});

router.get('/components/:id', async (req, res) => {
  const db = getDb();
  const row = await db.get<any>(`SELECT * FROM components WHERE id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  if (!row) {
    res.status(404).json({ error: 'Component not found' });
    return;
  }
  res.json(sanitizeComponentForResponse(row));
});

router.post('/components', requireRole('admin', 'developer'), async (req, res) => {
  try {
    const { folderId, type, name, description, config } = req.body || {};
    if (!type || !name?.trim()) {
      res.status(400).json({ error: 'type and name are required' });
      return;
    }
    const db = getDb();
    let targetFolderId = folderId;
    if (!targetFolderId) {
      const firstFolder = await db.get<any>(`SELECT id FROM folders WHERE org_id = ? LIMIT 1`, [
        req.user!.orgId,
      ]);
      targetFolderId = firstFolder?.id;
    }
    if (!targetFolderId) {
      targetFolderId = uuid();
      await db.run(`INSERT INTO folders (id, org_id, parent_id, name, created_at) VALUES (?, ?, NULL, 'Default', ?)`, [
        targetFolderId,
        req.user!.orgId,
        new Date().toISOString(),
      ]);
    }

    const id = uuid();
    const now = new Date().toISOString();
    const cfgJson = JSON.stringify(config ?? {});

    await db.run(
      `INSERT INTO components (id, org_id, folder_id, type, name, description, current_version, config_json, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [id, req.user!.orgId, targetFolderId, type, name.trim(), description || '', cfgJson, req.user!.userId, now, now]
    );
    await createRevision({
      orgId: req.user!.orgId,
      componentId: id,
      version: 1,
      configJson: cfgJson,
      comment: 'Initial revision',
      userId: req.user!.userId,
    });
    await syncDependencies(req.user!.orgId, id, type as ComponentType, config ?? {});
    await logAudit({
      orgId: req.user!.orgId,
      userId: req.user!.userId,
      userEmail: req.user!.email,
      action: 'COMPONENT_CREATED',
      resourceType: type,
      resourceId: id,
      details: { name: name.trim() },
    });

    const created = await db.get(`SELECT * FROM components WHERE id = ?`, [id]);
    res.status(201).json(sanitizeComponentForResponse(created));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/components/:id', requireRole('admin', 'developer'), async (req, res) => {
  try {
    const db = getDb();
    const existing = await db.get<any>(`SELECT * FROM components WHERE id = ? AND org_id = ?`, [
      req.params.id,
      req.user!.orgId,
    ]);
    if (!existing) {
      res.status(404).json({ error: 'Component not found' });
      return;
    }
    if (existing.locked_by && existing.locked_by !== req.user!.userId) {
      res.status(423).json({ error: 'Component is locked by another user' });
      return;
    }

    const { name, description, folderId, config, comment } = req.body || {};
    const prevConfig = JSON.parse(existing.config_json);
    const nextConfig = { ...(config ?? prevConfig) };

    // Preserve existing masked secrets if user didn't change them
    if (existing.type === 'connection') {
      if (nextConfig.token === '********') nextConfig.token = prevConfig.token;
      if (nextConfig.password === '********') nextConfig.password = prevConfig.password;
      if (
        typeof nextConfig.connectionString === 'string' &&
        nextConfig.connectionString.includes(':****@')
      ) {
        nextConfig.connectionString = prevConfig.connectionString;
      }
    }

    const nextVersion = Number(existing.current_version) + 1;
    const now = new Date().toISOString();
    const cfgJson = JSON.stringify(nextConfig);

    await db.run(
      `UPDATE components
       SET name = ?, description = ?, folder_id = ?, current_version = ?, config_json = ?, updated_at = ?
       WHERE id = ? AND org_id = ?`,
      [
        name?.trim() || existing.name,
        description !== undefined ? description : existing.description,
        folderId || existing.folder_id,
        nextVersion,
        cfgJson,
        now,
        existing.id,
        req.user!.orgId,
      ]
    );
    await createRevision({
      orgId: req.user!.orgId,
      componentId: existing.id,
      version: nextVersion,
      configJson: cfgJson,
      comment: comment || `Saved revision ${nextVersion}`,
      userId: req.user!.userId,
    });
    await syncDependencies(req.user!.orgId, existing.id, existing.type as ComponentType, nextConfig);

    const updated = await db.get(`SELECT * FROM components WHERE id = ?`, [existing.id]);
    res.json(sanitizeComponentForResponse(updated));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/components/:id', requireRole('admin', 'developer'), async (req, res) => {
  const db = getDb();
  const usedBy = await db.query<any>(
    `SELECT c.id, c.name, c.type FROM component_dependencies d
     JOIN components c ON c.id = d.source_component_id
     WHERE d.org_id = ? AND d.target_component_id = ?`,
    [req.user!.orgId, req.params.id]
  );
  if (usedBy.length > 0) {
    res.status(409).json({
      error: `Component is referenced by ${usedBy.map((u) => u.name).join(', ')}`,
      usedBy,
    });
    return;
  }
  await db.run(`DELETE FROM component_dependencies WHERE org_id = ? AND source_component_id = ?`, [
    req.user!.orgId,
    req.params.id,
  ]);
  await db.run(`DELETE FROM component_revisions WHERE org_id = ? AND component_id = ?`, [
    req.user!.orgId,
    req.params.id,
  ]);
  await db.run(`DELETE FROM components WHERE id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  res.json({ deleted: true });
});

router.post('/components/:id/lock', requireRole('admin', 'developer'), async (req, res) => {
  const db = getDb();
  await db.run(
    `UPDATE components SET locked_by = ?, locked_at = ? WHERE id = ? AND org_id = ?`,
    [req.user!.userId, new Date().toISOString(), req.params.id, req.user!.orgId]
  );
  res.json({ locked: true, lockedBy: req.user!.userId });
});

router.post('/components/:id/unlock', requireRole('admin', 'developer'), async (req, res) => {
  const db = getDb();
  await db.run(
    `UPDATE components SET locked_by = NULL, locked_at = NULL WHERE id = ? AND org_id = ?`,
    [req.params.id, req.user!.orgId]
  );
  res.json({ locked: false });
});

router.get('/components/:id/revisions', async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT r.id, r.version, r.comment, r.created_by, r.created_at, u.name as author_name
     FROM component_revisions r
     LEFT JOIN users u ON u.id = r.created_by
     WHERE r.component_id = ? AND r.org_id = ?
     ORDER BY r.version DESC`,
    [req.params.id, req.user!.orgId]
  );
  res.json(rows);
});

router.post('/components/:id/rollback', requireRole('admin', 'developer'), async (req, res) => {
  const { version } = req.body || {};
  const db = getDb();
  const rev = await db.get<any>(
    `SELECT * FROM component_revisions WHERE component_id = ? AND org_id = ? AND version = ?`,
    [req.params.id, req.user!.orgId, Number(version)]
  );
  if (!rev) {
    res.status(404).json({ error: 'Revision not found' });
    return;
  }
  const comp = await db.get<any>(`SELECT * FROM components WHERE id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  const nextVersion = Number(comp.current_version) + 1;
  await db.run(
    `UPDATE components SET current_version = ?, config_json = ?, updated_at = ? WHERE id = ?`,
    [nextVersion, rev.config_json, new Date().toISOString(), comp.id]
  );
  await createRevision({
    orgId: req.user!.orgId,
    componentId: comp.id,
    version: nextVersion,
    configJson: rev.config_json,
    comment: `Rolled back to revision ${version}`,
    userId: req.user!.userId,
  });
  await syncDependencies(req.user!.orgId, comp.id, comp.type as ComponentType, JSON.parse(rev.config_json));
  const updated = await db.get(`SELECT * FROM components WHERE id = ?`, [comp.id]);
  res.json(sanitizeComponentForResponse(updated));
});

router.get('/components/:id/where-used', async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT c.id, c.name, c.type, c.current_version, c.updated_at
     FROM component_dependencies d
     JOIN components c ON c.id = d.source_component_id
     WHERE d.org_id = ? AND d.target_component_id = ?`,
    [req.user!.orgId, req.params.id]
  );
  res.json(rows);
});

// --- PROFILE AUTO-INFER FROM JSON / CSV ---
function inferJsonFields(obj: any, prefix = ''): ProfileField[] {
  if (!obj || typeof obj !== 'object') return [];
  const target = Array.isArray(obj) ? obj[0] : obj;
  if (!target || typeof target !== 'object') return [];

  return Object.entries(target).map(([key, val]) => {
    const id = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(val)) {
      return {
        id,
        name: key,
        dataType: 'array',
        children: val.length > 0 && typeof val[0] === 'object' ? inferJsonFields(val[0], id) : [],
      };
    }
    if (val !== null && typeof val === 'object') {
      return {
        id,
        name: key,
        dataType: 'object',
        children: inferJsonFields(val, id),
      };
    }
    const dataType: ProfileField['dataType'] =
      typeof val === 'number'
        ? 'number'
        : typeof val === 'boolean'
        ? 'boolean'
        : 'string';
    return { id, name: key, dataType };
  });
}

router.post('/profiles/infer', (req, res) => {
  try {
    const { format, sample, delimiter } = req.body || {};
    if (!sample || typeof sample !== 'string') {
      res.status(400).json({ error: 'sample text is required' });
      return;
    }
    if (format === 'FLAT_FILE') {
      const rows = parseCsvToObjects(sample, delimiter || ',', true);
      const first = rows[0] || {};
      const fields: ProfileField[] = Object.keys(first).map((k) => ({
        id: k,
        name: k,
        dataType: 'string',
      }));
      res.json({ fields });
      return;
    }
    const parsed = JSON.parse(sample);
    res.json({ fields: inferJsonFields(parsed) });
  } catch (err: any) {
    res.status(400).json({ error: `Failed to parse sample: ${err.message}` });
  }
});

export default router;
