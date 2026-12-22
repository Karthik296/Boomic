import React, { useState } from 'react';
import { Plus, Trash2, Wand2, ArrowRight, Play, Globe } from 'lucide-react';
import { api } from '../api/client';
import type { ComponentItem, Organization } from '../types';

interface EditorProps {
  component: ComponentItem;
  allComponents: ComponentItem[];
  organization: Organization | null;
  onChange: (nextConfig: any) => void;
}

function flattenProfileFields(fields: any[] = [], prefix = ''): Array<{ path: string; type: string }> {
  const out: Array<{ path: string; type: string }> = [];
  for (const f of fields) {
    const p = prefix ? `${prefix}.${f.name}` : f.name;
    out.push({ path: p, type: f.dataType || 'string' });
    if (Array.isArray(f.children) && f.children.length > 0) {
      out.push(...flattenProfileFields(f.children, p));
    }
  }
  return out;
}

export const ConnectionEditor: React.FC<EditorProps> = ({ component, onChange }) => {
  const cfg = component.config || {};
  const set = (patch: Record<string, any>) => onChange({ ...cfg, ...patch });

  return (
    <div className="p-6 max-w-3xl space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-800 border-b pb-2">Connection Configuration</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Connector Type</label>
            <select
              value={cfg.connectorKind || 'http_rest'}
              onChange={(e) => set({ connectorKind: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="http_rest">HTTP / REST Client</option>
              <option value="database">Database (SQLite Sandbox / PostgreSQL)</option>
              <option value="disk">Disk / Local File Storage</option>
              <option value="salesforce_mock">Salesforce / ERP Connector</option>
              <option value="email">Email (SMTP)</option>
            </select>
          </div>
          {(cfg.connectorKind === 'http_rest' || cfg.connectorKind === 'salesforce_mock' || !cfg.connectorKind) && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Base URL</label>
              <input
                type="text"
                value={cfg.baseUrl || ''}
                onChange={(e) => set({ baseUrl: e.target.value })}
                placeholder="https://api.example.com/v1"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          )}
        </div>

        {(cfg.connectorKind === 'http_rest' || cfg.connectorKind === 'salesforce_mock' || !cfg.connectorKind) && (
          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Authentication Type</label>
              <select
                value={cfg.authType || 'none'}
                onChange={(e) => set({ authType: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="none">None</option>
                <option value="bearer">Bearer Token</option>
                <option value="api_key">API Key Header</option>
                <option value="basic">Basic Auth</option>
              </select>
            </div>
            {cfg.authType === 'bearer' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bearer Token (Encrypted)</label>
                <input
                  type="password"
                  value={cfg.token || ''}
                  onChange={(e) => set({ token: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            )}
            {cfg.authType === 'api_key' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Header Name</label>
                  <input
                    type="text"
                    value={cfg.authHeader || 'X-API-Key'}
                    onChange={(e) => set({ authHeader: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">API Key Value</label>
                  <input
                    type="password"
                    value={cfg.token || ''}
                    onChange={(e) => set({ token: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </>
            )}
            {cfg.authType === 'basic' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    value={cfg.username || ''}
                    onChange={(e) => set({ username: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    value={cfg.password || ''}
                    onChange={(e) => set({ password: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                  />
                </div>
              </>
            )}
          </div>
        )}

        {cfg.connectorKind === 'database' && (
          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Database Driver</label>
              <select
                value={cfg.dbType || 'sqlite_memory'}
                onChange={(e) => set({ dbType: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              >
                <option value="sqlite_memory">Org Sandbox SQLite (customers, orders, erp_invoices)</option>
                <option value="postgres">External PostgreSQL</option>
              </select>
            </div>
            {cfg.dbType === 'postgres' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Connection String</label>
                <input
                  type="password"
                  value={cfg.connectionString || ''}
                  onChange={(e) => set({ connectionString: e.target.value })}
                  placeholder="postgres://user:pass@host:5432/db"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            )}
          </div>
        )}

        {cfg.connectorKind === 'disk' && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Relative Org Directory Path
            </label>
            <input
              type="text"
              value={cfg.directoryPath || ''}
              onChange={(e) => set({ directoryPath: e.target.value })}
              placeholder="e.g. inbound/orders"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
        )}
      </div>
    </div>
  );
};

export const OperationEditor: React.FC<EditorProps> = ({ component, allComponents, onChange }) => {
  const cfg = component.config || {};
  const set = (patch: Record<string, any>) => onChange({ ...cfg, ...patch });
  const profiles = allComponents.filter((c) => c.type === 'profile');

  return (
    <div className="p-6 max-w-3xl space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <h3 className="text-sm font-bold text-slate-800 border-b pb-2">Connector Operation</h3>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Connector Type</label>
            <select
              value={cfg.connectorKind || 'http_rest'}
              onChange={(e) => set({ connectorKind: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="http_rest">HTTP / REST</option>
              <option value="database">Database SQL</option>
              <option value="disk">Disk File</option>
              <option value="salesforce_mock">Salesforce / ERP</option>
              <option value="email">Email</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Action</label>
            <select
              value={cfg.action || 'GET'}
              onChange={(e) => set({ action: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
              <option value="QUERY">QUERY</option>
              <option value="READ">READ</option>
              <option value="WRITE">WRITE</option>
              <option value="SEND">SEND</option>
            </select>
          </div>
        </div>

        {cfg.connectorKind === 'database' ? (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">SQL Query / Statement</label>
            <textarea
              rows={4}
              value={cfg.querySql || ''}
              onChange={(e) => set({ querySql: e.target.value })}
              placeholder="SELECT * FROM orders WHERE status = 'APPROVED'"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
            />
          </div>
        ) : cfg.connectorKind === 'disk' ? (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">File Pattern (READ)</label>
              <input
                type="text"
                value={cfg.filePattern || '*.json'}
                onChange={(e) => set({ filePattern: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Output File Name (WRITE)</label>
              <input
                type="text"
                value={cfg.fileName || '{{data.id}}.json'}
                onChange={(e) => set({ fileName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Resource Path / Object / Recipient
            </label>
            <input
              type="text"
              value={cfg.resourcePath || ''}
              onChange={(e) => set({ resourcePath: e.target.value })}
              placeholder="/users or Order"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Request Profile</label>
            <select
              value={cfg.requestProfileId || ''}
              onChange={(e) => set({ requestProfileId: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">-- Unstructured / None --</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Response Profile</label>
            <select
              value={cfg.responseProfileId || ''}
              onChange={(e) => set({ responseProfileId: e.target.value })}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            >
              <option value="">-- Unstructured / None --</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ProfileEditor: React.FC<EditorProps> = ({ component, onChange }) => {
  const cfg = component.config || { format: 'JSON', fields: [] };
  const [sample, setSample] = useState('');
  const [inferErr, setInferErr] = useState('');

  const handleInfer = async () => {
    setInferErr('');
    try {
      const res = await api<{ fields: any[] }>('/api/profiles/infer', {
        method: 'POST',
        body: JSON.stringify({ format: cfg.format || 'JSON', sample, delimiter: cfg.delimiter || ',' }),
      });
      onChange({ ...cfg, fields: res.fields });
    } catch (err: any) {
      setInferErr(err.message);
    }
  };

  const fields = cfg.fields || [];

  return (
    <div className="p-6 max-w-4xl space-y-5">
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-sm font-bold text-slate-800">Data Profile Schema</h3>
          <select
            value={cfg.format || 'JSON'}
            onChange={(e) => onChange({ ...cfg, format: e.target.value })}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
          >
            <option value="JSON">JSON Profile</option>
            <option value="XML">XML Profile</option>
            <option value="FLAT_FILE">Flat File (CSV) Profile</option>
            <option value="DATABASE">Database Profile</option>
          </select>
        </div>

        <div className="bg-indigo-50/60 border border-indigo-200 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-800 flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5" /> Import Profile from Sample JSON / CSV
            </span>
            <button
              type="button"
              onClick={handleInfer}
              className="px-3 py-1 bg-indigo-600 text-white text-xs font-semibold rounded-md hover:bg-indigo-700"
            >
              Auto-Infer Fields
            </button>
          </div>
          <textarea
            rows={3}
            value={sample}
            onChange={(e) => setSample(e.target.value)}
            placeholder='Paste sample JSON e.g. {"id":"101","customer":{"name":"Acme"},"amount":500} or CSV headers+row'
            className="w-full p-2 border border-indigo-200 rounded bg-white text-xs font-mono"
          />
          {inferErr && <div className="text-xs text-red-600">{inferErr}</div>}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-600 uppercase">Elements ({fields.length})</span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...cfg,
                  fields: [...fields, { id: `field_${fields.length + 1}`, name: `field_${fields.length + 1}`, dataType: 'string' }],
                })
              }
              className="text-xs font-semibold text-indigo-600 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Element
            </button>
          </div>
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
            {fields.map((f: any, idx: number) => (
              <div key={idx} className="flex items-center gap-3 px-3 py-2 text-xs">
                <input
                  type="text"
                  value={f.name}
                  onChange={(e) => {
                    const next = [...fields];
                    next[idx] = { ...f, id: e.target.value, name: e.target.value };
                    onChange({ ...cfg, fields: next });
                  }}
                  className="flex-1 px-2 py-1 border border-slate-200 rounded font-mono"
                />
                <select
                  value={f.dataType || 'string'}
                  onChange={(e) => {
                    const next = [...fields];
                    next[idx] = { ...f, dataType: e.target.value };
                    onChange({ ...cfg, fields: next });
                  }}
                  className="px-2 py-1 border border-slate-200 rounded"
                >
                  <option value="string">Character (string)</option>
                  <option value="number">Number</option>
                  <option value="boolean">Boolean</option>
                  <option value="date">Date/Time</option>
                  <option value="object">Object</option>
                  <option value="array">Array</option>
                </select>
                <button
                  type="button"
                  onClick={() => onChange({ ...cfg, fields: fields.filter((_: any, i: number) => i !== idx) })}
                  className="p-1 text-red-500 hover:bg-red-50 rounded"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export const MapEditor: React.FC<EditorProps> = ({ component, allComponents, onChange }) => {
  const cfg = component.config || { sourceProfileId: '', targetProfileId: '', functions: [], mappings: [] };
  const profiles = allComponents.filter((c) => c.type === 'profile');
  const xrefs = allComponents.filter((c) => c.type === 'cross_reference');

  const srcProf = profiles.find((p) => p.id === cfg.sourceProfileId);
  const tgtProf = profiles.find((p) => p.id === cfg.targetProfileId);
  const srcFields = flattenProfileFields(srcProf?.config?.fields || []);
  const tgtFields = flattenProfileFields(tgtProf?.config?.fields || []);

  const [selectedSrc, setSelectedSrc] = useState<string>('');

  const addDirectMapping = (targetPath: string) => {
    if (!selectedSrc) return;
    const withoutTarget = (cfg.mappings || []).filter((m: any) => m.targetPath !== targetPath);
    onChange({
      ...cfg,
      mappings: [...withoutTarget, { id: `m-${Date.now()}`, sourcePath: selectedSrc, targetPath }],
    });
    setSelectedSrc('');
  };

  const addFunction = () => {
    const fnId = `fn-${Date.now()}`;
    onChange({
      ...cfg,
      functions: [
        ...(cfg.functions || []),
        { id: fnId, fn: 'uppercase', label: 'Uppercase', params: { sourcePath: srcFields[0]?.path || '' } },
      ],
    });
  };

  return (
    <div className="p-5 space-y-4 h-full overflow-y-auto">
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-2 gap-4 shadow-sm">
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Source Profile</label>
          <select
            value={cfg.sourceProfileId || ''}
            onChange={(e) => onChange({ ...cfg, sourceProfileId: e.target.value })}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">-- Choose Source Profile --</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.config?.format})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-bold text-slate-600 mb-1">Target Profile</label>
          <select
            value={cfg.targetProfileId || ''}
            onChange={(e) => onChange({ ...cfg, targetProfileId: e.target.value })}
            className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-sm"
          >
            <option value="">-- Choose Target Profile --</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({p.config?.format})</option>
            ))}
          </select>
        </div>
      </div>

      {/* 3-Column Boomi Map Canvas */}
      <div className="grid grid-cols-12 gap-4">
        {/* Source Fields */}
        <div className="col-span-4 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold uppercase text-slate-500 mb-2">
            Source Fields (Click to select)
          </div>
          <div className="space-y-1">
            {srcFields.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => setSelectedSrc(f.path)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs border transition ${
                  selectedSrc === f.path
                    ? 'bg-indigo-50 border-indigo-500 text-indigo-800 font-bold'
                    : 'bg-slate-50 border-slate-200 hover:border-indigo-300'
                }`}
              >
                <span className="font-mono">{f.path}</span>
                <span className="text-[10px] text-slate-400">{f.type}</span>
              </button>
            ))}
            {srcFields.length === 0 && (
              <div className="text-xs text-slate-400 italic">Select a Source Profile above</div>
            )}
          </div>
        </div>

        {/* Center Functions & Active Mappings */}
        <div className="col-span-4 bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-purple-700">Map Functions</span>
            <button
              type="button"
              onClick={addFunction}
              className="text-xs font-semibold text-purple-700 hover:underline flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Function
            </button>
          </div>
          <div className="space-y-2">
            {(cfg.functions || []).map((fn: any, idx: number) => (
              <div key={fn.id} className="p-2.5 rounded-lg bg-purple-50/70 border border-purple-200 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={fn.fn}
                    onChange={(e) => {
                      const next = [...cfg.functions];
                      next[idx] = { ...fn, fn: e.target.value, label: e.target.value };
                      onChange({ ...cfg, functions: next });
                    }}
                    className="px-2 py-1 border rounded bg-white font-semibold"
                  >
                    <option value="trim">Trim</option>
                    <option value="uppercase">Upper Case</option>
                    <option value="lowercase">Lower Case</option>
                    <option value="concat">String Concat</option>
                    <option value="math_multiply">Math Multiply</option>
                    <option value="math_add">Math Add</option>
                    <option value="date_format">Date Format</option>
                    <option value="cross_ref_lookup">Cross Ref Lookup</option>
                    <option value="default_value">Default Value</option>
                    <option value="custom_js">Custom Scripting</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...cfg,
                        functions: cfg.functions.filter((_: any, i: number) => i !== idx),
                      })
                    }
                    className="text-red-500 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Source field path (e.g. amount)"
                  value={fn.params?.sourcePath || fn.params?.leftPath || ''}
                  onChange={(e) => {
                    const next = [...cfg.functions];
                    next[idx] = {
                      ...fn,
                      params: { ...fn.params, sourcePath: e.target.value, leftPath: e.target.value },
                    };
                    onChange({ ...cfg, functions: next });
                  }}
                  className="w-full px-2 py-1 border rounded bg-white font-mono"
                />
                {fn.fn === 'cross_ref_lookup' && (
                  <select
                    value={fn.params?.crossReferenceId || ''}
                    onChange={(e) => {
                      const next = [...cfg.functions];
                      next[idx] = { ...fn, params: { ...fn.params, crossReferenceId: e.target.value } };
                      onChange({ ...cfg, functions: next });
                    }}
                    className="w-full px-2 py-1 border rounded bg-white"
                  >
                    <option value="">-- Select Cross Ref Table --</option>
                    {xrefs.map((x) => (
                      <option key={x.id} value={x.id}>{x.name}</option>
                    ))}
                  </select>
                )}
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-200">
            <div className="text-xs font-bold uppercase text-slate-500 mb-2">
              Active Mappings ({(cfg.mappings || []).length})
            </div>
            <div className="space-y-1.5">
              {(cfg.mappings || []).map((m: any, idx: number) => (
                <div
                  key={m.id || idx}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-slate-50 border border-slate-200 text-xs"
                >
                  <span className="font-mono text-indigo-700 truncate">
                    {m.functionId ? `fn:${m.functionId}` : m.sourcePath || `"${m.defaultValue}"`}
                  </span>
                  <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="font-mono text-emerald-700 truncate">{m.targetPath}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...cfg,
                        mappings: cfg.mappings.filter((_: any, i: number) => i !== idx),
                      })
                    }
                    className="text-red-500"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Target Fields */}
        <div className="col-span-4 bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs font-bold uppercase text-slate-500 mb-2">
            Target Fields {selectedSrc ? `(Click target to map "${selectedSrc}")` : ''}
          </div>
          <div className="space-y-1">
            {tgtFields.map((f) => {
              const existing = (cfg.mappings || []).find((m: any) => m.targetPath === f.path);
              return (
                <div key={f.path} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => addDirectMapping(f.path)}
                    className={`flex-1 flex items-center justify-between px-2.5 py-1.5 rounded text-xs border transition ${
                      existing
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                        : selectedSrc
                        ? 'bg-amber-50 border-amber-300 hover:bg-amber-100'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <span className="font-mono">{f.path}</span>
                    <span className="text-[10px] text-slate-500">
                      {existing ? `<= ${existing.sourcePath || existing.functionId || 'default'}` : f.type}
                    </span>
                  </button>
                  <select
                    title="Bind function to target"
                    value={existing?.functionId || ''}
                    onChange={(e) => {
                      const fnId = e.target.value;
                      if (!fnId) return;
                      const rest = (cfg.mappings || []).filter((m: any) => m.targetPath !== f.path);
                      onChange({
                        ...cfg,
                        mappings: [...rest, { id: `m-${Date.now()}`, targetPath: f.path, functionId: fnId }],
                      });
                    }}
                    className="w-20 px-1 py-1 border border-slate-200 rounded text-[10px]"
                  >
                    <option value="">fn...</option>
                    {(cfg.functions || []).map((fn: any) => (
                      <option key={fn.id} value={fn.id}>{fn.label || fn.fn}</option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export const CrossReferenceEditor: React.FC<EditorProps> = ({ component, onChange }) => {
  const cfg = component.config || { columns: ['Input', 'Output'], rows: [['', '']] };
  const cols: string[] = cfg.columns || ['Input', 'Output'];
  const rows: string[][] = cfg.rows || [];

  return (
    <div className="p-6 max-w-4xl space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800">Cross Reference Table</h3>
          <button
            type="button"
            onClick={() => onChange({ ...cfg, rows: [...rows, cols.map(() => '')] })}
            className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Row
          </button>
        </div>
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {cols.map((col, ci) => (
                  <th key={ci} className="p-2 text-left">
                    <input
                      type="text"
                      value={col}
                      onChange={(e) => {
                        const nextCols = [...cols];
                        nextCols[ci] = e.target.value;
                        onChange({ ...cfg, columns: nextCols });
                      }}
                      className="font-bold text-slate-700 bg-transparent border-b border-dashed border-slate-300 w-full outline-none"
                    />
                  </th>
                ))}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {cols.map((_, ci) => (
                    <td key={ci} className="p-1.5">
                      <input
                        type="text"
                        value={row[ci] ?? ''}
                        onChange={(e) => {
                          const nextRows = rows.map((r, rIdx) =>
                            rIdx === ri ? r.map((v, cIdx) => (cIdx === ci ? e.target.value : v)) : r
                          );
                          onChange({ ...cfg, rows: nextRows });
                        }}
                        className="w-full px-2 py-1 border border-slate-200 rounded"
                      />
                    </td>
                  ))}
                  <td className="p-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => onChange({ ...cfg, rows: rows.filter((_, i) => i !== ri) })}
                      className="text-red-500 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const ProcessPropertyEditor: React.FC<EditorProps> = ({ component, onChange }) => {
  const cfg = component.config || { properties: [] };
  const propsList: any[] = cfg.properties || [];

  return (
    <div className="p-6 max-w-4xl">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800">Process Properties</h3>
          <button
            type="button"
            onClick={() =>
              onChange({
                ...cfg,
                properties: [
                  ...propsList,
                  { key: `PROP_${propsList.length + 1}`, label: 'New Property', dataType: 'string', defaultValue: '' },
                ],
              })
            }
            className="px-3 py-1.5 bg-indigo-600 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Property
          </button>
        </div>
        <div className="space-y-2">
          {propsList.map((p, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center p-2 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <input
                className="col-span-3 px-2 py-1 border rounded font-mono"
                placeholder="Key"
                value={p.key}
                onChange={(e) => {
                  const next = [...propsList];
                  next[idx] = { ...p, key: e.target.value };
                  onChange({ ...cfg, properties: next });
                }}
              />
              <input
                className="col-span-3 px-2 py-1 border rounded"
                placeholder="Label"
                value={p.label}
                onChange={(e) => {
                  const next = [...propsList];
                  next[idx] = { ...p, label: e.target.value };
                  onChange({ ...cfg, properties: next });
                }}
              />
              <select
                className="col-span-2 px-2 py-1 border rounded"
                value={p.dataType || 'string'}
                onChange={(e) => {
                  const next = [...propsList];
                  next[idx] = { ...p, dataType: e.target.value };
                  onChange({ ...cfg, properties: next });
                }}
              >
                <option value="string">String</option>
                <option value="number">Number</option>
                <option value="boolean">Boolean</option>
                <option value="password">Encrypted</option>
              </select>
              <input
                className="col-span-3 px-2 py-1 border rounded"
                placeholder="Default Value"
                type={p.dataType === 'password' ? 'password' : 'text'}
                value={p.defaultValue || ''}
                onChange={(e) => {
                  const next = [...propsList];
                  next[idx] = { ...p, defaultValue: e.target.value };
                  onChange({ ...cfg, properties: next });
                }}
              />
              <button
                type="button"
                onClick={() => onChange({ ...cfg, properties: propsList.filter((_, i) => i !== idx) })}
                className="col-span-1 text-red-500 flex justify-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ApiServiceEditor: React.FC<EditorProps> = ({
  component,
  allComponents,
  organization,
  onChange,
}) => {
  const cfg = component.config || { title: component.name, version: '1.0.0', basePath: '/api/v1', endpoints: [] };
  const processes = allComponents.filter((c) => c.type === 'process');
  const [testResult, setTestResult] = useState<string>('');
  const [testBody, setTestBody] = useState('{"order_number":"PO-888","customer_id":"cust-100","amount":3500}');

  const testGateway = async (ep: any) => {
    setTestResult('Calling live API Gateway...');
    try {
      const slug = organization?.slug || 'acme-enterprise';
      const base = (cfg.basePath || '').replace(/\/+$/, '');
      const path = `${base}${ep.path.startsWith('/') ? '' : '/'}${ep.path}`;
      const url = `/gateway/${slug}${path}`;
      const res = await fetch(url, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.method === 'GET' ? undefined : testBody,
      });
      const text = await res.text();
      setTestResult(`HTTP ${res.status}\n${text}`);
    } catch (err: any) {
      setTestResult(`Error: ${err.message}`);
    }
  };

  return (
    <div className="p-6 max-w-4xl space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b pb-2">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Globe className="w-4 h-4 text-indigo-600" /> Published API Service Component
          </h3>
          <span className="text-xs text-slate-500 font-mono">
            Gateway Base: /gateway/{organization?.slug}{cfg.basePath}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">API Title</label>
            <input
              type="text"
              value={cfg.title || ''}
              onChange={(e) => onChange({ ...cfg, title: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Version</label>
            <input
              type="text"
              value={cfg.version || '1.0.0'}
              onChange={(e) => onChange({ ...cfg, version: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Base Path</label>
            <input
              type="text"
              value={cfg.basePath || '/v1'}
              onChange={(e) => onChange({ ...cfg, basePath: e.target.value })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">REST Endpoints</span>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...cfg,
                  endpoints: [
                    ...(cfg.endpoints || []),
                    { id: `ep-${Date.now()}`, method: 'POST', path: '/items', processId: '', requireAuth: false },
                  ],
                })
              }
              className="text-xs font-semibold text-indigo-600 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Endpoint
            </button>
          </div>
          {(cfg.endpoints || []).map((ep: any, idx: number) => (
            <div key={ep.id || idx} className="grid grid-cols-12 gap-2 items-center p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs">
              <select
                value={ep.method}
                onChange={(e) => {
                  const next = [...cfg.endpoints];
                  next[idx] = { ...ep, method: e.target.value };
                  onChange({ ...cfg, endpoints: next });
                }}
                className="col-span-2 px-2 py-1 border rounded font-bold bg-white"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="DELETE">DELETE</option>
              </select>
              <input
                value={ep.path}
                onChange={(e) => {
                  const next = [...cfg.endpoints];
                  next[idx] = { ...ep, path: e.target.value };
                  onChange({ ...cfg, endpoints: next });
                }}
                className="col-span-3 px-2 py-1 border rounded font-mono bg-white"
                placeholder="/transform"
              />
              <select
                value={ep.processId}
                onChange={(e) => {
                  const next = [...cfg.endpoints];
                  next[idx] = { ...ep, processId: e.target.value };
                  onChange({ ...cfg, endpoints: next });
                }}
                className="col-span-4 px-2 py-1 border rounded bg-white"
              >
                <option value="">-- Linked Process --</option>
                {processes.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
              <label className="col-span-2 flex items-center gap-1 text-[11px]">
                <input
                  type="checkbox"
                  checked={!!ep.requireAuth}
                  onChange={(e) => {
                    const next = [...cfg.endpoints];
                    next[idx] = { ...ep, requireAuth: e.target.checked };
                    onChange({ ...cfg, endpoints: next });
                  }}
                />
                API Key
              </label>
              <button
                type="button"
                onClick={() => testGateway(ep)}
                title="Test Live Deployed Gateway"
                className="col-span-1 p-1.5 bg-emerald-600 text-white rounded flex justify-center hover:bg-emerald-700"
              >
                <Play className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-2">
          <label className="block text-xs font-semibold text-slate-700">Live Gateway Test Payload (JSON)</label>
          <textarea
            rows={2}
            value={testBody}
            onChange={(e) => setTestBody(e.target.value)}
            className="w-full p-2 border border-slate-300 rounded text-xs font-mono"
          />
          {testResult && (
            <pre className="p-3 bg-slate-900 text-emerald-300 rounded-lg text-xs overflow-x-auto">
              {testResult}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
};
