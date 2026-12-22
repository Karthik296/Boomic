import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';
import { executeProcess } from '../engine/processEngine.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { generateApiKey, hashApiKey } from '../utils/crypto.js';
import type { ApiServiceConfig, BoomiDocument } from '../types.js';

const router = Router();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(keyId: string, limitPerMin: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(keyId);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(keyId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (bucket.count >= limitPerMin) return false;
  bucket.count += 1;
  return true;
}

// --- API KEYS MANAGEMENT (Authenticated) ---
router.get('/api/api-keys', requireAuth, async (req, res) => {
  const db = getDb();
  const keys = await db.query<any>(
    `SELECT k.id, k.org_id, k.environment_id, k.name, k.key_prefix, k.rate_limit_per_min, k.enabled, k.created_at, e.name as environment_name
     FROM api_keys k
     JOIN environments e ON e.id = k.environment_id
     WHERE k.org_id = ?
     ORDER BY k.created_at DESC`,
    [req.user!.orgId]
  );
  res.json(keys);
});

router.post('/api/api-keys', requireAuth, requireRole('admin', 'developer', 'operator'), async (req, res) => {
  const { name, environmentId, rateLimitPerMin } = req.body || {};
  if (!name?.trim() || !environmentId) {
    res.status(400).json({ error: 'name and environmentId are required' });
    return;
  }
  const db = getDb();
  const { rawKey, prefix, hash } = generateApiKey();
  const id = uuid();
  const now = new Date().toISOString();
  await db.run(
    `INSERT INTO api_keys (id, org_id, environment_id, name, key_prefix, key_hash, rate_limit_per_min, enabled, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [id, req.user!.orgId, environmentId, name.trim(), prefix, hash, Number(rateLimitPerMin) || 120, req.user!.userId, now]
  );
  res.status(201).json({
    id,
    name: name.trim(),
    environment_id: environmentId,
    key_prefix: prefix,
    rawKey, // shown once!
    rate_limit_per_min: Number(rateLimitPerMin) || 120,
    created_at: now,
  });
});

router.delete('/api/api-keys/:id', requireAuth, requireRole('admin', 'operator'), async (req, res) => {
  const db = getDb();
  await db.run(`DELETE FROM api_keys WHERE id = ? AND org_id = ?`, [req.params.id, req.user!.orgId]);
  res.json({ deleted: true });
});

router.get('/api/gateway-logs', requireAuth, async (req, res) => {
  const db = getDb();
  const logs = await db.query<any>(
    `SELECT l.*, e.name as environment_name
     FROM api_gateway_logs l
     LEFT JOIN environments e ON e.id = l.environment_id
     WHERE l.org_id = ?
     ORDER BY l.created_at DESC LIMIT 100`,
    [req.user!.orgId]
  );
  res.json(logs);
});

// --- LIVE WEBHOOK TRIGGER ---
router.post('/api/webhooks/:orgSlug/:envId/:processId', async (req, res) => {
  try {
    const db = getDb();
    const org = await db.get<any>(`SELECT * FROM organizations WHERE slug = ?`, [req.params.orgSlug]);
    if (!org) {
      res.status(404).json({ error: 'Organization not found' });
      return;
    }
    const rt = await db.get<any>(
      `SELECT id FROM runtimes WHERE org_id = ? AND environment_id = ? AND status = 'ONLINE' LIMIT 1`,
      [org.id, req.params.envId]
    );
    const dep = await db.get<any>(
      `SELECT p.manifest_json
       FROM deployments d
       JOIN packaged_components p ON p.id = d.packaged_component_id
       WHERE d.org_id = ? AND d.environment_id = ? AND d.active = 1 AND p.component_id = ?
       LIMIT 1`,
      [org.id, req.params.envId, req.params.processId]
    );

    const payload = req.body ?? {};
    const docs: BoomiDocument[] = (Array.isArray(payload) ? payload : [payload]).map((item) => ({
      id: uuid(),
      data: item,
      raw: JSON.stringify(item),
      contentType: 'application/json',
      properties: {
        'inheader_method': req.method,
        'inheader_path': req.path,
      },
      trackedProperties: {},
    }));

    const result = await executeProcess({
      orgId: org.id,
      processId: req.params.processId,
      environmentId: req.params.envId,
      runtimeId: rt?.id,
      executionMode: 'WEBHOOK',
      triggeredBy: `Webhook (${req.ip})`,
      initialDocs: docs,
      packagedManifest: dep ? JSON.parse(dep.manifest_json) : undefined,
    });

    res.status(result.status === 'ERROR' ? 500 : 200).json({
      executionId: result.executionId,
      status: result.status,
      documents: result.returnedDocuments.map((d) => d.data),
      error: result.errorMessage,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- LIVE PRODUCTION API GATEWAY ---
router.all('/gateway/:orgSlug/*', async (req, res) => {
  const start = Date.now();
  const db = getDb();
  try {
    const org = await db.get<any>(`SELECT * FROM organizations WHERE slug = ?`, [req.params.orgSlug]);
    if (!org) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }

    const reqPath = '/' + (req.params as any)[0];
    const apiKeyHeader = req.header('x-api-key') || req.header('authorization')?.replace(/^Bearer\s+/i, '');

    let matchedKey: any = null;
    if (apiKeyHeader) {
      const hashed = hashApiKey(apiKeyHeader);
      matchedKey = await db.get<any>(
        `SELECT * FROM api_keys WHERE org_id = ? AND key_hash = ? AND enabled = 1`,
        [org.id, hashed]
      );
      if (matchedKey && !checkRateLimit(matchedKey.id, matchedKey.rate_limit_per_min)) {
        res.status(429).json({ error: 'Rate limit exceeded' });
        return;
      }
    }

    // Find active deployed API Service matching basePath + endpoint path
    const depSql = matchedKey
      ? `SELECT d.environment_id, p.component_id, p.manifest_json
         FROM deployments d
         JOIN packaged_components p ON p.id = d.packaged_component_id
         WHERE d.org_id = ? AND d.environment_id = ? AND d.active = 1 AND p.component_type = 'api_service'`
      : `SELECT d.environment_id, p.component_id, p.manifest_json
         FROM deployments d
         JOIN packaged_components p ON p.id = d.packaged_component_id
         WHERE d.org_id = ? AND d.active = 1 AND p.component_type = 'api_service'`;

    const deployedApis = await db.query<any>(
      depSql,
      matchedKey ? [org.id, matchedKey.environment_id] : [org.id]
    );

    let matchedTarget: {
      apiServiceId: string;
      envId: string;
      manifest: any;
      endpoint: any;
    } | null = null;

    for (const dep of deployedApis) {
      const manifest = JSON.parse(dep.manifest_json);
      const svc = manifest.components?.[dep.component_id]?.config as ApiServiceConfig | undefined;
      if (!svc) continue;
      const base = (svc.basePath || '').replace(/\/+$/, '');
      for (const ep of svc.endpoints || []) {
        const fullPath = `${base}${ep.path.startsWith('/') ? '' : '/'}${ep.path}`.replace(/\/+$/, '') || '/';
        const normalizedReqPath = reqPath.replace(/\/+$/, '') || '/';
        if (fullPath === normalizedReqPath && ep.method.toUpperCase() === req.method.toUpperCase()) {
          matchedTarget = {
            apiServiceId: dep.component_id,
            envId: dep.environment_id,
            manifest,
            endpoint: ep,
          };
          break;
        }
      }
      if (matchedTarget) break;
    }

    if (!matchedTarget) {
      res.status(404).json({ error: `No deployed API endpoint matches ${req.method} ${reqPath}` });
      return;
    }

    if (matchedTarget.endpoint.requireAuth && !matchedKey) {
      res.status(401).json({ error: 'Valid X-API-Key header required for this endpoint' });
      return;
    }

    const rt = await db.get<any>(
      `SELECT id FROM runtimes WHERE org_id = ? AND environment_id = ? AND status = 'ONLINE' LIMIT 1`,
      [org.id, matchedTarget.envId]
    );

    const inputData = req.method === 'GET' ? req.query : req.body ?? {};
    const docs: BoomiDocument[] = [
      {
        id: uuid(),
        data: inputData,
        raw: JSON.stringify(inputData),
        contentType: 'application/json',
        properties: {
          'api.method': req.method,
          'api.path': reqPath,
          ...(Object.fromEntries(
            Object.entries(req.query).map(([k, v]) => [`query_${k}`, String(v)])
          )),
        },
        trackedProperties: {},
      },
    ];

    const result = await executeProcess({
      orgId: org.id,
      processId: matchedTarget.endpoint.processId,
      environmentId: matchedTarget.envId,
      runtimeId: rt?.id,
      executionMode: 'API',
      triggeredBy: matchedKey ? `API Key: ${matchedKey.name}` : 'Public API Gateway',
      initialDocs: docs,
      packagedManifest: matchedTarget.manifest,
    });

    const statusCode = result.status === 'ERROR' ? 500 : 200;
    const durationMs = Date.now() - start;

    await db.run(
      `INSERT INTO api_gateway_logs (id, org_id, api_service_id, environment_id, method, path, status_code, duration_ms, api_key_id, execution_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        uuid(),
        org.id,
        matchedTarget.apiServiceId,
        matchedTarget.envId,
        req.method,
        reqPath,
        statusCode,
        durationMs,
        matchedKey?.id ?? null,
        result.executionId,
        new Date().toISOString(),
      ]
    );

    if (result.status === 'ERROR') {
      res.status(500).json({ error: result.errorMessage, executionId: result.executionId });
      return;
    }

    const payload =
      result.returnedDocuments.length === 1
        ? result.returnedDocuments[0].data
        : result.returnedDocuments.map((d) => d.data);

    res.setHeader('X-BoomiC-Execution-Id', result.executionId);
    res.status(200).json(payload);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
