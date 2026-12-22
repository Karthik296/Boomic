import React, { useState } from 'react';
import { X, Plus, Trash2, ArrowUp, ArrowDown, Unlink, Pencil } from 'lucide-react';
import type { ComponentItem, ComponentType, ShapeType } from '../types';

interface Props {
  nodeId: string;
  shapeType: ShapeType;
  label: string;
  config: Record<string, any>;
  components: ComponentItem[];
  onSave: (label: string, config: Record<string, any>) => void;
  onDisconnect: () => void;
  onDelete: () => void;
  onClose: () => void;
  onOpenComponent: (compId: string) => void;
  onCreateComponent: (type: ComponentType, defaultName: string, extraConfig?: any) => Promise<ComponentItem | null>;
}

const VALUE_SOURCES = [
  { value: 'profile_element', label: 'Profile Element (JSON/CSV Path)' },
  { value: 'document_property', label: 'Dynamic Document Property (DDP)' },
  { value: 'process_property', label: 'Dynamic Process Property (DPP)' },
  { value: 'static', label: 'Static Value' },
  { value: 'current_date', label: 'Current Date/Time' },
  { value: 'uuid', label: 'Unique Value (UUID)' },
];

export const ShapeConfigDialog: React.FC<Props> = ({
  shapeType,
  label: initialLabel,
  config: initialConfig,
  components,
  onSave,
  onDisconnect,
  onDelete,
  onClose,
  onOpenComponent,
  onCreateComponent,
}) => {
  const [label, setLabel] = useState(initialLabel);
  const [cfg, setCfg] = useState<Record<string, any>>(() => structuredClone(initialConfig || {}));
  const [tab, setTab] = useState<string>('general');
  const [selectedPropIdx, setSelectedPropIdx] = useState<number>(0);

  const connections = components.filter((c) => c.type === 'connection');
  const operations = components.filter((c) => c.type === 'operation');
  const maps = components.filter((c) => c.type === 'map');
  const profiles = components.filter((c) => c.type === 'profile');
  const subProcesses = components.filter((c) => c.type === 'process');
  const procProps = components.filter((c) => c.type === 'process_property');

  const patchCfg = (patch: Record<string, any>) => setCfg((prev) => ({ ...prev, ...patch }));

  const selectedConn = connections.find((c) => c.id === cfg.connectionId);
  const selectedOp = operations.find((o) => o.id === cfg.operationId);
  const selectedMap = maps.find((m) => m.id === cfg.mapId);
  const mapSrcProf = profiles.find((p) => p.id === selectedMap?.config?.sourceProfileId);
  const mapTgtProf = profiles.find((p) => p.id === selectedMap?.config?.targetProfileId);

  const renderVariablesTable = (fieldKey = 'variables') => {
    const vars: Array<{ type: string; value: string }> = cfg[fieldKey] || [];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#334155]">
            Variables ({'{1}'}, {'{2}'}, ...)
          </span>
          <button
            type="button"
            onClick={() => patchCfg({ [fieldKey]: [...vars, { type: 'profile_element', value: '' }] })}
            className="text-xs font-medium text-[#2B5B84] hover:underline flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Variable
          </button>
        </div>
        {vars.length === 0 ? (
          <div className="text-[11px] text-[#78716C] bg-[#FAF8F4] border border-[#E4E0D8] rounded p-2.5">
            No positional variables defined. You can use {'{1}'}, {'{2}'} or {'{{data.field}}'} in the message.
          </div>
        ) : (
          <div className="space-y-1.5">
            {vars.map((v, idx) => (
              <div key={idx} className="flex items-center gap-2 bg-[#FAF8F4] p-2 rounded border border-[#E4E0D8]">
                <span className="text-[11px] font-mono font-bold text-[#2B5B84] w-7">{`{${idx + 1}}`}</span>
                <select
                  value={v.type || 'profile_element'}
                  onChange={(e) => {
                    const next = [...vars];
                    next[idx] = { ...v, type: e.target.value };
                    patchCfg({ [fieldKey]: next });
                  }}
                  className="px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                >
                  {VALUE_SOURCES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={v.value || ''}
                  placeholder="Field path / key / static value"
                  onChange={(e) => {
                    const next = [...vars];
                    next[idx] = { ...v, value: e.target.value };
                    patchCfg({ [fieldKey]: next });
                  }}
                  className="flex-1 px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => patchCfg({ [fieldKey]: vars.filter((_, i) => i !== idx) })}
                  className="text-[#9B2C2C] p-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const renderKeyValueList = (
    fieldKey: string,
    title: string,
    namePlaceholder: string
  ) => {
    const list: Array<{ name: string; type: string; value: string }> = cfg[fieldKey] || [];
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[#334155]">{title}</span>
          <button
            type="button"
            onClick={() => patchCfg({ [fieldKey]: [...list, { name: '', type: 'static', value: '' }] })}
            className="text-xs font-medium text-[#2B5B84] hover:underline flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>
        {list.length === 0 ? (
          <div className="text-xs text-[#78716C] bg-[#FAF8F4] border border-[#E4E0D8] rounded p-3">
            No items configured. Click "+ Add" to bind dynamic inputs.
          </div>
        ) : (
          <div className="space-y-2">
            {list.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-[#FAF8F4] p-2 rounded border border-[#E4E0D8]">
                <input
                  type="text"
                  value={item.name}
                  placeholder={namePlaceholder}
                  onChange={(e) => {
                    const next = [...list];
                    next[idx] = { ...item, name: e.target.value };
                    patchCfg({ [fieldKey]: next });
                  }}
                  className="col-span-4 px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white font-mono"
                />
                <select
                  value={item.type || 'static'}
                  onChange={(e) => {
                    const next = [...list];
                    next[idx] = { ...item, type: e.target.value };
                    patchCfg({ [fieldKey]: next });
                  }}
                  className="col-span-4 px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                >
                  {VALUE_SOURCES.map((s) => (
                    <option key={s.value} value={s.value}>{s.label}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={item.value || ''}
                  placeholder="Value / Path"
                  onChange={(e) => {
                    const next = [...list];
                    next[idx] = { ...item, value: e.target.value };
                    patchCfg({ [fieldKey]: next });
                  }}
                  className="col-span-3 px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => patchCfg({ [fieldKey]: list.filter((_, i) => i !== idx) })}
                  className="col-span-1 text-[#9B2C2C] flex justify-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const titleLabel =
    shapeType === 'set_properties'
      ? 'Set Properties'
      : shapeType === 'data_process'
      ? 'Data Process'
      : shapeType === 'try_catch'
      ? 'Try/Catch'
      : shapeType === 'process_call'
      ? 'Process Call'
      : shapeType === 'return_documents'
      ? 'Return Documents'
      : shapeType.charAt(0).toUpperCase() + shapeType.slice(1);

  return (
    <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
      <div className="bg-white border border-[#D8D3C8] rounded-lg shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Boomi Shape Dialog Header */}
        <div className="px-5 py-3 bg-[#FAF8F4] border-b border-[#E4E0D8] flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider font-semibold text-[#64748B]">
              {titleLabel} Shape
            </div>
            <div className="text-sm font-bold text-[#1E293B]">{label || titleLabel}</div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-[#64748B] hover:text-[#1E293B] rounded">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Display Name */}
          <div>
            <label className="block text-xs font-semibold text-[#334155] mb-1">Display Name</label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full px-3 py-1.5 border border-[#D8D3C8] rounded text-xs focus:border-[#2B5B84] outline-none"
            />
          </div>

          {/* 1. START SHAPE */}
          {shapeType === 'start' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1.5">Type</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'connector', title: 'Connector', desc: 'Fetch from HTTP, DB, Disk, CRM' },
                    { id: 'data_passthrough', title: 'Data Passthrough', desc: 'Receive Webhook / API / Sub-Process docs' },
                    { id: 'no_data', title: 'No Data', desc: 'Trigger 1 empty document' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => patchCfg({ startMode: opt.id })}
                      className={`p-3 rounded border text-left transition ${
                        (cfg.startMode || 'no_data') === opt.id
                          ? 'bg-[#FAF8F4] border-[#2B5B84] ring-1 ring-[#2B5B84]'
                          : 'bg-white border-[#E4E0D8] hover:bg-[#FAF8F4]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#1E293B]">{opt.title}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {cfg.startMode === 'connector' && (
                <div className="space-y-4 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Connector</label>
                      <select
                        value={cfg.connectorKind || 'http_rest'}
                        onChange={(e) => patchCfg({ connectorKind: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                      >
                        <option value="http_rest">HTTP / REST Client</option>
                        <option value="database">Database</option>
                        <option value="disk">Disk</option>
                        <option value="salesforce_mock">Salesforce / CRM</option>
                        <option value="email">Mail</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Action</label>
                      <select
                        value={cfg.action || 'GET'}
                        onChange={(e) => patchCfg({ action: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                      >
                        <option value="GET">Get</option>
                        <option value="QUERY">Query</option>
                        <option value="READ">Read</option>
                        <option value="LISTEN">Listen</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Connection</label>
                      <div className="flex items-center gap-1">
                        <select
                          value={cfg.connectionId || ''}
                          onChange={(e) => patchCfg({ connectionId: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                        >
                          <option value="">-- Choose Connection --</option>
                          {connections.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          title="Create New Connection"
                          onClick={async () => {
                            const name = window.prompt('New Connection Name:', 'New Connection');
                            if (!name?.trim()) return;
                            const created = await onCreateComponent('connection', name.trim(), {
                              connectorKind: cfg.connectorKind || 'http_rest',
                            });
                            if (created) patchCfg({ connectionId: created.id });
                          }}
                          className="p-1.5 border border-[#D8D3C8] bg-white hover:bg-[#EFECE4] rounded text-[#2D6A4F]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {cfg.connectionId && (
                          <button
                            type="button"
                            title="Edit Connection in New Tab"
                            onClick={() => {
                              onSave(label, cfg);
                              onOpenComponent(cfg.connectionId);
                            }}
                            className="p-1.5 border border-[#D8D3C8] bg-white hover:bg-[#EFECE4] rounded text-[#2B5B84]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Operation</label>
                      <div className="flex items-center gap-1">
                        <select
                          value={cfg.operationId || ''}
                          onChange={(e) => patchCfg({ operationId: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                        >
                          <option value="">-- Choose Operation --</option>
                          {operations.map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          title="Create New Operation"
                          onClick={async () => {
                            const name = window.prompt('New Operation Name:', 'New Operation');
                            if (!name?.trim()) return;
                            const created = await onCreateComponent('operation', name.trim(), {
                              connectorKind: cfg.connectorKind || 'http_rest',
                              action: cfg.action || 'GET',
                            });
                            if (created) patchCfg({ operationId: created.id });
                          }}
                          className="p-1.5 border border-[#D8D3C8] bg-white hover:bg-[#EFECE4] rounded text-[#2D6A4F]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {cfg.operationId && (
                          <button
                            type="button"
                            title="Edit Operation in New Tab"
                            onClick={() => {
                              onSave(label, cfg);
                              onOpenComponent(cfg.operationId);
                            }}
                            className="p-1.5 border border-[#D8D3C8] bg-white hover:bg-[#EFECE4] rounded text-[#2B5B84]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {renderKeyValueList('parameters', 'Start Connector Parameters', 'Param Name')}
                </div>
              )}

              {cfg.startMode === 'data_passthrough' && (
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">
                    Sample Input Document (used during Test Mode)
                  </label>
                  <textarea
                    rows={5}
                    value={cfg.sampleInput || ''}
                    onChange={(e) => patchCfg({ sampleInput: e.target.value })}
                    placeholder='{"order_number":"PO-101","amount":2500}'
                    className="w-full p-2.5 border border-[#D8D3C8] rounded text-xs font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Attached Process Property Component
                </label>
                <select
                  value={cfg.processPropertyId || ''}
                  onChange={(e) => patchCfg({ processPropertyId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                >
                  <option value="">-- None --</option>
                  {procProps.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* 2. CONNECTOR SHAPE (Tabbed: General, Parameters, Dynamic Operation Properties, Options) */}
          {shapeType === 'connector' && (
            <div className="space-y-4">
              <div className="flex border-b border-[#E4E0D8] gap-4 text-xs font-medium">
                {[
                  { id: 'general', name: 'General' },
                  { id: 'params', name: 'Parameters' },
                  { id: 'dyn', name: 'Dynamic Operation Properties' },
                  { id: 'options', name: 'Options' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`pb-2 border-b-2 transition ${
                      tab === t.id ? 'border-[#2B5B84] text-[#2B5B84] font-semibold' : 'border-transparent text-[#64748B]'
                    }`}
                  >
                    {t.name}
                  </button>
                ))}
              </div>

              {tab === 'general' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Connector</label>
                      <select
                        value={cfg.connectorKind || 'http_rest'}
                        onChange={(e) => patchCfg({ connectorKind: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                      >
                        <option value="http_rest">HTTP / REST Client</option>
                        <option value="database">Database</option>
                        <option value="disk">Disk</option>
                        <option value="salesforce_mock">Salesforce / CRM</option>
                        <option value="email">Mail</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Action</label>
                      <select
                        value={cfg.action || 'GET'}
                        onChange={(e) => patchCfg({ action: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                      >
                        <option value="GET">Get</option>
                        <option value="POST">Send / Create</option>
                        <option value="PUT">Update</option>
                        <option value="DELETE">Delete</option>
                        <option value="QUERY">Query</option>
                        <option value="READ">Read</option>
                        <option value="WRITE">Write</option>
                        <option value="SEND">Send</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Connection</label>
                      <div className="flex items-center gap-1">
                        <select
                          value={cfg.connectionId || ''}
                          onChange={(e) => patchCfg({ connectionId: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                        >
                          <option value="">-- Choose Connection --</option>
                          {connections.map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          title="Create New Connection"
                          onClick={async () => {
                            const name = window.prompt('New Connection Name:', 'New Connection');
                            if (!name?.trim()) return;
                            const created = await onCreateComponent('connection', name.trim(), {
                              connectorKind: cfg.connectorKind || 'http_rest',
                            });
                            if (created) patchCfg({ connectionId: created.id });
                          }}
                          className="p-1.5 border border-[#D8D3C8] bg-[#FAF8F4] hover:bg-[#EFECE4] rounded text-[#2D6A4F]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {cfg.connectionId && (
                          <button
                            type="button"
                            title="Edit Connection in New Tab"
                            onClick={() => {
                              onSave(label, cfg);
                              onOpenComponent(cfg.connectionId);
                            }}
                            className="p-1.5 border border-[#D8D3C8] bg-[#FAF8F4] hover:bg-[#EFECE4] rounded text-[#2B5B84]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#334155] mb-1">Operation</label>
                      <div className="flex items-center gap-1">
                        <select
                          value={cfg.operationId || ''}
                          onChange={(e) => patchCfg({ operationId: e.target.value })}
                          className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                        >
                          <option value="">-- Choose Operation --</option>
                          {operations.map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          title="Create New Operation"
                          onClick={async () => {
                            const name = window.prompt('New Operation Name:', 'New Operation');
                            if (!name?.trim()) return;
                            const created = await onCreateComponent('operation', name.trim(), {
                              connectorKind: cfg.connectorKind || 'http_rest',
                              action: cfg.action || 'GET',
                            });
                            if (created) patchCfg({ operationId: created.id });
                          }}
                          className="p-1.5 border border-[#D8D3C8] bg-[#FAF8F4] hover:bg-[#EFECE4] rounded text-[#2D6A4F]"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        {cfg.operationId && (
                          <button
                            type="button"
                            title="Edit Operation in New Tab"
                            onClick={() => {
                              onSave(label, cfg);
                              onOpenComponent(cfg.operationId);
                            }}
                            className="p-1.5 border border-[#D8D3C8] bg-[#FAF8F4] hover:bg-[#EFECE4] rounded text-[#2B5B84]"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  {(selectedConn || selectedOp) && (
                    <div className="p-3 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs space-y-1">
                      {selectedConn && (
                        <div>
                          <span className="font-semibold">Connection:</span> {selectedConn.config?.connectorKind}{' '}
                          {selectedConn.config?.baseUrl ? `• ${selectedConn.config.baseUrl}` : ''}
                        </div>
                      )}
                      {selectedOp && (
                        <div>
                          <span className="font-semibold">Operation:</span> {selectedOp.config?.action}{' '}
                          {selectedOp.config?.resourcePath || selectedOp.config?.querySql || selectedOp.config?.fileName || ''}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {tab === 'params' && renderKeyValueList('parameters', 'Connector Parameters', 'Parameter Name')}
              {tab === 'dyn' &&
                renderKeyValueList(
                  'dynamicProperties',
                  'Dynamic Operation Properties (e.g. disk.fileName, mail.to)',
                  'Property Key'
                )}
              {tab === 'options' && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Max Automatic Retries (0-3)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={3}
                      value={cfg.maxRetries ?? 0}
                      onChange={(e) => patchCfg({ maxRetries: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. MAP SHAPE */}
          {shapeType === 'map' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Map Component</label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={cfg.mapId || ''}
                    onChange={(e) => patchCfg({ mapId: e.target.value })}
                    className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                  >
                    <option value="">-- Choose Map Component --</option>
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    title="Create New Map"
                    onClick={async () => {
                      const name = window.prompt('New Map Name:', 'New Data Map');
                      if (!name?.trim()) return;
                      const created = await onCreateComponent('map', name.trim());
                      if (created) {
                        patchCfg({ mapId: created.id });
                        onSave(label, { ...cfg, mapId: created.id });
                        onOpenComponent(created.id);
                      }
                    }}
                    className="px-2.5 py-1.5 border border-[#D8D3C8] bg-[#FAF8F4] hover:bg-[#EFECE4] rounded text-[#2D6A4F] text-xs font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> New
                  </button>
                  {cfg.mapId && (
                    <button
                      type="button"
                      title="Open & Edit Map in Tab"
                      onClick={() => {
                        onSave(label, cfg);
                        onOpenComponent(cfg.mapId);
                      }}
                      className="px-2.5 py-1.5 border border-[#D8D3C8] bg-[#FAF8F4] hover:bg-[#EFECE4] rounded text-[#2B5B84] text-xs font-medium flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" /> Edit Map
                    </button>
                  )}
                </div>
              </div>
              {selectedMap && (
                <div className="p-3 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs space-y-1">
                  <div>
                    <strong>Source Profile:</strong> {mapSrcProf?.name || 'None'}
                  </div>
                  <div>
                    <strong>Target Profile:</strong> {mapTgtProf?.name || 'None'}
                  </div>
                  <div>
                    <strong>Mappings:</strong> {(selectedMap.config?.mappings || []).length} field links,{' '}
                    {(selectedMap.config?.functions || []).length} functions
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 4. SET PROPERTIES SHAPE (Boomi Dual-Pane: Properties to Set + Value Segments) */}
          {shapeType === 'set_properties' && (() => {
            const list: any[] = cfg.assignments || [];
            const activeProp = list[selectedPropIdx] || null;
            const segments: Array<{ type: string; value: string }> =
              activeProp?.segments ||
              (activeProp ? [{ type: activeProp.sourceType || 'static', value: activeProp.value || '' }] : []);

            const updateActiveProp = (patch: Record<string, any>) => {
              const next = list.map((item, idx) => (idx === selectedPropIdx ? { ...item, ...patch } : item));
              patchCfg({ assignments: next });
            };

            return (
              <div className="grid grid-cols-12 gap-4 border border-[#E4E0D8] rounded p-3 bg-[#FAF8F4]">
                {/* Left: Properties to Set */}
                <div className="col-span-5 space-y-2 border-r border-[#E4E0D8] pr-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#334155]">Properties to Set</span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [
                          ...list,
                          { targetType: 'DDP', key: `DDP_PROP_${list.length + 1}`, segments: [{ type: 'static', value: '' }] },
                        ];
                        patchCfg({ assignments: next });
                        setSelectedPropIdx(next.length - 1);
                      }}
                      className="text-xs font-medium text-[#2B5B84] hover:underline flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                  <div className="space-y-1 max-h-60 overflow-y-auto">
                    {list.map((a, idx) => (
                      <div
                        key={idx}
                        onClick={() => setSelectedPropIdx(idx)}
                        className={`px-2.5 py-1.5 rounded text-xs cursor-pointer flex items-center justify-between ${
                          selectedPropIdx === idx
                            ? 'bg-white border border-[#2B5B84] font-semibold text-[#1E293B]'
                            : 'bg-white/60 border border-[#E4E0D8] text-[#475569]'
                        }`}
                      >
                        <span className="truncate">
                          [{a.targetType || 'DDP'}] {a.key || 'Unnamed'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            patchCfg({ assignments: list.filter((_, i) => i !== idx) });
                            setSelectedPropIdx(0);
                          }}
                          className="text-[#9B2C2C] ml-1"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Right: Selected Property Definition + Concatenated Value Segments */}
                <div className="col-span-7 space-y-3">
                  {activeProp ? (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#334155] mb-1">Property Type</label>
                          <select
                            value={activeProp.targetType || 'DDP'}
                            onChange={(e) => updateActiveProp({ targetType: e.target.value })}
                            className="w-full px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                          >
                            <option value="DDP">Dynamic Document Property (DDP)</option>
                            <option value="DPP">Dynamic Process Property (DPP)</option>
                            <option value="DOC_PROP">Document Property (Disk/Mail/HTTP)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#334155] mb-1">Property Name</label>
                          <input
                            type="text"
                            value={activeProp.key || ''}
                            onChange={(e) => updateActiveProp({ key: e.target.value })}
                            placeholder="e.g. disk.fileName or DDP_ID"
                            className="w-full px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white font-mono"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#334155]">
                            Property Value (Concatenated Parameters)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveProp({ segments: [...segments, { type: 'static', value: '' }] })
                            }
                            className="text-[11px] font-medium text-[#2B5B84] hover:underline"
                          >
                            + Add Parameter
                          </button>
                        </div>
                        {segments.map((seg, si) => (
                          <div key={si} className="flex items-center gap-1.5">
                            <select
                              value={seg.type}
                              onChange={(e) => {
                                const nextSegs = [...segments];
                                nextSegs[si] = { ...seg, type: e.target.value };
                                updateActiveProp({ segments: nextSegs });
                              }}
                              className="px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                            >
                              {VALUE_SOURCES.map((s) => (
                                <option key={s.value} value={s.value}>{s.label}</option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={seg.value}
                              placeholder="Value or field path"
                              onChange={(e) => {
                                const nextSegs = [...segments];
                                nextSegs[si] = { ...seg, value: e.target.value };
                                updateActiveProp({ segments: nextSegs });
                              }}
                              className="flex-1 px-2 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                            />
                            {segments.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateActiveProp({ segments: segments.filter((_, i) => i !== si) })
                                }
                                className="text-[#9B2C2C] p-1"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-[#78716C] py-8 text-center">
                      Click "+ Add" on the left to set a property.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* 5. DATA PROCESS SHAPE (Multi-Step Ordered Pipeline) */}
          {shapeType === 'data_process' && (() => {
            const steps: Array<{ action: string; params: Record<string, any> }> = cfg.steps || [];
            const moveStep = (idx: number, dir: -1 | 1) => {
              const target = idx + dir;
              if (target < 0 || target >= steps.length) return;
              const next = [...steps];
              [next[idx], next[target]] = [next[target], next[idx]];
              patchCfg({ steps: next });
            };
            return (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">
                    Processing Steps ({steps.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      patchCfg({ steps: [...steps, { action: 'search_replace', params: { search: '', replace: '' } }] })
                    }
                    className="px-2.5 py-1 bg-[#2B5B84] text-white rounded text-xs font-medium flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Processing Step
                  </button>
                </div>

                <div className="space-y-2.5">
                  {steps.map((st, idx) => (
                    <div key={idx} className="p-3 bg-[#FAF8F4] border border-[#E4E0D8] rounded space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#334155]">Step {idx + 1}:</span>
                        <select
                          value={st.action}
                          onChange={(e) => {
                            const next = [...steps];
                            next[idx] = { action: e.target.value, params: {} };
                            patchCfg({ steps: next });
                          }}
                          className="flex-1 px-2.5 py-1 border border-[#D8D3C8] rounded text-xs bg-white font-medium"
                        >
                          <option value="split_json">Split Documents (JSON Array / Path)</option>
                          <option value="combine_json">Combine Documents (JSON Array)</option>
                          <option value="csv_to_json">CSV to JSON</option>
                          <option value="json_to_csv">JSON to CSV</option>
                          <option value="search_replace">Search / Replace</option>
                          <option value="base64_encode">Base64 Encode</option>
                          <option value="base64_decode">Base64 Decode</option>
                          <option value="aes_encrypt">AES-256 Encrypt</option>
                          <option value="aes_decrypt">AES-256 Decrypt</option>
                          <option value="custom_script">Custom Scripting (JavaScript)</option>
                        </select>
                        <button type="button" onClick={() => moveStep(idx, -1)} className="p-1 text-slate-500 hover:text-slate-900">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button type="button" onClick={() => moveStep(idx, 1)} className="p-1 text-slate-500 hover:text-slate-900">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => patchCfg({ steps: steps.filter((_, i) => i !== idx) })}
                          className="p-1 text-[#9B2C2C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {st.action === 'split_json' && (
                        <input
                          type="text"
                          placeholder="Split JSON Element Path (leave blank if root is array)"
                          value={st.params?.splitPath || ''}
                          onChange={(e) => {
                            const next = [...steps];
                            next[idx] = { ...st, params: { ...st.params, splitPath: e.target.value } };
                            patchCfg({ steps: next });
                          }}
                          className="w-full px-2.5 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                        />
                      )}

                      {st.action === 'search_replace' && (
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Text to Find"
                            value={st.params?.search || ''}
                            onChange={(e) => {
                              const next = [...steps];
                              next[idx] = { ...st, params: { ...st.params, search: e.target.value } };
                              patchCfg({ steps: next });
                            }}
                            className="px-2.5 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Replace With"
                            value={st.params?.replace || ''}
                            onChange={(e) => {
                              const next = [...steps];
                              next[idx] = { ...st, params: { ...st.params, replace: e.target.value } };
                              patchCfg({ steps: next });
                            }}
                            className="px-2.5 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                          />
                          <label className="col-span-2 flex items-center gap-1.5 text-xs text-[#334155]">
                            <input
                              type="checkbox"
                              checked={!!st.params?.useRegex}
                              onChange={(e) => {
                                const next = [...steps];
                                next[idx] = { ...st, params: { ...st.params, useRegex: e.target.checked } };
                                patchCfg({ steps: next });
                              }}
                            />
                            Regular Expression
                          </label>
                        </div>
                      )}

                      {(st.action === 'csv_to_json' || st.action === 'json_to_csv') && (
                        <div className="flex items-center gap-3">
                          <input
                            type="text"
                            placeholder="Delimiter (default ,)"
                            value={st.params?.delimiter ?? ','}
                            onChange={(e) => {
                              const next = [...steps];
                              next[idx] = { ...st, params: { ...st.params, delimiter: e.target.value } };
                              patchCfg({ steps: next });
                            }}
                            className="w-36 px-2.5 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                          />
                        </div>
                      )}

                      {(st.action === 'aes_encrypt' || st.action === 'aes_decrypt') && (
                        <input
                          type="password"
                          placeholder="Encryption Passphrase"
                          value={st.params?.secret || ''}
                          onChange={(e) => {
                            const next = [...steps];
                            next[idx] = { ...st, params: { ...st.params, secret: e.target.value } };
                            patchCfg({ steps: next });
                          }}
                          className="w-full px-2.5 py-1 border border-[#D8D3C8] rounded text-xs bg-white"
                        />
                      )}

                      {st.action === 'custom_script' && (
                        <textarea
                          rows={4}
                          value={st.params?.script || 'return docs.map(d => ({ ...d, data: { ...d.data, processed: true } }));'}
                          onChange={(e) => {
                            const next = [...steps];
                            next[idx] = { ...st, params: { ...st.params, script: e.target.value } };
                            patchCfg({ steps: next });
                          }}
                          className="w-full p-2 border border-[#D8D3C8] rounded text-xs font-mono bg-white"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* 6. DECISION SHAPE */}
          {shapeType === 'decision' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">First Value Type</label>
                  <select
                    value={cfg.firstSource || 'profile_element'}
                    onChange={(e) => patchCfg({ firstSource: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  >
                    {VALUE_SOURCES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">First Value (Path / Key)</label>
                  <input
                    type="text"
                    value={cfg.firstKey || ''}
                    onChange={(e) => patchCfg({ firstKey: e.target.value })}
                    placeholder="e.g. amount or customer.tier"
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Comparison</label>
                <select
                  value={cfg.operator || 'equals'}
                  onChange={(e) => patchCfg({ operator: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                >
                  <option value="equals">Equal To</option>
                  <option value="not_equals">Not Equal To</option>
                  <option value="gt">Greater Than (&gt;)</option>
                  <option value="gte">Greater Than or Equal (&gt;=)</option>
                  <option value="lt">Less Than (&lt;)</option>
                  <option value="lte">Less Than or Equal (&lt;=)</option>
                  <option value="contains">Contains</option>
                  <option value="starts_with">Starts With</option>
                  <option value="regex">Matches Regular Expression</option>
                  <option value="wildcard">Matches Wildcards (* ?)</option>
                  <option value="is_empty">Is Empty</option>
                  <option value="not_empty">Not Empty</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Second Value Type</label>
                  <select
                    value={cfg.secondSource || 'static'}
                    onChange={(e) => patchCfg({ secondSource: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  >
                    {VALUE_SOURCES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Second Value</label>
                  <input
                    type="text"
                    value={cfg.secondValue ?? ''}
                    onChange={(e) => patchCfg({ secondValue: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={cfg.caseSensitive !== false}
                  onChange={(e) => patchCfg({ caseSensitive: e.target.checked })}
                />
                Case Sensitive Comparison
              </label>
            </div>
          )}

          {/* 7. BRANCH SHAPE */}
          {shapeType === 'branch' && (
            <div className="p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded space-y-2">
              <label className="block text-xs font-semibold text-[#334155]">
                Number of Sequential Branches (2 - 8)
              </label>
              <input
                type="number"
                min={2}
                max={8}
                value={cfg.branchCount ?? 2}
                onChange={(e) =>
                  patchCfg({ branchCount: Math.min(8, Math.max(2, Number(e.target.value) || 2)) })
                }
                className="w-32 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
              />
              <p className="text-[11px] text-[#64748B]">
                Documents are cloned and executed sequentially from Branch 1 down to Branch {cfg.branchCount ?? 2}.
              </p>
            </div>
          )}

          {/* 8. ROUTE SHAPE */}
          {shapeType === 'route' && (() => {
            const routes: Array<{ handle: string; operator: string; value: string; label: string }> =
              cfg.routes || [];
            return (
              <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Route By</label>
                    <select
                      value={cfg.routeBy || 'profile_element'}
                      onChange={(e) => patchCfg({ routeBy: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                    >
                      <option value="profile_element">Profile Element (JSON/CSV)</option>
                      <option value="document_property">Dynamic Document Property</option>
                      <option value="process_property">Dynamic Process Property</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Field / Property Key</label>
                    <input
                      type="text"
                      value={cfg.routeKey || ''}
                      onChange={(e) => patchCfg({ routeKey: e.target.value })}
                      placeholder="e.g. country or status"
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold text-[#334155]">Route Values (+ Default fallback)</span>
                  <button
                    type="button"
                    onClick={() =>
                      patchCfg({
                        routes: [
                          ...routes,
                          {
                            handle: `route-${routes.length}`,
                            operator: 'equals',
                            value: '',
                            label: `Route ${routes.length + 1}`,
                          },
                        ],
                      })
                    }
                    className="text-xs font-medium text-[#2B5B84] hover:underline flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Route
                  </button>
                </div>

                <div className="space-y-1.5">
                  {routes.map((r, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-[#D8D3C8]">
                      <select
                        value={r.operator || 'equals'}
                        onChange={(e) => {
                          const next = [...routes];
                          next[idx] = { ...r, operator: e.target.value };
                          patchCfg({ routes: next });
                        }}
                        className="col-span-4 px-2 py-1 border rounded text-xs"
                      >
                        <option value="equals">Equal To</option>
                        <option value="contains">Contains</option>
                        <option value="regex">Matches Regex</option>
                        <option value="gt">Greater Than</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Match Value"
                        value={r.value}
                        onChange={(e) => {
                          const next = [...routes];
                          next[idx] = { ...r, value: e.target.value, label: e.target.value || `Route ${idx + 1}` };
                          patchCfg({ routes: next });
                        }}
                        className="col-span-7 px-2 py-1 border rounded text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => patchCfg({ routes: routes.filter((_, i) => i !== idx) })}
                        className="col-span-1 text-[#9B2C2C] flex justify-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* 9. TRY/CATCH SHAPE */}
          {shapeType === 'try_catch' && (
            <div className="grid grid-cols-2 gap-4 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Retry Count (0-5)</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={cfg.retryCount ?? 0}
                  onChange={(e) => patchCfg({ retryCount: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Failure Trigger</label>
                <select
                  value={cfg.failureTrigger || 'all_errors'}
                  onChange={(e) => patchCfg({ failureTrigger: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                >
                  <option value="all_errors">All Errors</option>
                  <option value="document_errors">Document Errors Only</option>
                </select>
              </div>
              <p className="col-span-2 text-[11px] text-[#64748B]">
                On error, failing documents are routed down the <strong>Catch</strong> path with{' '}
                <code>Base.TryCatchMessage</code> populated.
              </p>
            </div>
          )}

          {/* 10. MESSAGE SHAPE */}
          {shapeType === 'message' && (
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-xs font-medium text-[#334155]">
                <input
                  type="checkbox"
                  checked={!!cfg.combineDocuments}
                  onChange={(e) => patchCfg({ combineDocuments: e.target.checked })}
                />
                Combine documents into a single message
              </label>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Message Body (supports {'{1}'}, {'{2}'}, {'{{data.field}}'})
                </label>
                <textarea
                  rows={5}
                  value={cfg.template || ''}
                  onChange={(e) => patchCfg({ template: e.target.value })}
                  placeholder='{"order":"{1}","status":"OK"}'
                  className="w-full p-2.5 border border-[#D8D3C8] rounded text-xs font-mono"
                />
              </div>
              {renderVariablesTable('variables')}
            </div>
          )}

          {/* 11. NOTIFY SHAPE */}
          {shapeType === 'notify' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Title</label>
                  <input
                    type="text"
                    value={cfg.title || ''}
                    onChange={(e) => patchCfg({ title: e.target.value })}
                    placeholder="Optional notification title"
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Message Level</label>
                  <select
                    value={cfg.level || 'INFO'}
                    onChange={(e) => patchCfg({ level: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs"
                  >
                    <option value="INFO">Information</option>
                    <option value="WARNING">Warning</option>
                    <option value="SEVERE">Error</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">
                  Message (supports {'{1}'}, {'{2}'}, {'{{data.field}}'})
                </label>
                <textarea
                  rows={3}
                  value={cfg.message || ''}
                  onChange={(e) => patchCfg({ message: e.target.value })}
                  className="w-full p-2.5 border border-[#D8D3C8] rounded text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={!!cfg.writeOnce}
                  onChange={(e) => patchCfg({ writeOnce: e.target.checked })}
                />
                Write Once Per Execution
              </label>
              {renderVariablesTable('variables')}
            </div>
          )}

          {/* 12. PROCESS CALL SHAPE */}
          {shapeType === 'process_call' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Process</label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={cfg.subProcessId || ''}
                    onChange={(e) => patchCfg({ subProcessId: e.target.value })}
                    className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  >
                    <option value="">-- Choose Sub-Process --</option>
                    {subProcesses.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                  {cfg.subProcessId && (
                    <button
                      type="button"
                      onClick={() => {
                        onSave(label, cfg);
                        onOpenComponent(cfg.subProcessId);
                      }}
                      className="p-1.5 border border-[#D8D3C8] bg-white hover:bg-[#EFECE4] rounded text-[#2B5B84]"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={cfg.waitForCompletion !== false}
                  onChange={(e) => patchCfg({ waitForCompletion: e.target.checked })}
                />
                Wait for process to complete
              </label>
              <label className="flex items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={cfg.abortOnError !== false}
                  onChange={(e) => patchCfg({ abortOnError: e.target.checked })}
                />
                Abort if subprocess fails
              </label>
            </div>
          )}

          {/* 13. RETURN DOCUMENTS SHAPE */}
          {shapeType === 'return_documents' && (
            <div className="p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded space-y-2">
              <label className="block text-xs font-semibold text-[#334155]">Return Label</label>
              <input
                type="text"
                value={cfg.returnLabel || ''}
                onChange={(e) => patchCfg({ returnLabel: e.target.value })}
                placeholder="e.g. TransformedInvoiceResponse"
                className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
              />
              <p className="text-[11px] text-[#64748B]">
                Returns all incoming documents back to the calling Process Call shape or API Gateway endpoint.
              </p>
            </div>
          )}

          {/* 14. STOP / EXCEPTION SHAPE */}
          {shapeType === 'stop' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <label className="flex items-center gap-2 text-xs font-medium text-[#334155]">
                <input
                  type="checkbox"
                  checked={cfg.continueOnStop !== false}
                  onChange={(e) => patchCfg({ continueOnStop: e.target.checked })}
                />
                Continue processing other execution paths
              </label>
              <label className="flex items-center gap-2 text-xs font-medium text-[#9B2C2C]">
                <input
                  type="checkbox"
                  checked={!!cfg.throwException}
                  onChange={(e) => patchCfg({ throwException: e.target.checked })}
                />
                Stop and Throw Exception (Fail Process / Send to Try-Catch)
              </label>
              {cfg.throwException && (
                <div className="space-y-3 pt-2 border-t border-[#E4E0D8]">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">
                      Exception Message
                    </label>
                    <textarea
                      rows={3}
                      value={cfg.exceptionMessage || ''}
                      onChange={(e) => patchCfg({ exceptionMessage: e.target.value })}
                      placeholder="Validation failed for {1}"
                      className="w-full p-2 border border-[#D8D3C8] rounded text-xs bg-white"
                    />
                  </div>
                  {renderVariablesTable('variables')}
                </div>
              )}
            </div>
          )}

          {/* 15. EXCEPTION SHAPE */}
          {shapeType === 'exception' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <label className="block text-xs font-semibold text-[#334155]">
                Exception Message (supports {'{1}'}, {'{2}'}, {'{{data.field}}'})
              </label>
              <textarea
                rows={3}
                value={cfg.exceptionMessage || ''}
                onChange={(e) => patchCfg({ exceptionMessage: e.target.value })}
                placeholder="Invalid record {1}"
                className="w-full p-2 border border-[#D8D3C8] rounded text-xs bg-white"
              />
              {renderVariablesTable('variables')}
            </div>
          )}

          {/* 16. DOCUMENT CACHE SHAPE */}
          {shapeType === 'document_cache' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Cache Name</label>
                  <input
                    type="text"
                    value={cfg.cacheName || 'default_cache'}
                    onChange={(e) => patchCfg({ cacheName: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Cache Action</label>
                  <select
                    value={cfg.cacheAction || 'add'}
                    onChange={(e) => patchCfg({ cacheAction: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  >
                    <option value="add">Add to Cache</option>
                    <option value="retrieve">Retrieve From Cache</option>
                    <option value="remove">Remove from Cache</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Index Key Path</label>
                  <input
                    type="text"
                    value={cfg.indexKey || 'id'}
                    onChange={(e) => patchCfg({ indexKey: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white font-mono"
                  />
                </div>
                {cfg.cacheAction === 'retrieve' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Lookup Key Field</label>
                    <input
                      type="text"
                      value={cfg.lookupKey || ''}
                      onChange={(e) => patchCfg({ lookupKey: e.target.value })}
                      placeholder="customer_id"
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white font-mono"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 17. PROGRAM COMMAND SHAPE */}
          {shapeType === 'program_command' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <div>
                <label className="block text-xs font-semibold text-[#334155] mb-1">Command Type</label>
                <select
                  value={cfg.commandType || 'sql'}
                  onChange={(e) => patchCfg({ commandType: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                >
                  <option value="sql">SQL Statement</option>
                  <option value="stored_procedure">Stored Procedure</option>
                  <option value="system_command">System Command</option>
                </select>
              </div>
              {cfg.commandType === 'sql' || !cfg.commandType ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Database Connection</label>
                    <select
                      value={cfg.connectionId || ''}
                      onChange={(e) => patchCfg({ connectionId: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                    >
                      <option value="">-- Choose Connection --</option>
                      {connections.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">SQL Statement</label>
                    <textarea
                      rows={3}
                      value={cfg.sql || ''}
                      onChange={(e) => patchCfg({ sql: e.target.value })}
                      placeholder="UPDATE orders SET status = 'SYNCED' WHERE id = '{{data.id}}'"
                      className="w-full p-2 border border-[#D8D3C8] rounded text-xs font-mono bg-white"
                    />
                  </div>
                </>
              ) : (
                <input
                  type="text"
                  value={cfg.command || ''}
                  onChange={(e) => patchCfg({ command: e.target.value })}
                  placeholder="Command or procedure name"
                  className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white font-mono"
                />
              )}
              <label className="flex items-center gap-2 text-xs text-[#334155]">
                <input
                  type="checkbox"
                  checked={!!cfg.runOncePerExecution}
                  onChange={(e) => patchCfg({ runOncePerExecution: e.target.checked })}
                />
                Run Once Per Execution
              </label>
            </div>
          )}

          {/* 18. PROCESS ROUTE SHAPE */}
          {shapeType === 'process_route' && (() => {
            const routes: Array<{ key: string; processId: string }> = cfg.processRoutes || [];
            return (
              <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Route Key Source</label>
                    <select
                      value={cfg.routeBy || 'profile_element'}
                      onChange={(e) => patchCfg({ routeBy: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                    >
                      <option value="profile_element">Profile Element</option>
                      <option value="document_property">Dynamic Document Property</option>
                      <option value="process_property">Dynamic Process Property</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#334155] mb-1">Field / Property Key</label>
                    <input
                      type="text"
                      value={cfg.routeKey || ''}
                      onChange={(e) => patchCfg({ routeKey: e.target.value })}
                      placeholder="e.g. country"
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">Target Sub-Processes</span>
                  <button
                    type="button"
                    onClick={() => patchCfg({ processRoutes: [...routes, { key: '', processId: '' }] })}
                    className="text-xs text-[#2B5B84] font-medium hover:underline"
                  >
                    + Add Route
                  </button>
                </div>
                {routes.map((r, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-[#D8D3C8]">
                    <input
                      placeholder="Match Value"
                      value={r.key}
                      onChange={(e) => {
                        const next = [...routes];
                        next[idx] = { ...r, key: e.target.value };
                        patchCfg({ processRoutes: next });
                      }}
                      className="col-span-4 px-2 py-1 border rounded text-xs"
                    />
                    <select
                      value={r.processId}
                      onChange={(e) => {
                        const next = [...routes];
                        next[idx] = { ...r, processId: e.target.value };
                        patchCfg({ processRoutes: next });
                      }}
                      className="col-span-7 px-2 py-1 border rounded text-xs"
                    >
                      <option value="">-- Select Process --</option>
                      {subProcesses.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => patchCfg({ processRoutes: routes.filter((_, i) => i !== idx) })}
                      className="col-span-1 text-[#9B2C2C] flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 19. FIND CHANGES SHAPE */}
          {shapeType === 'find_changes' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <label className="block text-xs font-semibold text-[#334155]">Unique Key Field Path</label>
              <input
                type="text"
                value={cfg.keyField || 'id'}
                onChange={(e) => patchCfg({ keyField: e.target.value })}
                className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white font-mono"
              />
              <p className="text-[11px] text-[#64748B]">
                Compares records by key and routes new records to <strong>Add</strong>, changed records to <strong>Update</strong>, and missing records to <strong>Delete</strong>.
              </p>
            </div>
          )}

          {/* 20. BUSINESS RULES SHAPE */}
          {shapeType === 'business_rules' && (() => {
            const rules: Array<{ name: string; firstKey: string; operator: string; secondValue: string }> =
              cfg.rules || [];
            return (
              <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">Validation Rules (Accepted / Rejected)</span>
                  <button
                    type="button"
                    onClick={() =>
                      patchCfg({
                        rules: [...rules, { name: `Rule ${rules.length + 1}`, firstKey: '', operator: 'not_empty', secondValue: '' }],
                      })
                    }
                    className="text-xs text-[#2B5B84] font-medium hover:underline"
                  >
                    + Add Rule
                  </button>
                </div>
                {rules.map((r, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-[#D8D3C8]">
                    <input
                      placeholder="Rule Name"
                      value={r.name}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, name: e.target.value };
                        patchCfg({ rules: next });
                      }}
                      className="col-span-3 px-2 py-1 border rounded text-xs"
                    />
                    <input
                      placeholder="Field Path"
                      value={r.firstKey}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, firstKey: e.target.value };
                        patchCfg({ rules: next });
                      }}
                      className="col-span-3 px-2 py-1 border rounded text-xs font-mono"
                    />
                    <select
                      value={r.operator}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, operator: e.target.value };
                        patchCfg({ rules: next });
                      }}
                      className="col-span-3 px-2 py-1 border rounded text-xs"
                    >
                      <option value="not_empty">Not Empty</option>
                      <option value="equals">Equals</option>
                      <option value="gt">Greater Than</option>
                      <option value="lt">Less Than</option>
                      <option value="regex">Regex</option>
                    </select>
                    <input
                      placeholder="Value"
                      value={r.secondValue}
                      onChange={(e) => {
                        const next = [...rules];
                        next[idx] = { ...r, secondValue: e.target.value };
                        patchCfg({ rules: next });
                      }}
                      className="col-span-2 px-2 py-1 border rounded text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => patchCfg({ rules: rules.filter((_, i) => i !== idx) })}
                      className="col-span-1 text-[#9B2C2C] flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 21. CLEANSE SHAPE */}
          {shapeType === 'cleanse' && (() => {
            const fieldRules: Array<{ fieldPath: string; required?: boolean; trim?: boolean; maxLength?: number }> =
              cfg.fieldRules || [];
            return (
              <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#334155]">Field Cleanse &amp; Validation (Clean / Rejected)</span>
                  <button
                    type="button"
                    onClick={() =>
                      patchCfg({ fieldRules: [...fieldRules, { fieldPath: '', required: true, trim: true }] })
                    }
                    className="text-xs text-[#2B5B84] font-medium hover:underline"
                  >
                    + Add Field Rule
                  </button>
                </div>
                {fieldRules.map((fr, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-white p-2 rounded border border-[#D8D3C8] text-xs">
                    <input
                      placeholder="Field Path"
                      value={fr.fieldPath}
                      onChange={(e) => {
                        const next = [...fieldRules];
                        next[idx] = { ...fr, fieldPath: e.target.value };
                        patchCfg({ fieldRules: next });
                      }}
                      className="col-span-4 px-2 py-1 border rounded font-mono"
                    />
                    <label className="col-span-2 flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={!!fr.required}
                        onChange={(e) => {
                          const next = [...fieldRules];
                          next[idx] = { ...fr, required: e.target.checked };
                          patchCfg({ fieldRules: next });
                        }}
                      />
                      Required
                    </label>
                    <label className="col-span-2 flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={!!fr.trim}
                        onChange={(e) => {
                          const next = [...fieldRules];
                          next[idx] = { ...fr, trim: e.target.checked };
                          patchCfg({ fieldRules: next });
                        }}
                      />
                      Trim
                    </label>
                    <input
                      type="number"
                      placeholder="MaxLen"
                      value={fr.maxLength ?? ''}
                      onChange={(e) => {
                        const next = [...fieldRules];
                        next[idx] = { ...fr, maxLength: e.target.value ? Number(e.target.value) : undefined };
                        patchCfg({ fieldRules: next });
                      }}
                      className="col-span-3 px-2 py-1 border rounded"
                    />
                    <button
                      type="button"
                      onClick={() => patchCfg({ fieldRules: fieldRules.filter((_, i) => i !== idx) })}
                      className="col-span-1 text-[#9B2C2C] flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}

          {/* 22. FLOW CONTROL SHAPE */}
          {shapeType === 'flow_control' && (
            <div className="space-y-3 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded">
              <label className="flex items-center gap-2 text-xs font-medium text-[#334155]">
                <input
                  type="checkbox"
                  checked={!!cfg.runIndividually}
                  onChange={(e) => patchCfg({ runIndividually: e.target.checked })}
                />
                Run Each Document Individually
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Batch Document Count (0 = all)</label>
                  <input
                    type="number"
                    min={0}
                    value={cfg.batchCount ?? 0}
                    onChange={(e) => patchCfg({ batchCount: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#334155] mb-1">Throttle Delay (ms)</label>
                  <input
                    type="number"
                    min={0}
                    max={5000}
                    value={cfg.delayMs ?? 0}
                    onChange={(e) => patchCfg({ delayMs: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded text-xs bg-white"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#FAF8F4] border-t border-[#E4E0D8] flex items-center gap-2">
          <button
            type="button"
            onClick={onDisconnect}
            className="px-3 py-1.5 text-xs font-medium text-[#475569] bg-white hover:bg-slate-50 border border-[#D8D3C8] rounded flex items-center gap-1"
          >
            <Unlink className="w-3.5 h-3.5" /> Disconnect Lines
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="px-3 py-1.5 text-xs font-medium text-[#9B2C2C] bg-white hover:bg-red-50 border border-[#E5C5C3] rounded flex items-center gap-1"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Shape
          </button>
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 text-xs font-medium text-[#475569] bg-white hover:bg-slate-50 border border-[#D8D3C8] rounded"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onSave(label, cfg)}
              className="px-5 py-1.5 text-xs font-semibold bg-[#2B5B84] hover:bg-[#214768] text-white rounded"
            >
              OK
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
