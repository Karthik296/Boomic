import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';
import { executeProcess } from '../engine/processEngine.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

// Test Mode execution directly from Process Canvas
router.post('/processes/:id/test', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  try {
    const { environmentId, samplePayload } = req.body || {};
    const db = getDb();
    let runtimeId: string | undefined;
    if (environmentId) {
      const rt = await db.get<any>(
        `SELECT id FROM runtimes WHERE org_id = ? AND environment_id = ? AND status = 'ONLINE' LIMIT 1`,
        [req.user!.orgId, environmentId]
      );
      runtimeId = rt?.id;
    }

    const initialDocs =
      samplePayload !== undefined
        ? (Array.isArray(samplePayload) ? samplePayload : [samplePayload]).map((item) => ({
            id: uuid(),
            data: item,
            raw: typeof item === 'string' ? item : JSON.stringify(item),
            contentType: 'application/json' as const,
            properties: {},
            trackedProperties: {},
          }))
        : undefined;

    const result = await executeProcess({
      orgId: req.user!.orgId,
      processId: String(req.params.id),
      environmentId,
      runtimeId,
      executionMode: 'TEST',
      triggeredBy: req.user!.email,
      initialDocs,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Manual run of a deployed package
router.post('/deployments/:id/run', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  try {
    const db = getDb();
    const dep = await db.get<any>(
      `SELECT d.*, p.component_id, p.manifest_json
       FROM deployments d
       JOIN packaged_components p ON p.id = d.packaged_component_id
       WHERE d.id = ? AND d.org_id = ?`,
      [req.params.id, req.user!.orgId]
    );
    if (!dep) {
      res.status(404).json({ error: 'Deployment not found' });
      return;
    }
    const rt = await db.get<any>(
      `SELECT id FROM runtimes WHERE org_id = ? AND environment_id = ? AND status = 'ONLINE' LIMIT 1`,
      [req.user!.orgId, dep.environment_id]
    );
    if (!rt) {
      res.status(409).json({ error: 'No ONLINE Atom/Runtime attached to this environment' });
      return;
    }

    const result = await executeProcess({
      orgId: req.user!.orgId,
      processId: dep.component_id,
      environmentId: dep.environment_id,
      runtimeId: rt.id,
      executionMode: 'MANUAL',
      triggeredBy: req.user!.email,
      packagedManifest: JSON.parse(dep.manifest_json),
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Process Reporting list + metrics
router.get('/executions', async (req, res) => {
  const db = getDb();
  const { status, mode, environmentId, limit } = req.query as Record<string, string>;
  let sql = `
    SELECT ex.*, e.name as environment_name, r.name as runtime_name
    FROM executions ex
    LEFT JOIN environments e ON e.id = ex.environment_id
    LEFT JOIN runtimes r ON r.id = ex.runtime_id
    WHERE ex.org_id = ?
  `;
  const params: any[] = [req.user!.orgId];
  if (status) {
    sql += ` AND ex.status = ?`;
    params.push(status);
  }
  if (mode) {
    sql += ` AND ex.execution_mode = ?`;
    params.push(mode);
  }
  if (environmentId) {
    sql += ` AND ex.environment_id = ?`;
    params.push(environmentId);
  }
  sql += ` ORDER BY ex.started_at DESC LIMIT ?`;
  params.push(Math.min(200, Number(limit) || 50));

  const rows = await db.query<any>(sql, params);
  const stats = await db.get<any>(
    `SELECT
       COUNT(*) as total,
       SUM(CASE WHEN status = 'SUCCESS' THEN 1 ELSE 0 END) as success_count,
       SUM(CASE WHEN status = 'ERROR' THEN 1 ELSE 0 END) as error_count,
       SUM(inbound_docs) as total_inbound,
       SUM(outbound_docs) as total_outbound
     FROM executions WHERE org_id = ?`,
    [req.user!.orgId]
  );

  res.json({ executions: rows, stats });
});

router.get('/executions/:id', async (req, res) => {
  const db = getDb();
  const execution = await db.get<any>(
    `SELECT ex.*, e.name as environment_name, r.name as runtime_name
     FROM executions ex
     LEFT JOIN environments e ON e.id = ex.environment_id
     LEFT JOIN runtimes r ON r.id = ex.runtime_id
     WHERE ex.id = ? AND ex.org_id = ?`,
    [req.params.id, req.user!.orgId]
  );
  if (!execution) {
    res.status(404).json({ error: 'Execution not found' });
    return;
  }
  const steps = await db.query<any>(
    `SELECT * FROM execution_steps WHERE execution_id = ? AND org_id = ? ORDER BY executed_at ASC`,
    [execution.id, req.user!.orgId]
  );
  res.json({
    execution,
    steps: steps.map((s) => ({
      ...s,
      logs: JSON.parse(s.logs_json || '[]'),
      sampleDocs: JSON.parse(s.sample_docs_json || '[]'),
    })),
  });
});

router.post('/executions/:id/rerun', requireRole('admin', 'developer', 'operator'), async (req, res) => {
  try {
    const db = getDb();
    const prev = await db.get<any>(`SELECT * FROM executions WHERE id = ? AND org_id = ?`, [
      req.params.id,
      req.user!.orgId,
    ]);
    if (!prev) {
      res.status(404).json({ error: 'Execution not found' });
      return;
    }
    const result = await executeProcess({
      orgId: req.user!.orgId,
      processId: prev.process_id,
      environmentId: prev.environment_id || undefined,
      runtimeId: prev.runtime_id || undefined,
      executionMode: prev.execution_mode === 'TEST' ? 'TEST' : 'MANUAL',
      triggeredBy: `${req.user!.email} (Rerun)`,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
