import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';
import type { ComponentType } from '../types.js';

export function extractDependencies(type: ComponentType, config: any): string[] {
  const ids = new Set<string>();
  if (!config || typeof config !== 'object') return [];

  if (type === 'process' && Array.isArray(config.nodes)) {
    for (const node of config.nodes) {
      const c = node?.config;
      if (!c) continue;
      for (const k of [
        'connectionId',
        'operationId',
        'mapId',
        'subProcessId',
        'profileId',
        'processPropertyId',
        'crossReferenceId',
      ]) {
        if (typeof c[k] === 'string' && c[k]) ids.add(c[k]);
      }
    }
  } else if (type === 'operation') {
    if (config.requestProfileId) ids.add(config.requestProfileId);
    if (config.responseProfileId) ids.add(config.responseProfileId);
  } else if (type === 'map') {
    if (config.sourceProfileId) ids.add(config.sourceProfileId);
    if (config.targetProfileId) ids.add(config.targetProfileId);
    if (Array.isArray(config.functions)) {
      for (const fn of config.functions) {
        if (fn?.params?.crossReferenceId) ids.add(fn.params.crossReferenceId);
      }
    }
  } else if (type === 'api_service' && Array.isArray(config.endpoints)) {
    for (const ep of config.endpoints) {
      if (ep?.processId) ids.add(ep.processId);
    }
  }
  return [...ids];
}

export async function syncDependencies(
  orgId: string,
  sourceComponentId: string,
  type: ComponentType,
  config: any
): Promise<void> {
  const db = getDb();
  await db.run(
    `DELETE FROM component_dependencies WHERE org_id = ? AND source_component_id = ?`,
    [orgId, sourceComponentId]
  );
  const deps = extractDependencies(type, config).filter((id) => id !== sourceComponentId);
  for (const targetId of deps) {
    await db.run(
      `INSERT INTO component_dependencies (org_id, source_component_id, target_component_id)
       VALUES (?, ?, ?)`,
      [orgId, sourceComponentId, targetId]
    );
  }
}

export async function resolveTransitiveManifest(
  orgId: string,
  rootComponentId: string
): Promise<Record<string, any>> {
  const db = getDb();
  const visited = new Map<string, any>();
  const queue = [rootComponentId];

  while (queue.length > 0) {
    const compId = queue.shift()!;
    if (visited.has(compId)) continue;
    const comp = await db.get<any>(
      `SELECT * FROM components WHERE id = ? AND org_id = ?`,
      [compId, orgId]
    );
    if (!comp) continue;
    const config = JSON.parse(comp.config_json);
    visited.set(compId, {
      id: comp.id,
      type: comp.type,
      name: comp.name,
      version: comp.current_version,
      config,
    });
    const deps = extractDependencies(comp.type as ComponentType, config);
    for (const depId of deps) {
      if (!visited.has(depId)) queue.push(depId);
    }
  }

  return {
    rootComponentId,
    capturedAt: new Date().toISOString(),
    components: Object.fromEntries(visited.entries()),
  };
}

export function sanitizeComponentForResponse(row: any): any {
  const config = typeof row.config_json === 'string' ? JSON.parse(row.config_json) : row.config_json;
  if (row.type === 'connection' && config) {
    const masked = { ...config };
    if (masked.token) masked.token = '********';
    if (masked.password) masked.password = '********';
    if (masked.connectionString) masked.connectionString = masked.connectionString.replace(/:([^:@]+)@/, ':****@');
    return { ...row, config: masked, config_json: undefined };
  }
  return { ...row, config, config_json: undefined };
}

export async function createRevision(params: {
  orgId: string;
  componentId: string;
  version: number;
  configJson: string;
  comment: string;
  userId: string;
}): Promise<void> {
  const db = getDb();
  await db.run(
    `INSERT INTO component_revisions (id, org_id, component_id, version, config_json, comment, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuid(),
      params.orgId,
      params.componentId,
      params.version,
      params.configJson,
      params.comment,
      params.userId,
      new Date().toISOString(),
    ]
  );
}
