import crypto from 'node:crypto';
import { v4 as uuid } from 'uuid';
import { getDb } from '../db/database.js';
import { decryptJson } from '../utils/crypto.js';
import { executeConnector } from './connectors.js';
import { executeMapOnDocument, type MapContext } from './mapper.js';
import { getPath, interpolateTemplate, objectsToCsv, parseCsvToObjects } from './pathUtils.js';
import type {
  BoomiDocument,
  ConnectionConfig,
  CrossReferenceConfig,
  MapConfig,
  OperationConfig,
  ProcessConfig,
  ProcessEdge,
  ProcessNode,
  ProfileConfig,
} from '../types.js';

export interface RunProcessOptions {
  orgId: string;
  processId: string;
  environmentId?: string;
  runtimeId?: string;
  executionMode: 'TEST' | 'MANUAL' | 'SCHEDULE' | 'API' | 'WEBHOOK';
  triggeredBy: string;
  initialDocs?: BoomiDocument[];
  packagedManifest?: Record<string, any>;
  depth?: number;
  parentExecutionId?: string;
}

export interface ExecutionResult {
  executionId: string;
  status: 'SUCCESS' | 'ERROR' | 'WARNING';
  inboundDocs: number;
  outboundDocs: number;
  errorDocs: number;
  errorMessage?: string;
  durationMs: number;
  returnedDocuments: BoomiDocument[];
}

class RuntimeContext {
  orgId: string;
  environmentId?: string;
  processProps: Record<string, string> = {};
  returnedDocuments: BoomiDocument[] = [];
  componentCache = new Map<string, any>();
  extensionsCache = new Map<string, Record<string, any>>();
  packagedManifest?: Record<string, any>;
  executionId: string;
  depth: number;
  notifyOnceKeys = new Set<string>();
  docCaches = new Map<string, Map<string, BoomiDocument[]>>();

  constructor(opts: RunProcessOptions, executionId: string) {
    this.orgId = opts.orgId;
    this.environmentId = opts.environmentId;
    this.packagedManifest = opts.packagedManifest;
    this.executionId = executionId;
    this.depth = opts.depth ?? 0;
  }

  async loadExtensions(): Promise<void> {
    if (!this.environmentId) return;
    const db = getDb();
    const rows = await db.query<any>(
      `SELECT component_id, extensions_encrypted FROM environment_extensions WHERE org_id = ? AND environment_id = ?`,
      [this.orgId, this.environmentId]
    );
    for (const r of rows) {
      try {
        this.extensionsCache.set(r.component_id, decryptJson(r.extensions_encrypted));
      } catch {
        // ignore invalid payload
      }
    }
  }

  async getComponent(id: string): Promise<{ id: string; type: string; name: string; config: any } | null> {
    if (!id) return null;
    if (this.componentCache.has(id)) return this.componentCache.get(id);

    if (this.packagedManifest?.components?.[id]) {
      const c = this.packagedManifest.components[id];
      this.componentCache.set(id, c);
      return c;
    }

    const db = getDb();
    const row = await db.get<any>(
      `SELECT id, type, name, config_json FROM components WHERE id = ? AND org_id = ?`,
      [id, this.orgId]
    );
    if (!row) return null;
    const comp = {
      id: row.id,
      type: row.type,
      name: row.name,
      config: JSON.parse(row.config_json),
    };
    this.componentCache.set(id, comp);
    return comp;
  }

  applyConnectionExtensions(connectionId: string, config: ConnectionConfig): ConnectionConfig {
    const ext = this.extensionsCache.get(connectionId);
    if (!ext) return config;
    return {
      ...config,
      ...ext,
      headers: { ...(config.headers || {}), ...(ext.headers || {}) },
    };
  }

  applyCrossRefExtensions(xrefId: string, config: CrossReferenceConfig): CrossReferenceConfig {
    const ext = this.extensionsCache.get(xrefId);
    if (!ext || !Array.isArray(ext.rows)) return config;
    return {
      columns: Array.isArray(ext.columns) ? ext.columns : config.columns,
      rows: ext.rows,
    };
  }
}

function resolveValueSource(
  sourceType: string,
  keyOrVal: string,
  doc: BoomiDocument,
  processProps: Record<string, string>
): string {
  switch (sourceType) {
    case 'profile_element': {
      const v = getPath(doc.data, keyOrVal || '');
      return v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    case 'document_property':
      return doc.properties[keyOrVal || ''] ?? '';
    case 'process_property':
      return processProps[keyOrVal || ''] ?? '';
    case 'current_date':
      return keyOrVal === 'YYYY-MM-DD' ? new Date().toISOString().slice(0, 10) : new Date().toISOString();
    case 'uuid':
      return uuid();
    case 'static':
    default:
      return interpolateTemplate(String(keyOrVal ?? ''), doc, processProps);
  }
}

function resolveVariableList(
  vars: Array<{ type: string; value: string }> | undefined,
  doc: BoomiDocument,
  processProps: Record<string, string>
): string[] {
  if (!Array.isArray(vars)) return [];
  return vars.map((v) => resolveValueSource(v.type || 'static', v.value || '', doc, processProps));
}

function evaluateComparison(
  aRaw: string,
  bRaw: string,
  operator: string,
  caseSensitive = true
): boolean {
  const a = caseSensitive ? aRaw : aRaw.toLowerCase();
  const b = caseSensitive ? bRaw : bRaw.toLowerCase();
  switch (operator) {
    case 'equals':
      return a === b;
    case 'not_equals':
      return a !== b;
    case 'contains':
      return a.includes(b);
    case 'starts_with':
      return a.startsWith(b);
    case 'gt':
      return Number(aRaw) > Number(bRaw);
    case 'gte':
      return Number(aRaw) >= Number(bRaw);
    case 'lt':
      return Number(aRaw) < Number(bRaw);
    case 'lte':
      return Number(aRaw) <= Number(bRaw);
    case 'is_empty':
      return aRaw.trim() === '';
    case 'not_empty':
      return aRaw.trim() !== '';
    case 'regex':
      return new RegExp(bRaw, caseSensitive ? '' : 'i').test(aRaw);
    case 'wildcard': {
      const escaped = b.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
      return new RegExp(`^${escaped}$`, caseSensitive ? '' : 'i').test(aRaw);
    }
    default:
      return false;
  }
}

function evaluateCondition(
  doc: BoomiDocument,
  processProps: Record<string, string>,
  cfg: Record<string, any>
): boolean {
  const a = resolveValueSource(cfg.firstSource || 'profile_element', cfg.firstKey || '', doc, processProps);
  const b = resolveValueSource(cfg.secondSource || 'static', String(cfg.secondValue ?? ''), doc, processProps);
  return evaluateComparison(a, b, cfg.operator || 'equals', cfg.caseSensitive !== false);
}

function cloneDoc(doc: BoomiDocument): BoomiDocument {
  return {
    id: uuid(),
    data: typeof doc.data === 'object' && doc.data !== null ? structuredClone(doc.data) : doc.data,
    raw: doc.raw,
    contentType: doc.contentType,
    properties: { ...doc.properties },
    trackedProperties: { ...doc.trackedProperties },
  };
}

function summarizeDocs(docs: BoomiDocument[]): any[] {
  return docs.slice(0, 5).map((d) => ({
    id: d.id,
    contentType: d.contentType,
    properties: d.properties,
    data:
      typeof d.data === 'string'
        ? d.data.slice(0, 1000)
        : JSON.parse(JSON.stringify(d.data ?? null).slice(0, 4000) || 'null'),
  }));
}

async function recordStep(params: {
  executionId: string;
  orgId: string;
  node: ProcessNode;
  status: 'SUCCESS' | 'ERROR';
  docsIn: number;
  docsOut: number;
  durationMs: number;
  logs: string[];
  sampleDocs: BoomiDocument[];
}): Promise<void> {
  const db = getDb();
  let sampleJson = '[]';
  try {
    sampleJson = JSON.stringify(summarizeDocs(params.sampleDocs));
  } catch {
    sampleJson = '[]';
  }
  await db.run(
    `INSERT INTO execution_steps (id, execution_id, org_id, shape_id, shape_name, shape_type, status, docs_in, docs_out, duration_ms, logs_json, sample_docs_json, executed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uuid(),
      params.executionId,
      params.orgId,
      params.node.id,
      params.node.label,
      params.node.type,
      params.status,
      params.docsIn,
      params.docsOut,
      params.durationMs,
      JSON.stringify(params.logs),
      sampleJson,
      new Date().toISOString(),
    ]
  );
}

export async function executeProcess(opts: RunProcessOptions): Promise<ExecutionResult> {
  if ((opts.depth ?? 0) > 8) {
    throw new Error('Maximum Sub-Process call depth (8) exceeded');
  }

  const db = getDb();
  const executionId = uuid();
  const startedAt = new Date();
  const ctx = new RuntimeContext(opts, executionId);
  await ctx.loadExtensions();

  const processComp = await ctx.getComponent(opts.processId);
  if (!processComp || processComp.type !== 'process') {
    throw new Error(`Process component not found: ${opts.processId}`);
  }

  const processConfig = processComp.config as ProcessConfig;
  const nodes = processConfig.nodes || [];
  const edges = processConfig.edges || [];

  for (const node of nodes) {
    const ppId = node.config?.processPropertyId;
    if (ppId) {
      const ppComp = await ctx.getComponent(ppId);
      if (ppComp?.config?.properties) {
        for (const item of ppComp.config.properties) {
          ctx.processProps[item.key] = item.defaultValue ?? '';
        }
      }
      const ext = ctx.extensionsCache.get(ppId);
      if (ext) {
        Object.assign(ctx.processProps, ext);
      }
    }
  }

  if (!opts.parentExecutionId) {
    await db.run(
      `INSERT INTO executions (id, org_id, environment_id, runtime_id, process_id, process_name, execution_mode, status, inbound_docs, outbound_docs, error_docs, started_at, triggered_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'IN_PROGRESS', 0, 0, 0, ?, ?)`,
      [
        executionId,
        opts.orgId,
        opts.environmentId ?? null,
        opts.runtimeId ?? null,
        processComp.id,
        processComp.name,
        opts.executionMode,
        startedAt.toISOString(),
        opts.triggeredBy,
      ]
    );
  }

  const nodeMap = new Map<string, ProcessNode>();
  nodes.forEach((n) => nodeMap.set(n.id, n));

  const outgoingEdges = (nodeId: string, handle?: string): ProcessEdge[] => {
    return edges.filter((e) => {
      if (e.source !== nodeId) return false;
      if (handle === undefined) return true;
      return (e.sourceHandle || 'default') === handle;
    });
  };

  let inboundCount = 0;
  let outboundCount = 0;
  let errorCount = 0;
  let fatalError: string | undefined;

  const runNode = async (
    node: ProcessNode,
    inputDocs: BoomiDocument[],
    visitedPath: Set<string>
  ): Promise<void> => {
    if (visitedPath.has(node.id)) {
      throw new Error(`Cycle detected at shape "${node.label}" (${node.id})`);
    }
    const nextVisited = new Set(visitedPath);
    nextVisited.add(node.id);

    const stepStart = Date.now();
    const logs: string[] = [];
    const cfg = node.config || {};

    try {
      switch (node.type) {
        case 'start': {
          const startMode = cfg.startMode || 'no_data';
          let docs: BoomiDocument[] = [];
          if (opts.initialDocs && opts.initialDocs.length > 0) {
            docs = opts.initialDocs.map(cloneDoc);
            logs.push(`Start shape received ${docs.length} inbound trigger document(s)`);
          } else if (startMode === 'connector' && cfg.connectionId && cfg.operationId) {
            const conn = await ctx.getComponent(cfg.connectionId);
            const op = await ctx.getComponent(cfg.operationId);
            if (!conn || !op) throw new Error('Start connector Connection or Operation not found');
            const seedDoc: BoomiDocument = {
              id: uuid(),
              data: {},
              contentType: 'application/json',
              properties: {},
              trackedProperties: {},
            };
            if (Array.isArray(cfg.parameters)) {
              for (const p of cfg.parameters) {
                seedDoc.properties[`param_${p.name}`] = resolveValueSource(
                  p.type || 'static',
                  p.value || '',
                  seedDoc,
                  ctx.processProps
                );
              }
            }
            const res = await executeConnector({
              orgId: opts.orgId,
              connection: ctx.applyConnectionExtensions(conn.id, conn.config),
              operation: op.config as OperationConfig,
              inputDocs: [seedDoc],
              processProps: ctx.processProps,
            });
            docs = res.documents;
            logs.push(...res.logs);
          } else if (startMode === 'data_passthrough' && cfg.sampleInput) {
            let parsed: any = cfg.sampleInput;
            if (typeof parsed === 'string') {
              try {
                parsed = JSON.parse(parsed);
              } catch {
                // raw string
              }
            }
            const arr = Array.isArray(parsed) ? parsed : [parsed];
            docs = arr.map((item) => ({
              id: uuid(),
              data: item,
              raw: typeof item === 'string' ? item : JSON.stringify(item),
              contentType: 'application/json' as const,
              properties: {},
              trackedProperties: {},
            }));
            logs.push(`Start (Data Passthrough) emitted ${docs.length} document(s)`);
          } else {
            docs = [
              {
                id: uuid(),
                data: {},
                raw: '{}',
                contentType: 'application/json',
                properties: {},
                trackedProperties: {},
              },
            ];
            logs.push('Start (No Data) emitted 1 empty document');
          }

          inboundCount += docs.length;
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: 0,
            docsOut: docs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: docs,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, docs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'connector': {
          if (inputDocs.length === 0) {
            await recordStep({
              executionId: opts.parentExecutionId ?? executionId,
              orgId: opts.orgId,
              node,
              status: 'SUCCESS',
              docsIn: 0,
              docsOut: 0,
              durationMs: Date.now() - stepStart,
              logs: ['0 documents reached connector; skipped'],
              sampleDocs: [],
            });
            return;
          }
          const conn = await ctx.getComponent(cfg.connectionId);
          const op = await ctx.getComponent(cfg.operationId);
          if (!conn || !op) throw new Error(`Missing Connection or Operation on "${node.label}"`);

          // Apply Connector Parameters & Dynamic Operation Properties per document
          const enrichedDocs = inputDocs.map((d) => {
            const cDoc = cloneDoc(d);
            if (Array.isArray(cfg.parameters)) {
              for (const p of cfg.parameters) {
                if (p.name) {
                  cDoc.properties[`param_${p.name}`] = resolveValueSource(
                    p.type || 'static',
                    p.value || '',
                    cDoc,
                    ctx.processProps
                  );
                }
              }
            }
            if (Array.isArray(cfg.dynamicProperties)) {
              for (const dp of cfg.dynamicProperties) {
                if (dp.name) {
                  cDoc.properties[dp.name] = resolveValueSource(
                    dp.type || 'static',
                    dp.value || '',
                    cDoc,
                    ctx.processProps
                  );
                }
              }
            }
            return cDoc;
          });

          const maxRetries = Math.min(3, Math.max(0, Number(cfg.maxRetries || 0)));
          let res: { documents: BoomiDocument[]; logs: string[] } | null = null;
          let lastErr: any;
          for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
              res = await executeConnector({
                orgId: opts.orgId,
                connection: ctx.applyConnectionExtensions(conn.id, conn.config),
                operation: op.config as OperationConfig,
                inputDocs: enrichedDocs,
                processProps: ctx.processProps,
              });
              break;
            } catch (err) {
              lastErr = err;
              logs.push(`Attempt ${attempt + 1} failed: ${(err as Error).message}`);
            }
          }
          if (!res) throw lastErr;

          logs.push(...res.logs);
          outboundCount += res.documents.length;

          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: res.documents.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: res.documents,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, res.documents.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'map': {
          if (inputDocs.length === 0) return;
          const mapComp = await ctx.getComponent(cfg.mapId);
          if (!mapComp) throw new Error(`Map component not found on "${node.label}"`);
          const mapCfg = mapComp.config as MapConfig;
          const srcProf = mapCfg.sourceProfileId
            ? ((await ctx.getComponent(mapCfg.sourceProfileId))?.config as ProfileConfig | undefined)
            : undefined;
          const tgtProf = mapCfg.targetProfileId
            ? ((await ctx.getComponent(mapCfg.targetProfileId))?.config as ProfileConfig | undefined)
            : undefined;

          const crossReferences = new Map<string, CrossReferenceConfig>();
          for (const fn of mapCfg.functions || []) {
            if (fn.params?.crossReferenceId) {
              const xr = await ctx.getComponent(fn.params.crossReferenceId);
              if (xr) {
                crossReferences.set(
                  xr.id,
                  ctx.applyCrossRefExtensions(xr.id, xr.config as CrossReferenceConfig)
                );
              }
            }
          }

          const mapCtx: MapContext = {
            sourceProfile: srcProf,
            targetProfile: tgtProf,
            crossReferences,
          };

          const mapped = inputDocs.map((d) => executeMapOnDocument(d, mapCfg, mapCtx));
          logs.push(`Mapped ${mapped.length} document(s) using "${mapComp.name}"`);

          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: mapped.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: mapped,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, mapped.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'decision': {
          const trueDocs: BoomiDocument[] = [];
          const falseDocs: BoomiDocument[] = [];
          for (const d of inputDocs) {
            if (evaluateCondition(d, ctx.processProps, cfg)) {
              trueDocs.push(d);
            } else {
              falseDocs.push(d);
            }
          }
          logs.push(`Decision evaluated: ${trueDocs.length} TRUE, ${falseDocs.length} FALSE`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          if (trueDocs.length > 0) {
            for (const edge of outgoingEdges(node.id, 'true')) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, trueDocs.map(cloneDoc), nextVisited);
            }
          }
          if (falseDocs.length > 0) {
            for (const edge of outgoingEdges(node.id, 'false')) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, falseDocs.map(cloneDoc), nextVisited);
            }
          }
          break;
        }

        case 'branch': {
          const outEdges = outgoingEdges(node.id).sort((a, b) =>
            (a.sourceHandle || '').localeCompare(b.sourceHandle || '')
          );
          logs.push(`Branching ${inputDocs.length} document(s) across ${outEdges.length} path(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length * outEdges.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          for (const edge of outEdges) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, inputDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'set_properties': {
          const assignments: Array<{
            targetType: 'DDP' | 'DPP' | 'DOC_PROP';
            key: string;
            sourceType?: string;
            value?: string;
            segments?: Array<{ type: string; value: string }>;
          }> = cfg.assignments || [];

          for (const doc of inputDocs) {
            for (const a of assignments) {
              let resolved = '';
              if (Array.isArray(a.segments) && a.segments.length > 0) {
                resolved = a.segments
                  .map((seg) => resolveValueSource(seg.type || 'static', seg.value || '', doc, ctx.processProps))
                  .join('');
              } else {
                resolved = resolveValueSource(a.sourceType || 'static', a.value || '', doc, ctx.processProps);
              }
              if (a.targetType === 'DPP') {
                ctx.processProps[a.key] = resolved;
              } else {
                doc.properties[a.key] = resolved;
              }
            }
          }
          logs.push(`Set ${assignments.length} property assignment(s) across ${inputDocs.length} doc(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, inputDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'data_process': {
          const steps: Array<{ action: string; params?: Record<string, any> }> = cfg.steps || [
            { action: cfg.action || 'split_json', params: cfg },
          ];
          let currentDocs = inputDocs.map(cloneDoc);

          for (const step of steps) {
            const p = step.params || {};
            if (step.action === 'split_json') {
              const next: BoomiDocument[] = [];
              for (const d of currentDocs) {
                const targetVal = p.splitPath ? getPath(d.data, p.splitPath) : d.data;
                if (Array.isArray(targetVal)) {
                  for (const item of targetVal) {
                    next.push({ ...cloneDoc(d), id: uuid(), data: item, raw: JSON.stringify(item) });
                  }
                } else {
                  next.push(d);
                }
              }
              currentDocs = next;
              logs.push(`Split JSON -> ${currentDocs.length} doc(s)`);
            } else if (step.action === 'combine_json') {
              const arr = currentDocs.map((d) => d.data);
              currentDocs = [
                {
                  id: uuid(),
                  data: arr,
                  raw: JSON.stringify(arr),
                  contentType: 'application/json',
                  properties: currentDocs[0]?.properties ?? {},
                  trackedProperties: {},
                },
              ];
              logs.push(`Combined into 1 JSON array document`);
            } else if (step.action === 'search_replace') {
              const search = String(p.search ?? '');
              const replace = String(p.replace ?? '');
              const useRegex = !!p.useRegex;
              currentDocs = currentDocs.map((d) => {
                const rawStr = d.raw ?? JSON.stringify(d.data);
                const updated = useRegex
                  ? rawStr.replace(new RegExp(search, 'g'), replace)
                  : rawStr.replaceAll(search, replace);
                let parsed = d.data;
                try {
                  parsed = JSON.parse(updated);
                } catch {
                  parsed = updated;
                }
                return { ...d, raw: updated, data: parsed };
              });
              logs.push(`Search/Replace "${search}" -> "${replace}"`);
            } else if (step.action === 'base64_encode') {
              currentDocs = currentDocs.map((d) => {
                const rawStr = d.raw ?? JSON.stringify(d.data);
                const enc = Buffer.from(rawStr, 'utf8').toString('base64');
                return { ...d, raw: enc, data: enc, contentType: 'text/plain' };
              });
              logs.push('Base64 Encoded documents');
            } else if (step.action === 'base64_decode') {
              currentDocs = currentDocs.map((d) => {
                const rawStr = typeof d.data === 'string' ? d.data : d.raw ?? '';
                const dec = Buffer.from(rawStr, 'base64').toString('utf8');
                let parsed: any = dec;
                try {
                  parsed = JSON.parse(dec);
                } catch {
                  // keep text
                }
                return { ...d, raw: dec, data: parsed };
              });
              logs.push('Base64 Decoded documents');
            } else if (step.action === 'csv_to_json') {
              const next: BoomiDocument[] = [];
              for (const d of currentDocs) {
                const text = typeof d.data === 'string' ? d.data : d.raw ?? '';
                const rows = parseCsvToObjects(text, p.delimiter || ',', p.hasHeader !== false);
                for (const r of rows) {
                  next.push({
                    ...cloneDoc(d),
                    id: uuid(),
                    data: r,
                    raw: JSON.stringify(r),
                    contentType: 'application/json',
                  });
                }
              }
              currentDocs = next;
              logs.push(`CSV to JSON -> ${currentDocs.length} doc(s)`);
            } else if (step.action === 'json_to_csv') {
              const rows = currentDocs.map((d) => (typeof d.data === 'object' ? d.data : { value: d.data }));
              const csv = objectsToCsv(rows, p.delimiter || ',');
              currentDocs = [
                {
                  id: uuid(),
                  data: csv,
                  raw: csv,
                  contentType: 'text/csv',
                  properties: currentDocs[0]?.properties ?? {},
                  trackedProperties: {},
                },
              ];
              logs.push('JSON to CSV combined');
            } else if (step.action === 'aes_encrypt') {
              const key = crypto.createHash('sha256').update(String(p.secret || 'boomic-secret')).digest();
              currentDocs = currentDocs.map((d) => {
                const iv = crypto.randomBytes(12);
                const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
                const rawStr = d.raw ?? JSON.stringify(d.data);
                const enc = Buffer.concat([cipher.update(rawStr, 'utf8'), cipher.final()]);
                const payload = `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
                return { ...d, raw: payload, data: payload, contentType: 'text/plain' };
              });
              logs.push('AES-256-GCM Encrypted documents');
            } else if (step.action === 'aes_decrypt') {
              const key = crypto.createHash('sha256').update(String(p.secret || 'boomic-secret')).digest();
              currentDocs = currentDocs.map((d) => {
                const payload = typeof d.data === 'string' ? d.data : d.raw ?? '';
                const [ivHex, tagHex, encHex] = payload.split(':');
                const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
                decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
                const dec = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
                let parsed: any = dec;
                try {
                  parsed = JSON.parse(dec);
                } catch {
                  // text
                }
                return { ...d, raw: dec, data: parsed };
              });
              logs.push('AES-256-GCM Decrypted documents');
            } else if (step.action === 'custom_script') {
              const code = String(p.script || 'return docs;');
              const fn = new Function('docs', 'processProps', code);
              const res = fn(currentDocs, ctx.processProps);
              if (Array.isArray(res)) currentDocs = res;
              logs.push('Executed custom Data Process script');
            }
          }

          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: currentDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: currentDocs,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, currentDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'route': {
          const routes: Array<{ handle: string; operator?: string; value: string; label?: string }> = cfg.routes || [];
          const buckets = new Map<string, BoomiDocument[]>();
          for (const d of inputDocs) {
            const keyVal = resolveValueSource(cfg.routeBy || 'profile_element', cfg.routeKey || '', d, ctx.processProps);
            const matched = routes.find((r) =>
              evaluateComparison(keyVal, r.value ?? '', r.operator || 'equals', true)
            );
            const handle = matched ? matched.handle : 'default';
            if (!buckets.has(handle)) buckets.set(handle, []);
            buckets.get(handle)!.push(d);
          }
          logs.push(`Routed ${inputDocs.length} doc(s) across ${buckets.size} bucket(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          for (const [handle, docs] of buckets.entries()) {
            for (const edge of outgoingEdges(node.id, handle)) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, docs.map(cloneDoc), nextVisited);
            }
          }
          break;
        }

        case 'try_catch': {
          const tryEdges = outgoingEdges(node.id, 'try');
          const catchEdges = outgoingEdges(node.id, 'catch');
          const retryCount = Math.min(5, Math.max(0, Number(cfg.retryCount || 0)));
          logs.push(`Entering Try/Catch block (retries=${retryCount}) with ${inputDocs.length} doc(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          let tryErr: any = null;
          for (let attempt = 0; attempt <= retryCount; attempt++) {
            try {
              tryErr = null;
              for (const edge of tryEdges) {
                const target = nodeMap.get(edge.target);
                if (target) await runNode(target, inputDocs.map(cloneDoc), nextVisited);
              }
              break;
            } catch (err: any) {
              tryErr = err;
            }
          }
          if (tryErr) {
            const errMsg = tryErr?.message || String(tryErr);
            const caughtDocs = inputDocs.map((d) => ({
              ...cloneDoc(d),
              properties: {
                ...d.properties,
                'Base.TryCatchMessage': errMsg,
              },
            }));
            for (const edge of catchEdges) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, caughtDocs, nextVisited);
            }
          }
          break;
        }

        case 'message': {
          const template = String(cfg.template || '');
          const renderedList = inputDocs.map((d) => {
            const params = resolveVariableList(cfg.variables, d, ctx.processProps);
            const rendered = interpolateTemplate(template, d, ctx.processProps, params);
            return { doc: d, rendered };
          });

          let outDocs: BoomiDocument[];
          if (cfg.combineDocuments && renderedList.length > 0) {
            const combined = renderedList.map((r) => r.rendered).join('\n');
            let data: any = combined;
            let contentType: BoomiDocument['contentType'] = 'text/plain';
            try {
              data = JSON.parse(combined);
              contentType = 'application/json';
            } catch {
              // text
            }
            outDocs = [
              {
                ...cloneDoc(renderedList[0].doc),
                data,
                raw: combined,
                contentType,
              },
            ];
          } else {
            outDocs = renderedList.map(({ doc, rendered }) => {
              let data: any = rendered;
              let contentType: BoomiDocument['contentType'] = 'text/plain';
              try {
                data = JSON.parse(rendered);
                contentType = 'application/json';
              } catch {
                // text
              }
              return { ...cloneDoc(doc), data, raw: rendered, contentType };
            });
          }

          logs.push(`Message shape formatted ${outDocs.length} document(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: outDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: outDocs,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, outDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'notify': {
          const level = cfg.level || 'INFO';
          const title = cfg.title ? `${cfg.title}: ` : '';
          const template = String(cfg.message || 'Notification');
          const writeOnce = !!cfg.writeOnce;

          for (const d of inputDocs) {
            if (writeOnce && ctx.notifyOnceKeys.has(node.id)) break;
            const params = resolveVariableList(cfg.variables, d, ctx.processProps);
            logs.push(`[${level}] ${title}${interpolateTemplate(template, d, ctx.processProps, params)}`);
            if (writeOnce) ctx.notifyOnceKeys.add(node.id);
          }

          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, inputDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'process_call': {
          if (!cfg.subProcessId) throw new Error(`No Sub-Process selected on "${node.label}"`);
          const subRes = await executeProcess({
            orgId: opts.orgId,
            processId: cfg.subProcessId,
            environmentId: opts.environmentId,
            runtimeId: opts.runtimeId,
            executionMode: opts.executionMode,
            triggeredBy: opts.triggeredBy,
            initialDocs: inputDocs,
            packagedManifest: opts.packagedManifest,
            depth: (opts.depth ?? 0) + 1,
            parentExecutionId: opts.parentExecutionId ?? executionId,
          });
          if (subRes.status === 'ERROR' && cfg.abortOnError !== false) {
            throw new Error(subRes.errorMessage || 'Sub-Process failed');
          }
          const outDocs = subRes.returnedDocuments.length > 0 ? subRes.returnedDocuments : inputDocs;
          logs.push(`Sub-Process finished with ${subRes.status}, returned ${outDocs.length} doc(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: outDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: outDocs,
          });

          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, outDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'return_documents': {
          ctx.returnedDocuments.push(...inputDocs.map(cloneDoc));
          outboundCount += inputDocs.length;
          logs.push(`Returned ${inputDocs.length} document(s) to caller`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });
          break;
        }

        case 'stop': {
          if (cfg.throwException) {
            const firstDoc = inputDocs[0] ?? { id: uuid(), data: {}, contentType: 'application/json' as const, properties: {}, trackedProperties: {} };
            const params = resolveVariableList(cfg.variables, firstDoc, ctx.processProps);
            const msg = interpolateTemplate(cfg.exceptionMessage || 'Process stopped with exception', firstDoc, ctx.processProps, params);
            throw new Error(msg);
          }
          logs.push(
            cfg.continueOnStop !== false
              ? 'Stop shape reached (continue processing other paths)'
              : 'Stop shape reached (path terminated)'
          );
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: 0,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });
          break;
        }

        case 'exception': {
          const firstDoc = inputDocs[0] ?? {
            id: uuid(),
            data: {},
            contentType: 'application/json' as const,
            properties: {},
            trackedProperties: {},
          };
          const params = resolveVariableList(cfg.variables, firstDoc, ctx.processProps);
          const msg = interpolateTemplate(
            cfg.exceptionMessage || cfg.message || 'Boomi Exception triggered',
            firstDoc,
            ctx.processProps,
            params
          );
          throw new Error(msg);
        }

        case 'document_cache': {
          const cacheName = cfg.cacheName || 'default_cache';
          const action = cfg.cacheAction || 'add';
          const indexKey = cfg.indexKey || 'id';
          if (!ctx.docCaches.has(cacheName)) ctx.docCaches.set(cacheName, new Map());
          const cache = ctx.docCaches.get(cacheName)!;

          let outDocs: BoomiDocument[] = [];
          if (action === 'add') {
            for (const d of inputDocs) {
              const k = String(getPath(d.data, indexKey) ?? d.properties[indexKey] ?? d.id);
              const existing = cache.get(k) || [];
              cache.set(k, [...existing, cloneDoc(d)]);
              outDocs.push(d);
            }
            logs.push(`Added ${inputDocs.length} doc(s) to Document Cache "${cacheName}"`);
          } else if (action === 'retrieve') {
            for (const d of inputDocs) {
              const k = String(resolveValueSource(cfg.lookupSource || 'profile_element', cfg.lookupKey || indexKey, d, ctx.processProps));
              const found = cache.get(k) || [];
              for (const fd of found) outDocs.push(cloneDoc(fd));
            }
            logs.push(`Retrieved ${outDocs.length} doc(s) from Document Cache "${cacheName}"`);
          } else {
            for (const d of inputDocs) {
              const k = String(getPath(d.data, indexKey) ?? d.properties[indexKey] ?? d.id);
              cache.delete(k);
              outDocs.push(d);
            }
            logs.push(`Removed matching keys from Document Cache "${cacheName}"`);
          }

          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: outDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: outDocs,
          });
          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, outDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'program_command': {
          const cmdType = cfg.commandType || 'sql';
          if (cmdType === 'sql' && cfg.connectionId && cfg.sql) {
            const conn = await ctx.getComponent(cfg.connectionId);
            if (!conn) throw new Error('Program Command Connection not found');
            const res = await executeConnector({
              orgId: opts.orgId,
              connection: ctx.applyConnectionExtensions(conn.id, conn.config),
              operation: { connectorKind: 'database', action: 'QUERY', querySql: cfg.sql },
              inputDocs: cfg.runOncePerExecution ? inputDocs.slice(0, 1) : inputDocs,
              processProps: ctx.processProps,
            });
            logs.push(...res.logs);
          } else {
            logs.push(`Program Command (${cmdType}): ${cfg.command || 'executed'}`);
          }
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });
          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, inputDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'process_route': {
          const routes: Array<{ key: string; processId: string }> = cfg.processRoutes || [];
          const outDocs: BoomiDocument[] = [];
          for (const d of inputDocs) {
            const val = resolveValueSource(cfg.routeBy || 'profile_element', cfg.routeKey || '', d, ctx.processProps);
            const matched = routes.find((r) => r.key === val);
            const targetProcId = matched?.processId || cfg.defaultProcessId;
            if (!targetProcId) {
              outDocs.push(d);
              continue;
            }
            const subRes = await executeProcess({
              orgId: opts.orgId,
              processId: targetProcId,
              environmentId: opts.environmentId,
              runtimeId: opts.runtimeId,
              executionMode: opts.executionMode,
              triggeredBy: opts.triggeredBy,
              initialDocs: [d],
              packagedManifest: opts.packagedManifest,
              depth: (opts.depth ?? 0) + 1,
              parentExecutionId: opts.parentExecutionId ?? executionId,
            });
            outDocs.push(...(subRes.returnedDocuments.length > 0 ? subRes.returnedDocuments : [d]));
          }
          logs.push(`Process Route dispatched ${inputDocs.length} doc(s)`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: outDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: outDocs,
          });
          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, outDocs.map(cloneDoc), nextVisited);
          }
          break;
        }

        case 'find_changes': {
          const keyField = cfg.keyField || 'id';
          const cacheKey = `find_changes_${node.id}`;
          if (!ctx.docCaches.has(cacheKey)) ctx.docCaches.set(cacheKey, new Map());
          const prevSnap = ctx.docCaches.get(cacheKey)!;

          const addDocs: BoomiDocument[] = [];
          const updateDocs: BoomiDocument[] = [];
          const deleteDocs: BoomiDocument[] = [];
          const seenKeys = new Set<string>();

          for (const d of inputDocs) {
            const k = String(getPath(d.data, keyField) ?? d.id);
            seenKeys.add(k);
            const prev = prevSnap.get(k)?.[0];
            if (!prev) {
              addDocs.push(d);
            } else if (JSON.stringify(prev.data) !== JSON.stringify(d.data)) {
              updateDocs.push(d);
            }
            prevSnap.set(k, [cloneDoc(d)]);
          }
          for (const [k, docs] of prevSnap.entries()) {
            if (!seenKeys.has(k)) deleteDocs.push(...docs.map(cloneDoc));
          }

          logs.push(`Find Changes: Add=${addDocs.length}, Update=${updateDocs.length}, Delete=${deleteDocs.length}`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: addDocs.length + updateDocs.length + deleteDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          for (const [handle, list] of [
            ['add', addDocs],
            ['update', updateDocs],
            ['delete', deleteDocs],
          ] as const) {
            if (list.length === 0) continue;
            for (const edge of outgoingEdges(node.id, handle)) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, list.map(cloneDoc), nextVisited);
            }
          }
          break;
        }

        case 'business_rules': {
          const rules: Array<{ name: string; firstKey: string; operator: string; secondValue: string }> =
            cfg.rules || [];
          const accepted: BoomiDocument[] = [];
          const rejected: BoomiDocument[] = [];

          for (const d of inputDocs) {
            const failures: string[] = [];
            for (const r of rules) {
              const ok = evaluateCondition(d, ctx.processProps, {
                firstSource: 'profile_element',
                firstKey: r.firstKey,
                operator: r.operator || 'not_empty',
                secondValue: r.secondValue ?? '',
              });
              if (!ok) failures.push(r.name || `${r.firstKey} failed ${r.operator}`);
            }
            if (failures.length === 0) {
              accepted.push(d);
            } else {
              const rej = cloneDoc(d);
              rej.properties['Base.BusinessRulesResultMessage'] = failures.join('; ');
              rejected.push(rej);
            }
          }

          logs.push(`Business Rules: ${accepted.length} Accepted, ${rejected.length} Rejected`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          if (accepted.length > 0) {
            for (const edge of outgoingEdges(node.id, 'accepted')) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, accepted.map(cloneDoc), nextVisited);
            }
          }
          if (rejected.length > 0) {
            for (const edge of outgoingEdges(node.id, 'rejected')) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, rejected.map(cloneDoc), nextVisited);
            }
          }
          break;
        }

        case 'cleanse': {
          const rules: Array<{ fieldPath: string; required?: boolean; trim?: boolean; maxLength?: number }> =
            cfg.fieldRules || [];
          const cleanDocs: BoomiDocument[] = [];
          const rejectedDocs: BoomiDocument[] = [];

          for (const d of inputDocs) {
            const c = cloneDoc(d);
            const errs: string[] = [];
            for (const fr of rules) {
              let val = getPath(c.data, fr.fieldPath);
              if (fr.trim && typeof val === 'string') {
                val = val.trim();
                if (c.data && typeof c.data === 'object') c.data[fr.fieldPath] = val;
              }
              if (fr.required && (val === undefined || val === null || String(val).trim() === '')) {
                errs.push(`${fr.fieldPath} is required`);
              }
              if (fr.maxLength && val !== undefined && String(val).length > Number(fr.maxLength)) {
                errs.push(`${fr.fieldPath} exceeds max length ${fr.maxLength}`);
              }
            }
            if (errs.length === 0) cleanDocs.push(c);
            else {
              c.properties['Base.CleanseResultMessage'] = errs.join('; ');
              rejectedDocs.push(c);
            }
          }

          logs.push(`Cleanse: ${cleanDocs.length} Clean, ${rejectedDocs.length} Rejected`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          if (cleanDocs.length > 0) {
            for (const edge of outgoingEdges(node.id, 'clean')) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, cleanDocs.map(cloneDoc), nextVisited);
            }
          }
          if (rejectedDocs.length > 0) {
            for (const edge of outgoingEdges(node.id, 'rejected')) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, rejectedDocs.map(cloneDoc), nextVisited);
            }
          }
          break;
        }

        case 'flow_control': {
          const batchSize = Math.max(1, Number(cfg.batchCount || 0));
          const delayMs = Math.min(5000, Math.max(0, Number(cfg.delayMs || 0)));
          if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));

          const chunks: BoomiDocument[][] = [];
          if (cfg.runIndividually) {
            for (const d of inputDocs) chunks.push([d]);
          } else if (batchSize > 0 && cfg.batchCount) {
            for (let i = 0; i < inputDocs.length; i += batchSize) {
              chunks.push(inputDocs.slice(i, i + batchSize));
            }
          } else {
            chunks.push(inputDocs);
          }

          logs.push(`Flow Control: ${chunks.length} batch(es), delay=${delayMs}ms`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });

          for (const chunk of chunks) {
            for (const edge of outgoingEdges(node.id)) {
              const target = nodeMap.get(edge.target);
              if (target) await runNode(target, chunk.map(cloneDoc), nextVisited);
            }
          }
          break;
        }

        default: {
          logs.push(`Shape "${node.type}" passthrough`);
          await recordStep({
            executionId: opts.parentExecutionId ?? executionId,
            orgId: opts.orgId,
            node,
            status: 'SUCCESS',
            docsIn: inputDocs.length,
            docsOut: inputDocs.length,
            durationMs: Date.now() - stepStart,
            logs,
            sampleDocs: inputDocs,
          });
          for (const edge of outgoingEdges(node.id)) {
            const target = nodeMap.get(edge.target);
            if (target) await runNode(target, inputDocs.map(cloneDoc), nextVisited);
          }
        }
      }
    } catch (err: any) {
      errorCount += Math.max(1, inputDocs.length);
      const msg = err?.message || String(err);
      await recordStep({
        executionId: opts.parentExecutionId ?? executionId,
        orgId: opts.orgId,
        node,
        status: 'ERROR',
        docsIn: inputDocs.length,
        docsOut: 0,
        durationMs: Date.now() - stepStart,
        logs: [...logs, `ERROR: ${msg}`],
        sampleDocs: inputDocs,
      });
      throw err;
    }
  };

  const startNode = nodes.find((n) => n.type === 'start');
  if (!startNode) {
    fatalError = 'Process has no Start shape';
    errorCount = 1;
  } else {
    try {
      await runNode(startNode, [], new Set());
    } catch (err: any) {
      fatalError = err?.message || String(err);
    }
  }

  const finishedAt = new Date();
  const durationMs = finishedAt.getTime() - startedAt.getTime();
  const status: ExecutionResult['status'] = fatalError ? 'ERROR' : 'SUCCESS';

  if (!opts.parentExecutionId) {
    await db.run(
      `UPDATE executions
       SET status = ?, inbound_docs = ?, outbound_docs = ?, error_docs = ?, error_message = ?, finished_at = ?, duration_ms = ?
       WHERE id = ?`,
      [
        status,
        inboundCount,
        outboundCount,
        errorCount,
        fatalError ?? null,
        finishedAt.toISOString(),
        durationMs,
        executionId,
      ]
    );
  }

  return {
    executionId,
    status,
    inboundDocs: inboundCount,
    outboundDocs: outboundCount,
    errorDocs: errorCount,
    errorMessage: fatalError,
    durationMs,
    returnedDocuments: ctx.returnedDocuments,
  };
}
