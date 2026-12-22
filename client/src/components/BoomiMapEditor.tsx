import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Sparkles,
  Pencil,
  Play,
  ChevronRight,
  ChevronDown,
  X,
} from 'lucide-react';
import type { ComponentItem, ComponentType } from '../types';

interface Props {
  component: ComponentItem;
  allComponents: ComponentItem[];
  onChange: (nextConfig: any) => void;
  onOpenComponent: (compId: string) => void;
  onCreateComponent: (type: ComponentType, defaultName: string) => Promise<ComponentItem | null>;
}

interface TreeField {
  path: string;
  name: string;
  dataType: string;
  depth: number;
  hasChildren: boolean;
}

function buildFlatTree(fields: any[] = [], prefix = '', depth = 0): TreeField[] {
  const out: TreeField[] = [];
  for (const f of fields) {
    const path = prefix ? `${prefix}.${f.name}` : f.name;
    const hasChildren = Array.isArray(f.children) && f.children.length > 0;
    out.push({ path, name: f.name, dataType: f.dataType || 'string', depth, hasChildren });
    if (hasChildren) {
      out.push(...buildFlatTree(f.children, path, depth + 1));
    }
  }
  return out;
}

const FN_LABELS: Record<string, string> = {
  trim: 'String Trim',
  uppercase: 'To Uppercase',
  lowercase: 'To Lowercase',
  concat: 'String Concat',
  substring: 'Substring',
  replace: 'String Replace',
  math_add: 'Math Add',
  math_multiply: 'Math Multiply',
  date_format: 'Date Format',
  default_value: 'Default Value',
  cross_ref_lookup: 'Cross Reference Lookup',
  custom_js: 'Custom Scripting',
};

interface SvgLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'direct' | 'fn_in' | 'fn_out';
  mappingIndex?: number;
  fnId?: string;
}

export const BoomiMapEditor: React.FC<Props> = ({
  component,
  allComponents,
  onChange,
  onOpenComponent,
  onCreateComponent,
}) => {
  const cfg = component.config || {
    sourceProfileId: '',
    targetProfileId: '',
    functions: [],
    mappings: [],
  };
  const profiles = allComponents.filter((c) => c.type === 'profile');
  const xrefs = allComponents.filter((c) => c.type === 'cross_reference');

  const srcProf = profiles.find((p) => p.id === cfg.sourceProfileId);
  const tgtProf = profiles.find((p) => p.id === cfg.targetProfileId);

  const srcFields = useMemo(() => buildFlatTree(srcProf?.config?.fields || []), [srcProf]);
  const tgtFields = useMemo(() => buildFlatTree(tgtProf?.config?.fields || []), [tgtProf]);

  const [pendingFrom, setPendingFrom] = useState<
    | { kind: 'source'; path: string }
    | { kind: 'fn_out'; fnId: string }
    | null
  >(null);
  const [selectedLineId, setSelectedLineId] = useState<string | null>(null);
  const [showFnPicker, setShowFnPicker] = useState(false);
  const [editingFnId, setEditingFnId] = useState<string | null>(null);
  const [showProfilePicker, setShowProfilePicker] = useState<'source' | 'target' | null>(null);

  // Test Map state
  const [showTestMap, setShowTestMap] = useState(false);
  const [sampleJson, setSampleJson] = useState(
    '{\n  "order_number": "PO-1001",\n  "customer_id": "cust-acme",\n  "amount": 2500\n}'
  );
  const [mappedPreview, setMappedPreview] = useState<string>('');

  // DOM refs for SVG coordinate calculation
  const canvasRef = useRef<HTMLDivElement>(null);
  const portRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [svgLines, setSvgLines] = useState<SvgLine[]>([]);

  const setPortRef = (key: string) => (el: HTMLElement | null) => {
    if (el) portRefs.current.set(key, el);
    else portRefs.current.delete(key);
  };

  const recomputeLines = useCallback(() => {
    const container = canvasRef.current;
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    const lines: SvgLine[] = [];

    const getCenter = (key: string) => {
      const el = portRefs.current.get(key);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: r.left - cRect.left + r.width / 2,
        y: r.top - cRect.top + r.height / 2,
      };
    };

    const functions: any[] = cfg.functions || [];
    const mappings: any[] = cfg.mappings || [];

    // 1. Source -> Function Input lines
    for (const fn of functions) {
      const srcPath = fn.params?.sourcePath || fn.params?.leftPath;
      if (srcPath) {
        const p1 = getCenter(`src:${srcPath}`);
        const p2 = getCenter(`fn_in:${fn.id}`);
        if (p1 && p2) {
          lines.push({
            id: `fn_in:${fn.id}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: 'fn_in',
            fnId: fn.id,
          });
        }
      }
      if (fn.params?.rightPath) {
        const p1 = getCenter(`src:${fn.params.rightPath}`);
        const p2 = getCenter(`fn_in:${fn.id}`);
        if (p1 && p2) {
          lines.push({
            id: `fn_in_r:${fn.id}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: 'fn_in',
            fnId: fn.id,
          });
        }
      }
    }

    // 2. Source -> Target AND Function Output -> Target lines
    mappings.forEach((m, idx) => {
      const p2 = getCenter(`tgt:${m.targetPath}`);
      if (!p2) return;
      if (m.functionId) {
        const p1 = getCenter(`fn_out:${m.functionId}`);
        if (p1) {
          lines.push({
            id: `map:${m.id || idx}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: 'fn_out',
            mappingIndex: idx,
          });
        }
      } else if (m.sourcePath) {
        const p1 = getCenter(`src:${m.sourcePath}`);
        if (p1) {
          lines.push({
            id: `map:${m.id || idx}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            kind: 'direct',
            mappingIndex: idx,
          });
        }
      }
    });

    setSvgLines(lines);
  }, [cfg.functions, cfg.mappings]);

  useLayoutEffect(() => {
    const id = requestAnimationFrame(recomputeLines);
    return () => cancelAnimationFrame(id);
  }, [recomputeLines, srcFields, tgtFields, cfg.sourceProfileId, cfg.targetProfileId]);

  useEffect(() => {
    window.addEventListener('resize', recomputeLines);
    return () => window.removeEventListener('resize', recomputeLines);
  }, [recomputeLines]);

  const connectToTarget = (targetPath: string) => {
    if (!pendingFrom) return;
    const withoutTarget = (cfg.mappings || []).filter((m: any) => m.targetPath !== targetPath);
    if (pendingFrom.kind === 'source') {
      onChange({
        ...cfg,
        mappings: [
          ...withoutTarget,
          { id: `m-${Date.now()}`, sourcePath: pendingFrom.path, targetPath },
        ],
      });
    } else if (pendingFrom.kind === 'fn_out') {
      onChange({
        ...cfg,
        mappings: [
          ...withoutTarget,
          { id: `m-${Date.now()}`, functionId: pendingFrom.fnId, targetPath },
        ],
      });
    }
    setPendingFrom(null);
  };

  const connectSourceToFunction = (fnId: string) => {
    if (!pendingFrom || pendingFrom.kind !== 'source') return;
    const nextFns = (cfg.functions || []).map((f: any) =>
      f.id === fnId
        ? {
            ...f,
            params: {
              ...f.params,
              sourcePath: pendingFrom.path,
              leftPath: pendingFrom.path,
            },
          }
        : f
    );
    onChange({ ...cfg, functions: nextFns });
    setPendingFrom(null);
  };

  const handleBoomiSuggest = () => {
    if (!srcFields.length || !tgtFields.length) return;
    const existingTargets = new Set((cfg.mappings || []).map((m: any) => m.targetPath));
    const additions: any[] = [];
    for (const tf of tgtFields) {
      if (existingTargets.has(tf.path)) continue;
      const normTgt = tf.name.toLowerCase().replace(/[^a-z0-9]/g, '');
      const match = srcFields.find(
        (sf) => sf.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normTgt
      );
      if (match) {
        additions.push({ id: `m-${Date.now()}-${tf.path}`, sourcePath: match.path, targetPath: tf.path });
      }
    }
    if (additions.length > 0) {
      onChange({ ...cfg, mappings: [...(cfg.mappings || []), ...additions] });
    }
  };

  const addFunction = (fnType: string) => {
    const id = `fn-${Date.now()}`;
    const newFn = {
      id,
      fn: fnType,
      label: FN_LABELS[fnType] || fnType,
      params:
        fnType === 'math_multiply'
          ? { leftPath: '', multiplier: 1 }
          : fnType === 'concat'
          ? { leftPath: '', rightValue: '', delimiter: '' }
          : { sourcePath: '' },
    };
    onChange({ ...cfg, functions: [...(cfg.functions || []), newFn] });
    setShowFnPicker(false);
    setEditingFnId(id);
  };

  const removeLine = (line: SvgLine) => {
    if (line.mappingIndex !== undefined) {
      onChange({
        ...cfg,
        mappings: (cfg.mappings || []).filter((_: any, i: number) => i !== line.mappingIndex),
      });
    } else if (line.fnId) {
      onChange({
        ...cfg,
        functions: (cfg.functions || []).map((f: any) =>
          f.id === line.fnId ? { ...f, params: { ...f.params, sourcePath: '', leftPath: '' } } : f
        ),
      });
    }
    setSelectedLineId(null);
  };

  const runLocalPreview = () => {
    try {
      const srcObj = JSON.parse(sampleJson);
      const outObj: Record<string, any> = {};
      const getVal = (p: string) =>
        p.split('.').reduce((acc, k) => (acc && typeof acc === 'object' ? acc[k] : undefined), srcObj);
      const setVal = (p: string, val: any) => {
        const parts = p.split('.');
        let curr = outObj;
        for (let i = 0; i < parts.length - 1; i++) {
          if (!curr[parts[i]] || typeof curr[parts[i]] !== 'object') curr[parts[i]] = {};
          curr = curr[parts[i]];
        }
        curr[parts[parts.length - 1]] = val;
      };

      const fnMap = new Map<string, any>();
      (cfg.functions || []).forEach((f: any) => fnMap.set(f.id, f));

      for (const m of cfg.mappings || []) {
        let val: any;
        if (m.functionId && fnMap.has(m.functionId)) {
          const fn = fnMap.get(m.functionId);
          const p = fn.params || {};
          const inp = p.sourcePath ? getVal(p.sourcePath) : p.leftPath ? getVal(p.leftPath) : p.value;
          if (fn.fn === 'trim') val = String(inp ?? '').trim();
          else if (fn.fn === 'uppercase') val = String(inp ?? '').toUpperCase();
          else if (fn.fn === 'lowercase') val = String(inp ?? '').toLowerCase();
          else if (fn.fn === 'math_multiply') val = Number(inp ?? 0) * Number(p.multiplier ?? 1);
          else if (fn.fn === 'math_add') val = Number(inp ?? 0) + Number(p.addend ?? 0);
          else if (fn.fn === 'concat') val = `${p.leftValue ?? inp ?? ''}${p.delimiter ?? ''}${p.rightValue ?? ''}`;
          else if (fn.fn === 'default_value') val = inp ?? p.defaultValue ?? '';
          else val = inp;
        } else if (m.sourcePath) {
          val = getVal(m.sourcePath);
        }
        if ((val === undefined || val === '') && m.defaultValue !== undefined) val = m.defaultValue;
        if (val !== undefined) setVal(m.targetPath, val);
      }
      setMappedPreview(JSON.stringify(outObj, null, 2));
    } catch (e: any) {
      setMappedPreview(`Invalid JSON input: ${e.message}`);
    }
  };

  const editingFn = (cfg.functions || []).find((f: any) => f.id === editingFnId);

  return (
    <div className="flex flex-col h-full bg-[#FAF8F4]">
      {/* Boomi Map Top Action Strip */}
      <div className="px-4 py-2 bg-white border-b border-[#E4E0D8] flex items-center justify-between text-xs">
        <div className="flex items-center gap-3">
          <span className="text-[#57534E]">
            {pendingFrom
              ? pendingFrom.kind === 'source'
                ? `Connecting "${pendingFrom.path}" → Click a Function input dot or Target field dot`
                : `Connecting Function output → Click a Target field dot`
              : 'Click a source dot (•) and then a target/function dot (•) to map fields. Click a line to remove.'}
          </span>
          {pendingFrom && (
            <button
              type="button"
              onClick={() => setPendingFrom(null)}
              className="text-[#9B2C2C] font-medium hover:underline"
            >
              Cancel Connect
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleBoomiSuggest}
            className="px-3 py-1 bg-[#FAF8F4] hover:bg-[#EFECE4] border border-[#D8D3C8] rounded text-[#1E293B] font-medium flex items-center gap-1.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#2B5B84]" /> Boomi Suggest
          </button>
          <button
            type="button"
            onClick={() => {
              setShowTestMap((v) => !v);
              if (!showTestMap) runLocalPreview();
            }}
            className="px-3 py-1 bg-[#2D6A4F] hover:bg-[#23533D] text-white rounded font-medium flex items-center gap-1.5"
          >
            <Play className="w-3 h-3" /> Test Map
          </button>
        </div>
      </div>

      {/* Classic Boomi 3-Column Visual Map Area with SVG Overlay */}
      <div
        ref={canvasRef}
        onScroll={recomputeLines}
        className="relative flex-1 min-h-0 grid grid-cols-12 overflow-y-auto bg-white"
      >
        {/* SVG Connecting Lines Overlay */}
        <svg className="pointer-events-none absolute inset-0 w-full h-full z-10 overflow-visible">
          {svgLines.map((l) => {
            const dx = Math.max(40, Math.abs(l.x2 - l.x1) * 0.45);
            const d = `M ${l.x1} ${l.y1} C ${l.x1 + dx} ${l.y1}, ${l.x2 - dx} ${l.y2}, ${l.x2} ${l.y2}`;
            const isSel = selectedLineId === l.id;
            const stroke = isSel ? '#9B2C2C' : l.kind === 'direct' ? '#2B5B84' : '#57534E';
            return (
              <g key={l.id} className="pointer-events-auto cursor-pointer" onClick={() => setSelectedLineId(l.id)}>
                <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
                <path d={d} fill="none" stroke={stroke} strokeWidth={isSel ? 2.5 : 1.75} />
              </g>
            );
          })}
        </svg>

        {/* Selected Line Remove Floating Pill */}
        {selectedLineId && (() => {
          const line = svgLines.find((l) => l.id === selectedLineId);
          if (!line) return null;
          const mx = (line.x1 + line.x2) / 2;
          const my = (line.y1 + line.y2) / 2;
          return (
            <button
              type="button"
              onClick={() => removeLine(line)}
              style={{ left: mx - 38, top: my - 12 }}
              className="absolute z-20 px-2 py-0.5 bg-[#9B2C2C] text-white text-[10px] font-semibold rounded shadow flex items-center gap-1"
            >
              <X className="w-3 h-3" /> Unmap
            </button>
          );
        })()}

        {/* LEFT COLUMN: Map From (Source Profile Tree) */}
        <div className="col-span-4 border-r border-[#E4E0D8] flex flex-col bg-[#FAF8F4]/50">
          <div className="px-3 py-2 bg-[#F5F2EB] border-b border-[#E4E0D8] flex items-center justify-between">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">Map From</div>
              <div className="text-xs font-bold text-[#1E293B] truncate max-w-[180px]">
                {srcProf ? `${srcProf.name} (${srcProf.config?.format})` : 'No Source Profile'}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {srcProf && (
                <button
                  type="button"
                  onClick={() => onOpenComponent(srcProf.id)}
                  title="Edit Source Profile"
                  className="p-1 text-[#57534E] hover:text-[#1E293B] rounded hover:bg-white"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowProfilePicker('source')}
                className="px-2 py-1 text-[11px] font-medium bg-white border border-[#D8D3C8] rounded hover:bg-[#FAF8F4]"
              >
                Choose
              </button>
            </div>
          </div>

          <div className="p-2 space-y-0.5 flex-1">
            {srcFields.map((f) => {
              const isMapped =
                (cfg.mappings || []).some((m: any) => m.sourcePath === f.path) ||
                (cfg.functions || []).some((fn: any) => fn.params?.sourcePath === f.path || fn.params?.leftPath === f.path);
              const isSelected = pendingFrom?.kind === 'source' && pendingFrom.path === f.path;
              return (
                <div
                  key={f.path}
                  style={{ paddingLeft: `${8 + f.depth * 14}px` }}
                  className={`flex items-center justify-between py-1 pr-2 rounded text-xs ${
                    isSelected ? 'bg-[#E8EFF6] font-semibold' : 'hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {f.hasChildren ? (
                      <ChevronDown className="w-3 h-3 text-[#78716C] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3 h-3 text-transparent shrink-0" />
                    )}
                    <span className="font-mono text-[11.5px] text-[#1E293B] truncate">{f.name}</span>
                    <span className="text-[10px] text-[#78716C]">({f.dataType})</span>
                  </div>
                  <button
                    ref={setPortRef(`src:${f.path}`)}
                    type="button"
                    onClick={() => setPendingFrom({ kind: 'source', path: f.path })}
                    title="Click to map from this element"
                    className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 transition ${
                      isSelected
                        ? 'bg-[#2B5B84] border-[#2B5B84] scale-125'
                        : isMapped
                        ? 'bg-[#2B5B84] border-white ring-1 ring-[#2B5B84]'
                        : 'bg-white border-[#94A3B8] hover:border-[#2B5B84]'
                    }`}
                  />
                </div>
              );
            })}
            {srcFields.length === 0 && (
              <div className="p-4 text-xs text-[#78716C] text-center">
                Click <strong>Choose</strong> above to select a Source Profile.
              </div>
            )}
          </div>
        </div>

        {/* MIDDLE COLUMN: Functions */}
        <div className="col-span-4 border-r border-[#E4E0D8] flex flex-col bg-white">
          <div className="px-3 py-2 bg-[#F5F2EB] border-b border-[#E4E0D8] flex items-center justify-between">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">Middle</div>
              <div className="text-xs font-bold text-[#1E293B]">Functions</div>
            </div>
            <button
              type="button"
              onClick={() => setShowFnPicker(true)}
              className="px-2 py-1 text-[11px] font-medium bg-white border border-[#D8D3C8] rounded hover:bg-[#FAF8F4] flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Function
            </button>
          </div>

          <div className="p-4 space-y-3 flex-1">
            {(cfg.functions || []).map((fn: any) => {
              const isOutPending = pendingFrom?.kind === 'fn_out' && pendingFrom.fnId === fn.id;
              return (
                <div
                  key={fn.id}
                  className="relative bg-[#FAF8F4] border border-[#D4CFC5] rounded-md p-2.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    {/* Input Port Dot */}
                    <button
                      ref={setPortRef(`fn_in:${fn.id}`)}
                      type="button"
                      onClick={() => connectSourceToFunction(fn.id)}
                      title="Input port: click after selecting a source field"
                      className={`-ml-4 w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                        pendingFrom?.kind === 'source'
                          ? 'bg-amber-400 border-white ring-2 ring-[#2B5B84] animate-pulse'
                          : fn.params?.sourcePath || fn.params?.leftPath
                          ? 'bg-[#57534E] border-white'
                          : 'bg-white border-[#94A3B8]'
                      }`}
                    />

                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-[#1E293B] truncate">
                        {FN_LABELS[fn.fn] || fn.label || fn.fn}
                      </div>
                      <div className="text-[10px] text-[#64748B] truncate font-mono">
                        {fn.params?.sourcePath || fn.params?.leftPath || 'Unlinked input'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setEditingFnId(fn.id)}
                      title="Configure Function"
                      className="p-1 text-[#57534E] hover:text-[#1E293B]"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...cfg,
                          functions: cfg.functions.filter((f: any) => f.id !== fn.id),
                          mappings: (cfg.mappings || []).filter((m: any) => m.functionId !== fn.id),
                        })
                      }
                      className="p-1 text-[#9B2C2C]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>

                    {/* Output Port Dot */}
                    <button
                      ref={setPortRef(`fn_out:${fn.id}`)}
                      type="button"
                      onClick={() => setPendingFrom({ kind: 'fn_out', fnId: fn.id })}
                      title="Output port: click then select a target field"
                      className={`-mr-4 w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                        isOutPending
                          ? 'bg-[#2B5B84] border-white scale-125'
                          : 'bg-[#2B5B84] border-white hover:scale-110'
                      }`}
                    />
                  </div>
                </div>
              );
            })}
            {(cfg.functions || []).length === 0 && (
              <div className="p-6 text-center text-xs text-[#78716C] border border-dashed border-[#DCD7CD] rounded">
                Add Map Functions (Uppercase, Concat, Math, Date Format, Cross Ref Lookup, Scripting) to transform fields between Source and Target.
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Map To (Target Profile Tree) */}
        <div className="col-span-4 flex flex-col bg-[#FAF8F4]/50">
          <div className="px-3 py-2 bg-[#F5F2EB] border-b border-[#E4E0D8] flex items-center justify-between">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">Map To</div>
              <div className="text-xs font-bold text-[#1E293B] truncate max-w-[180px]">
                {tgtProf ? `${tgtProf.name} (${tgtProf.config?.format})` : 'No Target Profile'}
              </div>
            </div>
            <div className="flex items-center gap-1">
              {tgtProf && (
                <button
                  type="button"
                  onClick={() => onOpenComponent(tgtProf.id)}
                  title="Edit Target Profile"
                  className="p-1 text-[#57534E] hover:text-[#1E293B] rounded hover:bg-white"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowProfilePicker('target')}
                className="px-2 py-1 text-[11px] font-medium bg-white border border-[#D8D3C8] rounded hover:bg-[#FAF8F4]"
              >
                Choose
              </button>
            </div>
          </div>

          <div className="p-2 space-y-0.5 flex-1">
            {tgtFields.map((f) => {
              const existing = (cfg.mappings || []).find((m: any) => m.targetPath === f.path);
              return (
                <div
                  key={f.path}
                  className="flex items-center justify-between py-1 pl-2 pr-2 rounded text-xs hover:bg-white"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <button
                      ref={setPortRef(`tgt:${f.path}`)}
                      type="button"
                      onClick={() => connectToTarget(f.path)}
                      title={pendingFrom ? 'Click to complete mapping' : 'Target field'}
                      className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 transition ${
                        pendingFrom
                          ? 'bg-amber-300 border-white ring-2 ring-[#2B5B84]'
                          : existing
                          ? 'bg-[#2D6A4F] border-white ring-1 ring-[#2D6A4F]'
                          : 'bg-white border-[#94A3B8]'
                      }`}
                    />
                    <div
                      style={{ paddingLeft: `${f.depth * 14}px` }}
                      className="flex items-center gap-1.5 min-w-0"
                    >
                      <span className="font-mono text-[11.5px] text-[#1E293B] truncate">{f.name}</span>
                      <span className="text-[10px] text-[#78716C]">({f.dataType})</span>
                    </div>
                  </div>
                  {existing?.defaultValue !== undefined && !existing.sourcePath && !existing.functionId && (
                    <span className="text-[10px] bg-[#EFECE4] px-1.5 py-0.5 rounded font-mono">
                      "{existing.defaultValue}"
                    </span>
                  )}
                </div>
              );
            })}
            {tgtFields.length === 0 && (
              <div className="p-4 text-xs text-[#78716C] text-center">
                Click <strong>Choose</strong> above to select a Target Profile.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Test Map Bottom Drawer */}
      {showTestMap && (
        <div className="h-52 border-t border-[#D8D3C8] bg-white grid grid-cols-2 divide-x divide-[#E4E0D8] shrink-0">
          <div className="p-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#334155]">
              <span>Sample Source JSON</span>
              <button
                type="button"
                onClick={runLocalPreview}
                className="px-2.5 py-0.5 bg-[#2B5B84] text-white rounded text-[11px]"
              >
                Run Transform
              </button>
            </div>
            <textarea
              value={sampleJson}
              onChange={(e) => setSampleJson(e.target.value)}
              className="flex-1 p-2 border border-[#D8D3C8] rounded text-[11px] font-mono"
            />
          </div>
          <div className="p-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-[#334155]">
              <span>Mapped Target Output</span>
              <button type="button" onClick={() => setShowTestMap(false)} className="text-[#78716C]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="flex-1 p-2 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-[11px] font-mono overflow-auto">
              {mappedPreview}
            </pre>
          </div>
        </div>
      )}

      {/* Profile Chooser Modal (Choose or + Create New Profile) */}
      {showProfilePicker && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8D3C8] rounded-lg shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-2">
              <h4 className="text-sm font-bold text-[#1E293B]">
                Choose {showProfilePicker === 'source' ? 'Source' : 'Target'} Profile
              </h4>
              <button type="button" onClick={() => setShowProfilePicker(null)}>
                <X className="w-4 h-4 text-[#78716C]" />
              </button>
            </div>
            <div className="max-h-60 overflow-y-auto divide-y divide-[#EFECE6] border border-[#E4E0D8] rounded">
              {profiles.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onChange({
                      ...cfg,
                      [showProfilePicker === 'source' ? 'sourceProfileId' : 'targetProfileId']: p.id,
                    });
                    setShowProfilePicker(null);
                  }}
                  className="w-full px-3 py-2 text-left text-xs hover:bg-[#FAF8F4] flex justify-between"
                >
                  <span className="font-semibold text-[#1E293B]">{p.name}</span>
                  <span className="text-[#78716C]">{p.config?.format}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={async () => {
                const name = window.prompt('New Profile Name:', 'New JSON Profile');
                if (!name?.trim()) return;
                const created = await onCreateComponent('profile', name.trim());
                if (created) {
                  onChange({
                    ...cfg,
                    [showProfilePicker === 'source' ? 'sourceProfileId' : 'targetProfileId']: created.id,
                  });
                  setShowProfilePicker(null);
                }
              }}
              className="w-full py-2 bg-[#FAF8F4] hover:bg-[#EFECE4] border border-[#D8D3C8] rounded text-xs font-semibold text-[#2B5B84] flex items-center justify-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Create New Profile
            </button>
          </div>
        </div>
      )}

      {/* Add Map Function Picker Modal */}
      {showFnPicker && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8D3C8] rounded-lg shadow-xl w-full max-w-md p-5 space-y-3">
            <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-2">
              <h4 className="text-sm font-bold text-[#1E293B]">Add Map Function</h4>
              <button type="button" onClick={() => setShowFnPicker(false)}>
                <X className="w-4 h-4 text-[#78716C]" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {Object.entries(FN_LABELS).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => addFunction(k)}
                  className="p-2.5 rounded border border-[#E4E0D8] bg-[#FAF8F4] hover:border-[#2B5B84] hover:bg-white text-left font-medium text-[#1E293B]"
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Function Parameters Modal */}
      {editingFn && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="bg-white border border-[#D8D3C8] rounded-lg shadow-xl w-full max-w-md p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-2">
              <h4 className="text-sm font-bold text-[#1E293B]">
                Configure: {FN_LABELS[editingFn.fn] || editingFn.fn}
              </h4>
              <button type="button" onClick={() => setEditingFnId(null)}>
                <X className="w-4 h-4 text-[#78716C]" />
              </button>
            </div>

            {editingFn.fn === 'math_multiply' && (
              <div>
                <label className="block font-semibold mb-1">Multiplier</label>
                <input
                  type="number"
                  step="any"
                  value={editingFn.params?.multiplier ?? 1}
                  onChange={(e) =>
                    onChange({
                      ...cfg,
                      functions: cfg.functions.map((f: any) =>
                        f.id === editingFn.id
                          ? { ...f, params: { ...f.params, multiplier: Number(e.target.value) } }
                          : f
                      ),
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded"
                />
              </div>
            )}

            {editingFn.fn === 'concat' && (
              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Left static prefix (optional)"
                  value={editingFn.params?.leftValue || ''}
                  onChange={(e) =>
                    onChange({
                      ...cfg,
                      functions: cfg.functions.map((f: any) =>
                        f.id === editingFn.id ? { ...f, params: { ...f.params, leftValue: e.target.value } } : f
                      ),
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded"
                />
                <input
                  type="text"
                  placeholder="Delimiter"
                  value={editingFn.params?.delimiter || ''}
                  onChange={(e) =>
                    onChange({
                      ...cfg,
                      functions: cfg.functions.map((f: any) =>
                        f.id === editingFn.id ? { ...f, params: { ...f.params, delimiter: e.target.value } } : f
                      ),
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded"
                />
                <input
                  type="text"
                  placeholder="Right static suffix or source path"
                  value={editingFn.params?.rightValue || ''}
                  onChange={(e) =>
                    onChange({
                      ...cfg,
                      functions: cfg.functions.map((f: any) =>
                        f.id === editingFn.id ? { ...f, params: { ...f.params, rightValue: e.target.value } } : f
                      ),
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded"
                />
              </div>
            )}

            {editingFn.fn === 'cross_ref_lookup' && (
              <select
                value={editingFn.params?.crossReferenceId || ''}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    functions: cfg.functions.map((f: any) =>
                      f.id === editingFn.id
                        ? { ...f, params: { ...f.params, crossReferenceId: e.target.value } }
                        : f
                    ),
                  })
                }
                className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded"
              >
                <option value="">-- Select Cross Reference Table --</option>
                {xrefs.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </select>
            )}

            {editingFn.fn === 'custom_js' && (
              <textarea
                rows={4}
                value={editingFn.params?.script || 'return String(input || "").trim();'}
                onChange={(e) =>
                  onChange({
                    ...cfg,
                    functions: cfg.functions.map((f: any) =>
                      f.id === editingFn.id ? { ...f, params: { ...f.params, script: e.target.value } } : f
                    ),
                  })
                }
                className="w-full p-2 border border-[#D8D3C8] rounded font-mono"
              />
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setEditingFnId(null)}
                className="px-4 py-1.5 bg-[#2B5B84] text-white rounded font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
