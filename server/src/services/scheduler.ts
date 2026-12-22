import cronParser from 'cron-parser';
import { getDb } from '../db/database.js';
import { executeProcess } from '../engine/processEngine.js';

let timer: NodeJS.Timeout | null = null;
let runningTick = false;

export async function tickSchedules(): Promise<void> {
  if (runningTick) return;
  runningTick = true;
  try {
    const db = getDb();
    const nowIso = new Date().toISOString();
    const due = await db.query<any>(
      `SELECT * FROM schedules WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?`,
      [nowIso]
    );

    for (const sched of due) {
      try {
        const nextIso = cronParser.parseExpression(sched.cron_expression).next().toISOString();
        await db.run(`UPDATE schedules SET last_run_at = ?, next_run_at = ? WHERE id = ?`, [
          nowIso,
          nextIso,
          sched.id,
        ]);

        const dep = await db.get<any>(
          `SELECT d.environment_id, p.manifest_json
           FROM deployments d
           JOIN packaged_components p ON p.id = d.packaged_component_id
           WHERE d.org_id = ? AND d.environment_id = ? AND d.active = 1 AND p.component_id = ?
           LIMIT 1`,
          [sched.org_id, sched.environment_id, sched.process_id]
        );
        const rt = await db.get<any>(
          `SELECT id FROM runtimes WHERE org_id = ? AND environment_id = ? AND status = 'ONLINE' LIMIT 1`,
          [sched.org_id, sched.environment_id]
        );
        if (!rt) continue;

        await executeProcess({
          orgId: sched.org_id,
          processId: sched.process_id,
          environmentId: sched.environment_id,
          runtimeId: rt.id,
          executionMode: 'SCHEDULE',
          triggeredBy: `Scheduler (${sched.cron_expression})`,
          packagedManifest: dep ? JSON.parse(dep.manifest_json) : undefined,
        });
      } catch (err) {
        console.error('Schedule execution error:', sched.id, err);
      }
    }
  } finally {
    runningTick = false;
  }
}

export function startScheduler(): void {
  if (timer) return;
  timer = setInterval(() => {
    void tickSchedules();
  }, 15_000);
}

export function stopScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
