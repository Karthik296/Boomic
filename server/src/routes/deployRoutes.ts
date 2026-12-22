import os from 'node:os';
import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import cronParser from 'cron-parser';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { resolveTransitiveManifest } from '../services/componentService.js';
import { logAudit } from '../utils/audit.js';
import { decryptJson, encryptJson } from '../utils/crypto.js';

const router = Router();
router.use(requireAuth);

// --- PACKAGED COMPONENTS ---
router.get('/packages', async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT p.*, u.name as author_name
     FROM packaged_components p
     LEFT JOIN users u ON u.id = p.created_by
     WHERE p.org_id = ?
     ORDER BY p.created_at DESC`,
    [req.user!.orgId]
  );
  res.json(rows.map((r) => ({ ...r, manifest: JSON.parse(r.manifest_json || '{}'), manifest_json: undefined })));
});

router.post('/packages', requireRole('admin', 'developer'), async (req, res) => {
  try {
    const { componentId, packageVersion, notes } = req.body || {};
    if (!componentId || !packageVersion?.trim()) {
      res.status(400).json({ error: 'componentId and packageVersion are required' });
      return;
    }
    const db = getDb();
    const comp = await db.get<any>(`SELECT * FROM components WHERE id = ? AND org_id = ?`, [
      componentId,
      req.user!.orgId,
    ]);
    if (!comp) {
      res.status(404).json({ error: 'Component not found' });
      return;
    }
    const manifest = await resolveTransitiveManifest(req.user!.orgId, componentId);
    const id = uuid();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO packaged_components (id, org_id, component_id, component_name, component_type, package_version, notes, manifest_json, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.user!.orgId,
        comp.id,
        comp.name,
        comp.type,
        packageVersion.trim(),
        notes || '',
        JSON.stringify(manifest),
        req.user!.userId,
        now,
      ]
    );
    await logAudit({
      orgId: req.user!.orgId,
      userId: req.user!.userId,
      userEmail: req.user!.email,
      action: 'PACKAGE_CREATED',
      resourceType: 'packaged_component',
      resourceId: id,
      details: { componentName: comp.name, packageVersion },
    });
    res.status(201).json({
      id,
      org_id: req.user!.orgId,
      component_id: comp.id,
      component_name: comp.name,
      component_type: comp.type,
      package_version: packageVersion.trim(),
      notes: notes || '',
      manifest,
      created_at: now,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- ENVIRONMENTS & RUNTIMES (ATOMS / MOLECULES) ---
router.get('/environments', async (req, res) => {
  const db = getDb();
  const envs = await db.query<any>(
    `SELECT * FROM environments WHERE org_id = ? ORDER BY created_at ASC`,
    [req.user!.orgId]
  );
  const runtimes = await db.query<any>(
    `SELECT * FROM runtimes WHERE org_id = ? ORDER BY created_at ASC`,
    [req.user!.orgId]
  );
  res.json(
    envs.map((env) => ({
      ...env,
      runtimes: runtimes.filter((r) => r.environment_id === env.id),
    }))
  );
});

router.post('/environments', requireRole('admin', 'operator'), async (req, res) => {
  const { name, classification } = req.body || {};
  if (!name?.trim()) {
    res.status(400).json({ error: 'Environment name required' });
    return;
  }
  const db = getDb();
  const id = uuid();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO environments (id, org_id, name, classification, created_at) VALUES (?, ?, ?, ?, ?)`,
    [id, req.user!.orgId, name.trim(), classification === 'PROD' ? 'PROD' : 'TEST', now]
  );
  res.status(201).json({ id, org_id: req.user!.orgId, name: name.trim(), classification: classification === 'PROD' ? 'PROD' : 'TEST', created_at: now, runtimes: [] });
});

router.get('/runtimes', async (req, res) => {
  const db = getDb();
  const runtimes = await db.query<any>(
    `SELECT r.*, e.name as environment_name
     FROM runtimes r
     LEFT JOIN environments e ON e.id = r.environment_id
     WHERE r.org_id = ?
     ORDER BY r.created_at ASC`,
    [req.user!.orgId]
  );
  res.json(runtimes);
});

router.post('/runtimes', requireRole('admin', 'operator'), async (req, res) => {
  const { name, type, environmentId, hostInfo } = req.body || {};
  if (!name?.trim()) {
    res.status(400).json({ error: 'Runtime name required' });
    return;
  }
  const db = getDb();
  const id = uuid();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO runtimes (id, org_id, environment_id, name, type, status, host_info, version, last_heartbeat, created_at)
     VALUES (?, ?, ?, ?, ?, 'ONLINE', ?, '26.12.0', ?, ?)`,
    [
      id,
      req.user!.orgId,
      environmentId || null,
      name.trim(),
      ['ATOM', 'MOLECULE', 'CLOUD'].includes(type) ? type : 'ATOM',
      hostInfo || 'worker-node-01',
      now,
      now,
    ]
  );
  const row = await db.get(`SELECT * FROM runtimes WHERE id = ?`, [id]);
  res.status(201).json(row);
});

router.post('/runtimes/:id/action', requireRole('admin', 'operator'), async (req, res) => {
  const { action } = req.body || {};
  const db = getDb();
  const status = action === 'stop' ? 'OFFLINE' : 'ONLINE';
  await db.run(
    `UPDATE runtimes SET status = ?, last_heartbeat = ? WHERE id = ? AND org_id = ?`,
    [status, new Date().toISOString(), req.params.id, req.user!.orgId]
  );
  const row = await db.get(`SELECT * FROM runtimes WHERE id = ?`, [req.params.id]);
  res.json(row);
});

router.patch('/runtimes/:id', requireRole('admin', 'operator'), async (req, res) => {
  const { environmentId, name } = req.body || {};
  const db = getDb();
  const rt = await db.get<any>(`SELECT * FROM runtimes WHERE id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  if (!rt) {
    res.status(404).json({ error: 'Runtime not found' });
    return;
  }
  await db.run(
    `UPDATE runtimes SET environment_id = ?, name = ? WHERE id = ? AND org_id = ?`,
    [
      environmentId !== undefined ? environmentId || null : rt.environment_id,
      name?.trim() || rt.name,
      rt.id,
      req.user!.orgId,
    ]
  );
  const updated = await db.get(`SELECT * FROM runtimes WHERE id = ?`, [rt.id]);
  res.json(updated);
});

router.get('/runtimes/:id/details', async (req, res) => {
  const db = getDb();
  const rt = await db.get<any>(
    `SELECT r.*, e.name as environment_name, e.classification
     FROM runtimes r
     LEFT JOIN environments e ON e.id = r.environment_id
     WHERE r.id = ? AND r.org_id = ?`,
    [req.params.id, req.user!.orgId]
  );
  if (!rt) {
    res.status(404).json({ error: 'Runtime not found' });
    return;
  }

  const org = await db.get<any>(`SELECT slug FROM organizations WHERE id = ?`, [req.user!.orgId]);
  const settings = await db.get<any>(`SELECT * FROM runtime_settings WHERE runtime_id = ?`, [rt.id]);

  const defaultAtomProps = {
    maxConcurrentExecutions: rt.type === 'MOLECULE' ? 20 : 10,
    purgeHistoryDays: 30,
    heapSizeMb: rt.type === 'MOLECULE' ? 4096 : 1024,
    logLevel: 'INFO',
    enableLowLatency: true,
    customProperties: [
      { key: 'com.boomic.runtime.cluster.nodes', value: rt.type === 'MOLECULE' ? '3' : '1' },
      { key: 'com.boomic.container.boundedTimeoutMs', value: '30000' },
    ],
  };

  const defaultSharedWebServer = {
    apiType: 'INTERMEDIATE',
    baseUrl: `http://localhost:${process.env.PORT || 4000}/gateway/${org?.slug || 'org'}`,
    port: Number(process.env.PORT || 4000),
    sslEnabled: false,
    authType: 'API_KEY_OR_OPEN',
    corsEnabled: true,
    maxThreads: 50,
  };

  const deployedProcesses = rt.environment_id
    ? await db.query<any>(
        `SELECT d.id as deployment_id, d.deployed_at, d.notes, p.component_id, p.component_name, p.component_type, p.package_version, p.manifest_json
         FROM deployments d
         JOIN packaged_components p ON p.id = d.packaged_component_id
         WHERE d.org_id = ? AND d.environment_id = ? AND d.active = 1`,
        [req.user!.orgId, rt.environment_id]
      )
    : [];

  const listeners: any[] = [];
  for (const dep of deployedProcesses) {
    if (dep.component_type === 'api_service') {
      const manifest = JSON.parse(dep.manifest_json || '{}');
      const svc = manifest.components?.[dep.component_id]?.config;
      for (const ep of svc?.endpoints || []) {
        listeners.push({
          id: ep.id,
          name: `${dep.component_name}: ${ep.method} ${svc.basePath}${ep.path}`,
          type: 'API Service HTTP Listener',
          status: rt.status === 'ONLINE' ? 'LISTENING' : 'PAUSED',
          url: `/gateway/${org?.slug}${svc.basePath}${ep.path}`,
          processId: ep.processId,
        });
      }
    } else if (dep.component_type === 'process') {
      listeners.push({
        id: dep.component_id,
        name: `${dep.component_name} (Webhook)`,
        type: 'Webhook Listener',
        status: rt.status === 'ONLINE' ? 'LISTENING' : 'PAUSED',
        url: `/api/webhooks/${org?.slug}/${rt.environment_id}/${dep.component_id}`,
        processId: dep.component_id,
      });
    }
  }

  let queues = await db.query<any>(
    `SELECT * FROM atom_queues WHERE runtime_id = ? AND org_id = ? ORDER BY created_at ASC`,
    [rt.id, req.user!.orgId]
  );
  if (queues.length === 0) {
    const qId = uuid();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO atom_queues (id, org_id, runtime_id, name, queue_type, message_count, sample_messages_json, created_at)
       VALUES (?, ?, ?, 'orders.deadletter.q', 'POINT_TO_POINT', 0, '[]', ?)`,
      [qId, req.user!.orgId, rt.id, now]
    );
    queues = await db.query(`SELECT * FROM atom_queues WHERE runtime_id = ? AND org_id = ?`, [
      rt.id,
      req.user!.orgId,
    ]);
  }

  const recentExecutions = await db.query<any>(
    `SELECT id, process_name, execution_mode, status, inbound_docs, outbound_docs, duration_ms, started_at
     FROM executions
     WHERE org_id = ? AND (runtime_id = ? OR environment_id = ?)
     ORDER BY started_at DESC LIMIT 20`,
    [req.user!.orgId, rt.id, rt.environment_id || '']
  );

  const mem = process.memoryUsage();
  res.json({
    runtime: rt,
    startupProperties: {
      runtimeVersion: rt.version,
      nodeVersion: process.version,
      osPlatform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpuCount: os.cpus().length,
      totalMemoryMb: Math.round(os.totalmem() / 1024 / 1024),
      freeMemoryMb: Math.round(os.freemem() / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      uptimeSeconds: Math.round(process.uptime()),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      defaultEncoding: 'UTF-8',
      unlimitedCrypto: true,
    },
    atomProperties: settings ? JSON.parse(settings.atom_properties_json) : defaultAtomProps,
    sharedWebServer: settings ? JSON.parse(settings.shared_web_server_json) : defaultSharedWebServer,
    deployedProcesses: deployedProcesses.map((d) => ({
      ...d,
      manifest_json: undefined,
    })),
    listeners,
    queues: queues.map((q) => ({ ...q, sampleMessages: JSON.parse(q.sample_messages_json || '[]') })),
    recentExecutions,
  });
});

router.put('/runtimes/:id/settings', requireRole('admin', 'operator'), async (req, res) => {
  const db = getDb();
  const { atomProperties, sharedWebServer } = req.body || {};
  const existing = await db.get<any>(`SELECT * FROM runtime_settings WHERE runtime_id = ?`, [
    req.params.id,
  ]);
  const now = new Date().toISOString();
  if (existing) {
    await db.run(
      `UPDATE runtime_settings SET atom_properties_json = ?, shared_web_server_json = ?, updated_at = ? WHERE runtime_id = ?`,
      [
        JSON.stringify(atomProperties ?? JSON.parse(existing.atom_properties_json)),
        JSON.stringify(sharedWebServer ?? JSON.parse(existing.shared_web_server_json)),
        now,
        req.params.id,
      ]
    );
  } else {
    await db.run(
      `INSERT INTO runtime_settings (runtime_id, org_id, atom_properties_json, shared_web_server_json, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [
        req.params.id,
        req.user!.orgId,
        JSON.stringify(atomProperties || {}),
        JSON.stringify(sharedWebServer || {}),
        now,
      ]
    );
  }
  res.json({ saved: true, updated_at: now });
});

router.post('/runtimes/:id/queues', requireRole('admin', 'operator'), async (req, res) => {
  const { name, queueType } = req.body || {};
  if (!name?.trim()) {
    res.status(400).json({ error: 'Queue name required' });
    return;
  }
  const db = getDb();
  const id = uuid();
  await db.run(
    `INSERT INTO atom_queues (id, org_id, runtime_id, name, queue_type, message_count, sample_messages_json, created_at)
     VALUES (?, ?, ?, ?, ?, 0, '[]', ?)`,
    [id, req.user!.orgId, req.params.id, name.trim(), queueType === 'PUB_SUB' ? 'PUB_SUB' : 'POINT_TO_POINT', new Date().toISOString()]
  );
  res.status(201).json({ id, name: name.trim() });
});

router.post('/runtimes/:id/queues/:queueId/purge', requireRole('admin', 'operator'), async (req, res) => {
  const db = getDb();
  await db.run(
    `UPDATE atom_queues SET message_count = 0, sample_messages_json = '[]' WHERE id = ? AND org_id = ?`,
    [req.params.queueId, req.user!.orgId]
  );
  res.json({ purged: true });
});

// --- DEPLOYMENTS ---
router.get('/deployments', async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT d.*, p.component_id, p.component_name, p.component_type, p.package_version, e.name as environment_name, e.classification, u.name as deployed_by_name
     FROM deployments d
     JOIN packaged_components p ON p.id = d.packaged_component_id
     JOIN environments e ON e.id = d.environment_id
     LEFT JOIN users u ON u.id = d.deployed_by
     WHERE d.org_id = ?
     ORDER BY d.deployed_at DESC`,
    [req.user!.orgId]
  );
  res.json(rows);
});

router.post('/deployments', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  try {
    const { packagedComponentId, environmentId, notes } = req.body || {};
    if (!packagedComponentId || !environmentId) {
      res.status(400).json({ error: 'packagedComponentId and environmentId are required' });
      return;
    }
    const db = getDb();
    const pkg = await db.get<any>(
      `SELECT * FROM packaged_components WHERE id = ? AND org_id = ?`,
      [packagedComponentId, req.user!.orgId]
    );
    const env = await db.get<any>(`SELECT * FROM environments WHERE id = ? AND org_id = ?`, [
      environmentId,
      req.user!.orgId,
    ]);
    if (!pkg || !env) {
      res.status(404).json({ error: 'Package or Environment not found' });
      return;
    }

    // Deactivate prior active deployments of the same component in this environment
    await db.run(
      `UPDATE deployments SET active = 0
       WHERE org_id = ? AND environment_id = ? AND packaged_component_id IN (
         SELECT id FROM packaged_components WHERE component_id = ? AND org_id = ?
       )`,
      [req.user!.orgId, environmentId, pkg.component_id, req.user!.orgId]
    );

    const id = uuid();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO deployments (id, org_id, packaged_component_id, environment_id, active, deployed_by, deployed_at, notes)
       VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
      [id, req.user!.orgId, packagedComponentId, environmentId, req.user!.userId, now, notes || '']
    );

    await logAudit({
      orgId: req.user!.orgId,
      userId: req.user!.userId,
      userEmail: req.user!.email,
      action: 'COMPONENT_DEPLOYED',
      resourceType: 'deployment',
      resourceId: id,
      details: { componentName: pkg.component_name, packageVersion: pkg.package_version, environment: env.name },
    });

    res.status(201).json({
      id,
      packaged_component_id: packagedComponentId,
      environment_id: environmentId,
      active: 1,
      deployed_at: now,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- ENVIRONMENT EXTENSIONS (Encrypted overrides per env) ---
router.get('/environments/:envId/extensions', async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT ex.*, c.name as component_name, c.type as component_type
     FROM environment_extensions ex
     JOIN components c ON c.id = ex.component_id
     WHERE ex.org_id = ? AND ex.environment_id = ?`,
    [req.user!.orgId, req.params.envId]
  );
  res.json(
    rows.map((r) => {
      const dec = decryptJson<Record<string, any>>(r.extensions_encrypted);
      if (dec.token) dec.token = '********';
      if (dec.password) dec.password = '********';
      return {
        id: r.id,
        environment_id: r.environment_id,
        component_id: r.component_id,
        component_name: r.component_name,
        component_type: r.component_type,
        values: dec,
        updated_at: r.updated_at,
      };
    })
  );
});

router.put('/environments/:envId/extensions/:componentId', requireRole('admin', 'operator', 'developer'), async (req, res) => {
  const db = getDb();
  const { values } = req.body || {};
  const existing = await db.get<any>(
    `SELECT * FROM environment_extensions WHERE org_id = ? AND environment_id = ? AND component_id = ?`,
    [req.user!.orgId, req.params.envId, req.params.componentId]
  );
  let nextVals = { ...(values || {}) };
  if (existing) {
    const prev = decryptJson<Record<string, any>>(existing.extensions_encrypted);
    if (nextVals.token === '********') nextVals.token = prev.token;
    if (nextVals.password === '********') nextVals.password = prev.password;
  }
  const encrypted = encryptJson(nextVals);
  const now = new Date().toISOString();
  if (existing) {
    await db.run(
      `UPDATE environment_extensions SET extensions_encrypted = ?, updated_by = ?, updated_at = ? WHERE id = ?`,
      [encrypted, req.user!.userId, now, existing.id]
    );
  } else {
    await db.run(
      `INSERT INTO environment_extensions (id, org_id, environment_id, component_id, extensions_encrypted, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [uuid(), req.user!.orgId, req.params.envId, req.params.componentId, encrypted, req.user!.userId, now]
    );
  }
  res.json({ saved: true, updated_at: now });
});

// --- SCHEDULES ---
router.get('/schedules', async (req, res) => {
  const db = getDb();
  const rows = await db.query<any>(
    `SELECT s.*, c.name as process_name, e.name as environment_name
     FROM schedules s
     JOIN components c ON c.id = s.process_id
     JOIN environments e ON e.id = s.environment_id
     WHERE s.org_id = ?
     ORDER BY s.created_at DESC`,
    [req.user!.orgId]
  );
  res.json(rows);
});

router.post('/schedules', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  try {
    const { environmentId, processId, cronExpression, enabled } = req.body || {};
    if (!environmentId || !processId || !cronExpression) {
      res.status(400).json({ error: 'environmentId, processId, cronExpression required' });
      return;
    }
    const interval = cronParser.parseExpression(cronExpression);
    const nextRunAt = interval.next().toISOString();
    const db = getDb();
    const id = uuid();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO schedules (id, org_id, environment_id, process_id, cron_expression, enabled, next_run_at, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, req.user!.orgId, environmentId, processId, cronExpression, enabled === false ? 0 : 1, nextRunAt, req.user!.userId, now]
    );
    const created = await db.get(`SELECT * FROM schedules WHERE id = ?`, [id]);
    res.status(201).json(created);
  } catch (err: any) {
    res.status(400).json({ error: `Invalid cron expression: ${err.message}` });
  }
});

router.patch('/schedules/:id', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  const db = getDb();
  const existing = await db.get<any>(`SELECT * FROM schedules WHERE id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  if (!existing) {
    res.status(404).json({ error: 'Schedule not found' });
    return;
  }
  const enabled = req.body?.enabled !== undefined ? (req.body.enabled ? 1 : 0) : existing.enabled;
  const cronExpression = req.body?.cronExpression || existing.cron_expression;
  const nextRunAt = cronParser.parseExpression(cronExpression).next().toISOString();
  await db.run(
    `UPDATE schedules SET enabled = ?, cron_expression = ?, next_run_at = ? WHERE id = ?`,
    [enabled, cronExpression, nextRunAt, existing.id]
  );
  const updated = await db.get(`SELECT * FROM schedules WHERE id = ?`, [existing.id]);
  res.json(updated);
});

router.delete('/schedules/:id', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  const db = getDb();
  await db.run(`DELETE FROM schedules WHERE id = ? AND org_id = ?`, [
    req.params.id,
    req.user!.orgId,
  ]);
  res.json({ deleted: true });
});

export default router;
