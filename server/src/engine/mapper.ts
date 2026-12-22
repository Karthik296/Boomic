import { getPath, setPath, objectsToCsv, objectToXml, parseCsvToObjects } from './pathUtils.js';
import type {
  BoomiDocument,
  CrossReferenceConfig,
  MapConfig,
  MapFunctionNode,
  ProfileConfig,
} from '../types.js';

export interface MapContext {
  sourceProfile?: ProfileConfig;
  targetProfile?: ProfileConfig;
  crossReferences: Map<string, CrossReferenceConfig>;
}

function executeMapFunction(
  fnNode: MapFunctionNode,
  sourceData: any,
  ctx: MapContext
): any {
  const p = fnNode.params || {};
  const inputVal = p.sourcePath ? getPath(sourceData, p.sourcePath) : p.value;

  switch (fnNode.fn) {
    case 'trim':
      return String(inputVal ?? '').trim();
    case 'uppercase':
      return String(inputVal ?? '').toUpperCase();
    case 'lowercase':
      return String(inputVal ?? '').toLowerCase();
    case 'concat': {
      const parts: string[] = [];
      if (Array.isArray(p.inputs)) {
        for (const inp of p.inputs) {
          if (inp?.type === 'path') {
            parts.push(String(getPath(sourceData, inp.value) ?? ''));
          } else {
            parts.push(String(inp?.value ?? ''));
          }
        }
      } else {
        const a = p.leftPath ? getPath(sourceData, p.leftPath) : p.leftValue ?? '';
        const b = p.rightPath ? getPath(sourceData, p.rightPath) : p.rightValue ?? '';
        parts.push(String(a ?? ''), String(b ?? ''));
      }
      return parts.join(p.delimiter ?? '');
    }
    case 'substring': {
      const str = String(inputVal ?? '');
      const start = Number(p.start ?? 0);
      const end = p.end !== undefined && p.end !== '' ? Number(p.end) : undefined;
      return str.substring(start, end);
    }
    case 'replace': {
      const str = String(inputVal ?? '');
      return str.replaceAll(String(p.search ?? ''), String(p.replaceWith ?? ''));
    }
    case 'math_add': {
      const a = Number(p.leftPath ? getPath(sourceData, p.leftPath) : inputVal ?? 0);
      const b = Number(p.rightPath ? getPath(sourceData, p.rightPath) : p.addend ?? 0);
      return a + b;
    }
    case 'math_multiply': {
      const a = Number(p.leftPath ? getPath(sourceData, p.leftPath) : inputVal ?? 0);
      const b = Number(p.rightPath ? getPath(sourceData, p.rightPath) : p.multiplier ?? 1);
      return a * b;
    }
    case 'date_format': {
      const d = inputVal ? new Date(inputVal) : new Date();
      if (Number.isNaN(d.getTime())) return String(inputVal ?? '');
      if (p.format === 'YYYY-MM-DD') return d.toISOString().slice(0, 10);
      if (p.format === 'EPOCH_MS') return d.getTime();
      return d.toISOString();
    }
    case 'default_value':
      return inputVal === undefined || inputVal === null || inputVal === ''
        ? p.defaultValue ?? ''
        : inputVal;
    case 'cross_ref_lookup': {
      const xref = ctx.crossReferences.get(p.crossReferenceId);
      if (!xref) return p.defaultValue ?? inputVal ?? '';
      const inputColIdx = Number(p.inputColIndex ?? 0);
      const outputColIdx = Number(p.outputColIndex ?? 1);
      const lookupVal = String(inputVal ?? '');
      const row = xref.rows.find((r) => String(r[inputColIdx] ?? '') === lookupVal);
      return row ? row[outputColIdx] ?? p.defaultValue ?? '' : p.defaultValue ?? '';
    }
    case 'custom_js': {
      const code = String(p.script || 'return input;');
      const runner = new Function('input', 'doc', code);
      return runner(inputVal, sourceData);
    }
    default:
      return inputVal;
  }
}

export function executeMapOnDocument(
  doc: BoomiDocument,
  mapConfig: MapConfig,
  ctx: MapContext
): BoomiDocument {
  let sourceObj = doc.data;
  if (typeof sourceObj === 'string' && ctx.sourceProfile?.format === 'FLAT_FILE') {
    const parsed = parseCsvToObjects(
      sourceObj,
      ctx.sourceProfile.delimiter || ',',
      ctx.sourceProfile.hasHeader !== false
    );
    sourceObj = parsed[0] ?? {};
  } else if (typeof sourceObj === 'string') {
    try {
      sourceObj = JSON.parse(sourceObj);
    } catch {
      sourceObj = { value: sourceObj };
    }
  }

  const fnMap = new Map<string, MapFunctionNode>();
  for (const fn of mapConfig.functions || []) {
    fnMap.set(fn.id, fn);
  }

  const targetObj: Record<string, any> = {};

  for (const mapping of mapConfig.mappings || []) {
    let val: any;
    if (mapping.functionId && fnMap.has(mapping.functionId)) {
      val = executeMapFunction(fnMap.get(mapping.functionId)!, sourceObj, ctx);
    } else if (mapping.sourcePath) {
      val = getPath(sourceObj, mapping.sourcePath);
    }
    if ((val === undefined || val === null || val === '') && mapping.defaultValue !== undefined) {
      val = mapping.defaultValue;
    }
    if (val !== undefined) {
      setPath(targetObj, mapping.targetPath, val);
    }
  }

  let contentType: BoomiDocument['contentType'] = 'application/json';
  let raw: string | undefined;
  let finalData: any = targetObj;

  if (ctx.targetProfile?.format === 'XML') {
    contentType = 'application/xml';
    raw = objectToXml(targetObj, ctx.targetProfile.rootName || 'Record');
  } else if (ctx.targetProfile?.format === 'FLAT_FILE') {
    contentType = 'text/csv';
    raw = objectsToCsv([targetObj], ctx.targetProfile.delimiter || ',');
  } else {
    raw = JSON.stringify(targetObj);
  }

  return {
    ...doc,
    data: finalData,
    raw,
    contentType,
  };
}
