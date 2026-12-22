import React, { useEffect, useState } from 'react';
import {
  Server,
  Shield,
  Clock,
  Plus,
  Power,
  Trash2,
  Cpu,
  Globe,
  Radio,
  Layers,
  ListChecks,
  Activity,
  Play,
  RefreshCw,
  Save,
  Copy,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../api/client';
import type { ComponentItem, Environment, RuntimeAtom } from '../types';

interface Props {
  environments: Environment[];
  components: ComponentItem[];
  onRefresh: () => Promise<void>;
}

type PanelId =
  | 'info'
  | 'startup'
  | 'properties'
  | 'deployed'
  | 'schedules'
  | 'listeners'
  | 'webserver'
  | 'queues'
  | 'extensions'
  | 'logs';

export const RuntimeManager: React.FC<Props> = ({ environments, components, onRefresh }) => {
  const [runtimes, setRuntimes] = useState<RuntimeAtom[]>([]);
  const [selectedRuntimeId, setSelectedRuntimeId] = useState<string>('');
  const [panel, setPanel] = useState<PanelId>('info');
  const [details, setDetails] = useState<any>(null);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [extensions, setExtensions] = useState<any[]>([]);
  const [statusMsg, setStatusMsg] = useState('');

  // Editable Atom Properties & Shared Web Server
  const [atomProps, setAtomProps] = useState<any>({});
  const [webServer, setWebServer] = useState<any>({});

  // New atom / env modals
  const [showNewAtom, setShowNewAtom] = useState(false);
  const [atomName, setAtomName] = useState('');
  const [atomType, setAtomType] = useState<'ATOM' | 'MOLECULE' | 'CLOUD'>('ATOM');
  const [atomEnvId, setAtomEnvId] = useState(environments[0]?.id || '');

  // Schedule form
  const [schedProcId, setSchedProcId] = useState('');
  const [schedCron, setSchedCron] = useState('*/15 * * * *');

  // Extension form (structured Boomi form)
  const [extCompId, setExtCompId] = useState('');
  const [extFields, setExtFields] = useState<Record<string, string>>({});

  // Queue form
  const [newQueueName, setNewQueueName] = useState('');
  const [newQueueType, setNewQueueType] = useState<'POINT_TO_POINT' | 'PUB_SUB'>('POINT_TO_POINT');

  const loadRuntimes = async () => {
    const [r, s] = await Promise.all([api<RuntimeAtom[]>('/api/runtimes'), api<any[]>('/api/schedules')]);
    setRuntimes(r);
    setSchedules(s);
    if (!selectedRuntimeId && r[0]) {
      // Prefer Prod runtime first if available, else first
      const prodRt = r.find((x) => x.name.toLowerCase().includes('prod')) || r[0];
      setSelectedRuntimeId(prodRt.id);
    }
  };

  const loadDetails = async (rtId: string) => {
    if (!rtId) return;
    const d = await api<any>(`/api/runtimes/${rtId}/details`);
    setDetails(d);
    setAtomProps(d.atomProperties || {});
    setWebServer(d.sharedWebServer || {});
    if (d.runtime?.environment_id) {
      const ex = await api<any[]>(`/api/environments/${d.runtime.environment_id}/extensions`);
      setExtensions(ex);
    } else {
      setExtensions([]);
    }
  };

  useEffect(() => {
    void loadRuntimes();
  }, []);

  useEffect(() => {
    if (selectedRuntimeId) void loadDetails(selectedRuntimeId);
  }, [selectedRuntimeId]);

  const flash = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(''), 3500);
  };

  const toggleAtom = async (rt: RuntimeAtom, action?: 'start' | 'stop') => {
    const act = action || (rt.status === 'ONLINE' ? 'stop' : 'start');
    await api(`/api/runtimes/${rt.id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action: act }),
    });
    await loadRuntimes();
    await loadDetails(rt.id);
    await onRefresh();
    flash(`Atom ${act === 'stop' ? 'stopped' : 'started/restarted'} successfully`);
  };

  const saveRuntimeSettings = async () => {
    if (!selectedRuntimeId) return;
    await api(`/api/runtimes/${selectedRuntimeId}/settings`, {
      method: 'PUT',
      body: JSON.stringify({ atomProperties: atomProps, sharedWebServer: webServer }),
    });
    await loadDetails(selectedRuntimeId);
    flash('Runtime configuration saved');
  };

  const handleCreateAtom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!atomName.trim()) return;
    const created = await api<RuntimeAtom>('/api/runtimes', {
      method: 'POST',
      body: JSON.stringify({ name: atomName.trim(), type: atomType, environmentId: atomEnvId }),
    });
    setShowNewAtom(false);
    setAtomName('');
    await loadRuntimes();
    await onRefresh();
    setSelectedRuntimeId(created.id);
  };

  const handleCreateEnv = async () => {
    const name = window.prompt('Environment Name (e.g. QA / Staging):');
    if (!name?.trim()) return;
    const isProd = window.confirm('Click OK for Production classification, Cancel for Test classification.');
    await api('/api/environments', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), classification: isProd ? 'PROD' : 'TEST' }),
    });
    await onRefresh();
    await loadRuntimes();
  };

  const handleSaveExtension = async (e: React.FormEvent) => {
    e.preventDefault();
    const envId = details?.runtime?.environment_id;
    if (!envId || !extCompId) return;
    await api(`/api/environments/${envId}/extensions/${extCompId}`, {
      method: 'PUT',
      body: JSON.stringify({ values: extFields }),
    });
    await loadDetails(selectedRuntimeId);
    flash('Encrypted Environment Extension saved');
  };

  const selectedRt = runtimes.find((r) => r.id === selectedRuntimeId) || details?.runtime;
  const processes = components.filter((c) => c.type === 'process');
  const extensible = components.filter((c) => c.type === 'connection' || c.type === 'process_property');
  const selectedExtComp = extensible.find((c) => c.id === extCompId);

  const menuSections: Array<{
    title: string;
    items: Array<{ id: PanelId; label: string; icon: React.ComponentType<any> }>;
  }> = [
    {
      title: 'Runtime & Settings',
      items: [
        { id: 'info', label: 'Atom Information', icon: Server },
        { id: 'startup', label: 'Startup Properties', icon: Cpu },
        { id: 'properties', label: 'Properties', icon: Layers },
        { id: 'webserver', label: 'Shared Web Server', icon: Globe },
      ],
    },
    {
      title: 'Execution & Management',
      items: [
        { id: 'deployed', label: 'Deployed Processes', icon: ListChecks },
        { id: 'schedules', label: 'Schedules', icon: Clock },
        { id: 'listeners', label: 'Listeners', icon: Radio },
        { id: 'queues', label: 'Queue Management', icon: Layers },
        { id: 'extensions', label: 'Environment Extensions', icon: Shield },
        { id: 'logs', label: 'Execution History', icon: Activity },
      ],
    },
  ];

  const envSchedules = schedules.filter((s) => s.environment_id === selectedRt?.environment_id);

  return (
    <div className="flex h-[calc(100vh-88px)] overflow-hidden bg-[#F7F5F0]">
      {/* Column 1: Boomi Environments & Runtimes Tree */}
      <aside className="w-64 bg-[#FAF8F4] border-r border-[#E4E0D8] flex flex-col shrink-0">
        <div className="p-3 border-b border-[#E4E0D8] bg-[#F5F2EB] flex items-center justify-between">
          <span className="text-xs font-semibold text-[#1E293B]">Environments &amp; Atoms</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCreateEnv}
              title="New Environment"
              className="px-2 py-1 text-[10.5px] bg-white border border-[#D8D3C8] rounded hover:bg-[#FAF8F4]"
            >
              + Env
            </button>
            <button
              type="button"
              onClick={() => setShowNewAtom(true)}
              className="px-2 py-1 text-[10.5px] bg-[#2B5B84] text-white rounded hover:bg-[#214768]"
            >
              + Atom
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          {environments.map((env) => {
            const envAtoms = runtimes.filter((r) => r.environment_id === env.id);
            return (
              <div key={env.id}>
                <div className="px-2 py-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#57534E]">
                  <span>{env.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] ${
                      env.classification === 'PROD'
                        ? 'bg-[#FAF3F2] text-[#9B2C2C] border border-[#E5C5C3]'
                        : 'bg-white text-[#475569] border border-[#E4E0D8]'
                    }`}
                  >
                    {env.classification}
                  </span>
                </div>
                <div className="space-y-0.5 mt-0.5">
                  {envAtoms.map((rt) => (
                    <button
                      key={rt.id}
                      type="button"
                      onClick={() => setSelectedRuntimeId(rt.id)}
                      className={`w-full px-2.5 py-1.5 rounded text-left text-xs flex items-center gap-2 transition ${
                        selectedRuntimeId === rt.id
                          ? 'bg-white border border-[#D8D3C8] font-semibold text-[#1E293B] shadow-2xs'
                          : 'text-[#475569] hover:bg-[#EFECE4]'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          rt.status === 'ONLINE' ? 'bg-[#2D6A4F]' : 'bg-[#9B2C2C]'
                        }`}
                      />
                      <span className="truncate flex-1">{rt.name}</span>
                      <span className="text-[9.5px] text-[#78716C]">{rt.type}</span>
                    </button>
                  ))}
                  {envAtoms.length === 0 && (
                    <div className="px-2.5 py-1 text-[11px] text-[#78716C] italic">No Atoms attached</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Column 2: Boomi Atom Settings & Information Menu */}
      <aside className="w-56 bg-white border-r border-[#E4E0D8] overflow-y-auto p-3 space-y-4 shrink-0">
        {menuSections.map((sec) => (
          <div key={sec.title}>
            <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#78716C] mb-1.5">
              {sec.title}
            </div>
            <div className="space-y-0.5">
              {sec.items.map((item) => {
                const Icon = item.icon;
                const active = panel === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPanel(item.id)}
                    className={`w-full px-2.5 py-1.5 rounded text-left text-xs flex items-center gap-2 transition ${
                      active
                        ? 'bg-[#FAF8F4] text-[#2B5B84] font-semibold border border-[#E4E0D8]'
                        : 'text-[#475569] hover:bg-[#FAF8F4]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </aside>

      {/* Column 3: Active Panel Content */}
      <div className="flex-1 overflow-y-auto p-6 bg-white">
        {!selectedRt || !details ? (
          <div className="text-xs text-[#78716C]">Select an Atom or Molecule on the left to manage it.</div>
        ) : (
          <div className="max-w-4xl space-y-5">
            {/* Header Bar */}
            <div className="flex items-center justify-between border-b border-[#E4E0D8] pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      selectedRt.status === 'ONLINE' ? 'bg-[#2D6A4F]' : 'bg-[#9B2C2C]'
                    }`}
                  />
                  <h2 className="text-base font-bold text-[#1E293B]">{selectedRt.name}</h2>
                  <span className="px-2 py-0.5 rounded bg-[#FAF8F4] border border-[#E4E0D8] text-[10px] font-semibold text-[#57534E]">
                    {selectedRt.type} • {details.runtime?.environment_name || 'Unattached'}
                  </span>
                </div>
                <div className="text-[11px] text-[#78716C] mt-0.5">
                  Host: {selectedRt.host_info} • Version: {selectedRt.version}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {statusMsg && (
                  <span className="text-xs px-2.5 py-1 rounded bg-[#F3F8F4] border border-[#C6DEC9] text-[#2D5A38] font-medium">
                    {statusMsg}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => loadDetails(selectedRt.id)}
                  className="px-2.5 py-1.5 border border-[#D8D3C8] bg-[#FAF8F4] rounded text-xs font-medium flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>
            </div>

            {/* PANEL 1: Atom Information */}
            {panel === 'info' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs">
                  <div>
                    <div className="text-[#78716C]">Atom ID</div>
                    <div className="font-mono font-semibold text-[#1E293B]">{selectedRt.id}</div>
                  </div>
                  <div>
                    <div className="text-[#78716C]">Status</div>
                    <div className="font-semibold">{selectedRt.status}</div>
                  </div>
                  <div>
                    <div className="text-[#78716C]">Last Heartbeat</div>
                    <div>{new Date(selectedRt.last_heartbeat).toLocaleString()}</div>
                  </div>
                  <div>
                    <label className="block text-[#78716C] mb-1">Attached Environment</label>
                    <select
                      value={selectedRt.environment_id || ''}
                      onChange={async (e) => {
                        await api(`/api/runtimes/${selectedRt.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ environmentId: e.target.value || null }),
                        });
                        await loadRuntimes();
                        await loadDetails(selectedRt.id);
                        await onRefresh();
                        flash('Environment attachment updated');
                      }}
                      className="px-2 py-1 border border-[#D8D3C8] rounded bg-white text-xs"
                    >
                      <option value="">Unattached</option>
                      {environments.map((e) => (
                        <option key={e.id} value={e.id}>{e.name} ({e.classification})</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleAtom(selectedRt, 'start')}
                    className="px-3.5 py-1.5 bg-[#2B5B84] text-white rounded text-xs font-medium flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Restart Atom
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleAtom(selectedRt)}
                    className="px-3.5 py-1.5 border border-[#D8D3C8] bg-[#FAF8F4] text-[#1E293B] rounded text-xs font-medium flex items-center gap-1.5"
                  >
                    <Power className="w-3.5 h-3.5" /> {selectedRt.status === 'ONLINE' ? 'Stop Atom' : 'Start Atom'}
                  </button>
                </div>
              </div>
            )}

            {/* PANEL 2: Startup Properties */}
            {panel === 'startup' && (
              <div className="border border-[#E4E0D8] rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#FAF8F4] border-b border-[#E4E0D8] text-[#57534E]">
                    <tr>
                      <th className="px-4 py-2 text-left">Property</th>
                      <th className="px-4 py-2 text-left">Runtime Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {[
                      ['Runtime Version', details.startupProperties.runtimeVersion],
                      ['Engine Runtime', `Node.js ${details.startupProperties.nodeVersion}`],
                      ['Operating System / Arch', details.startupProperties.osPlatform],
                      ['CPU Cores', details.startupProperties.cpuCount],
                      ['Total System Memory', `${details.startupProperties.totalMemoryMb} MB`],
                      ['Free System Memory', `${details.startupProperties.freeMemoryMb} MB`],
                      ['Current Heap Used', `${details.startupProperties.heapUsedMb} MB`],
                      ['Uptime', `${details.startupProperties.uptimeSeconds} seconds`],
                      ['System Time Zone', details.startupProperties.timeZone],
                      ['Default File Encoding', details.startupProperties.defaultEncoding],
                      ['Unlimited Strength Cryptography', details.startupProperties.unlimitedCrypto ? 'Enabled (AES-256-GCM)' : 'Disabled'],
                    ].map(([k, v]) => (
                      <tr key={String(k)}>
                        <td className="px-4 py-2 font-medium text-[#334155]">{k}</td>
                        <td className="px-4 py-2 font-mono text-[#1E293B]">{String(v)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* PANEL 3: Atom Properties */}
            {panel === 'properties' && (
              <div className="space-y-4 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Max Concurrent Executions</label>
                    <input
                      type="number"
                      value={atomProps.maxConcurrentExecutions ?? 10}
                      onChange={(e) => setAtomProps({ ...atomProps, maxConcurrentExecutions: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Purge History After (Days)</label>
                    <input
                      type="number"
                      value={atomProps.purgeHistoryDays ?? 30}
                      onChange={(e) => setAtomProps({ ...atomProps, purgeHistoryDays: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Maximum Heap Size (MB)</label>
                    <input
                      type="number"
                      value={atomProps.heapSizeMb ?? 1024}
                      onChange={(e) => setAtomProps({ ...atomProps, heapSizeMb: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Container Log Level</label>
                    <select
                      value={atomProps.logLevel || 'INFO'}
                      onChange={(e) => setAtomProps({ ...atomProps, logLevel: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    >
                      <option value="INFO">INFO</option>
                      <option value="FINE">FINE (Debug)</option>
                      <option value="WARNING">WARNING</option>
                      <option value="SEVERE">SEVERE</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 font-medium text-[#334155]">
                  <input
                    type="checkbox"
                    checked={!!atomProps.enableLowLatency}
                    onChange={(e) => setAtomProps({ ...atomProps, enableLowLatency: e.target.checked })}
                  />
                  Enable Low Latency Mode for API Services &amp; Webhooks
                </label>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={saveRuntimeSettings}
                    className="px-4 py-1.5 bg-[#2B5B84] text-white rounded font-semibold flex items-center gap-1.5"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Properties
                  </button>
                </div>
              </div>
            )}

            {/* PANEL 4: Shared Web Server */}
            {panel === 'webserver' && (
              <div className="space-y-4 p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">API Type</label>
                    <select
                      value={webServer.apiType || 'INTERMEDIATE'}
                      onChange={(e) => setWebServer({ ...webServer, apiType: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    >
                      <option value="BASIC">Basic (Web Services Server)</option>
                      <option value="INTERMEDIATE">Intermediate (REST + API Keys)</option>
                      <option value="ADVANCED">Advanced (API Management Gateway)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Authentication Type</label>
                    <select
                      value={webServer.authType || 'API_KEY_OR_OPEN'}
                      onChange={(e) => setWebServer({ ...webServer, authType: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    >
                      <option value="NONE">None (Open)</option>
                      <option value="API_KEY_OR_OPEN">API Key / Client Certificate</option>
                      <option value="BASIC_AUTH">Basic Authentication</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block font-semibold text-[#334155] mb-1">Base URL for API Requests</label>
                    <input
                      type="text"
                      value={webServer.baseUrl || ''}
                      onChange={(e) => setWebServer({ ...webServer, baseUrl: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">Max HTTP Threads</label>
                    <input
                      type="number"
                      value={webServer.maxThreads ?? 50}
                      onChange={(e) => setWebServer({ ...webServer, maxThreads: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    />
                  </div>
                  <div className="flex items-end pb-1.5">
                    <label className="flex items-center gap-2 font-medium text-[#334155]">
                      <input
                        type="checkbox"
                        checked={!!webServer.corsEnabled}
                        onChange={(e) => setWebServer({ ...webServer, corsEnabled: e.target.checked })}
                      />
                      Enable Cross-Origin Resource Sharing (CORS)
                    </label>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={saveRuntimeSettings}
                  className="px-4 py-1.5 bg-[#2B5B84] text-white rounded font-semibold flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> Save Web Server Settings
                </button>
              </div>
            )}

            {/* PANEL 5: Deployed Processes */}
            {panel === 'deployed' && (
              <div className="border border-[#E4E0D8] rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#FAF8F4] border-b border-[#E4E0D8] text-[#57534E]">
                    <tr>
                      <th className="px-4 py-2 text-left">Component</th>
                      <th className="px-4 py-2 text-left">Type</th>
                      <th className="px-4 py-2 text-left">Version</th>
                      <th className="px-4 py-2 text-left">Deployed At</th>
                      <th className="px-4 py-2 text-right">Execute</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {details.deployedProcesses.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-[#78716C]">
                          No active deployments on this Atom's environment. Deploy from the Deploy tab.
                        </td>
                      </tr>
                    ) : (
                      details.deployedProcesses.map((dp: any) => (
                        <tr key={dp.deployment_id}>
                          <td className="px-4 py-2.5 font-semibold text-[#1E293B]">{dp.component_name}</td>
                          <td className="px-4 py-2.5 text-[#57534E]">{dp.component_type}</td>
                          <td className="px-4 py-2.5 font-mono text-[#2B5B84]">{dp.package_version}</td>
                          <td className="px-4 py-2.5 text-[#78716C]">{new Date(dp.deployed_at).toLocaleString()}</td>
                          <td className="px-4 py-2.5 text-right">
                            {dp.component_type === 'process' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  const res = await api<any>(`/api/deployments/${dp.deployment_id}/run`, {
                                    method: 'POST',
                                  });
                                  await loadDetails(selectedRt.id);
                                  flash(`Executed "${dp.component_name}" -> ${res.status} (${res.durationMs}ms)`);
                                }}
                                className="px-2.5 py-1 bg-[#2D6A4F] text-white rounded text-[11px] font-medium inline-flex items-center gap-1"
                              >
                                <Play className="w-3 h-3" /> Execute
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* PANEL 6: Schedules */}
            {panel === 'schedules' && (
              <div className="space-y-4">
                {selectedRt.environment_id ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!schedProcId) return;
                      await api('/api/schedules', {
                        method: 'POST',
                        body: JSON.stringify({
                          environmentId: selectedRt.environment_id,
                          processId: schedProcId,
                          cronExpression: schedCron,
                        }),
                      });
                      await loadRuntimes();
                      flash('Schedule added');
                    }}
                    className="flex gap-2 p-3 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs"
                  >
                    <select
                      value={schedProcId}
                      onChange={(e) => setSchedProcId(e.target.value)}
                      className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    >
                      <option value="">-- Select Process to Schedule --</option>
                      {processes.map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={schedCron}
                      onChange={(e) => setSchedCron(e.target.value)}
                      placeholder="Cron e.g. */15 * * * *"
                      className="w-40 px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white font-mono"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 bg-[#2B5B84] text-white rounded font-semibold"
                    >
                      Add Schedule
                    </button>
                  </form>
                ) : (
                  <div className="text-xs text-[#78716C]">Attach this Atom to an Environment to manage schedules.</div>
                )}

                <div className="border border-[#E4E0D8] rounded divide-y divide-[#EFECE6]">
                  {envSchedules.length === 0 ? (
                    <div className="p-5 text-xs text-[#78716C] text-center">No schedules configured for this environment.</div>
                  ) : (
                    envSchedules.map((s) => (
                      <div key={s.id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-[#1E293B]">{s.process_name}</div>
                          <div className="text-[11px] text-[#78716C]">
                            Cron: <code>{s.cron_expression}</code> • Next Run:{' '}
                            {s.next_run_at ? new Date(s.next_run_at).toLocaleString() : '-'}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await api(`/api/schedules/${s.id}`, {
                                method: 'PATCH',
                                body: JSON.stringify({ enabled: !s.enabled }),
                              });
                              await loadRuntimes();
                            }}
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                              s.enabled ? 'bg-[#F3F8F4] text-[#2D6A4F] border border-[#C6DEC9]' : 'bg-[#FAF8F4] text-[#78716C] border border-[#E4E0D8]'
                            }`}
                          >
                            {s.enabled ? 'Running' : 'Paused'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api(`/api/schedules/${s.id}`, { method: 'DELETE' });
                              await loadRuntimes();
                            }}
                            className="text-[#9B2C2C] p-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* PANEL 7: Listeners */}
            {panel === 'listeners' && (
              <div className="border border-[#E4E0D8] rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#FAF8F4] border-b border-[#E4E0D8] text-[#57534E]">
                    <tr>
                      <th className="px-4 py-2 text-left">Status</th>
                      <th className="px-4 py-2 text-left">Listener</th>
                      <th className="px-4 py-2 text-left">Type</th>
                      <th className="px-4 py-2 text-left">Endpoint URL</th>
                      <th className="px-4 py-2 text-right">Copy</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {details.listeners.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-[#78716C]">
                          No active listeners on this runtime.
                        </td>
                      </tr>
                    ) : (
                      details.listeners.map((l: any) => (
                        <tr key={l.id}>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10.5px] font-semibold ${
                                l.status === 'LISTENING'
                                  ? 'bg-[#F3F8F4] text-[#2D6A4F]'
                                  : 'bg-[#FAF3F2] text-[#9B2C2C]'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" /> {l.status}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-semibold text-[#1E293B]">{l.name}</td>
                          <td className="px-4 py-2.5 text-[#57534E]">{l.type}</td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-[#2B5B84]">{l.url}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard.writeText(window.location.origin + l.url);
                                flash('Listener URL copied');
                              }}
                              className="p-1 text-[#57534E] hover:text-[#1E293B]"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* PANEL 8: Queue Management */}
            {panel === 'queues' && (
              <div className="space-y-4">
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newQueueName.trim()) return;
                    await api(`/api/runtimes/${selectedRt.id}/queues`, {
                      method: 'POST',
                      body: JSON.stringify({ name: newQueueName.trim(), queueType: newQueueType }),
                    });
                    setNewQueueName('');
                    await loadDetails(selectedRt.id);
                    flash('Atom Queue created');
                  }}
                  className="flex gap-2 p-3 bg-[#FAF8F4] border border-[#E4E0D8] rounded text-xs"
                >
                  <input
                    type="text"
                    placeholder="Queue Name (e.g. erp.invoices.q)"
                    value={newQueueName}
                    onChange={(e) => setNewQueueName(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white font-mono"
                  />
                  <select
                    value={newQueueType}
                    onChange={(e) => setNewQueueType(e.target.value as any)}
                    className="px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                  >
                    <option value="POINT_TO_POINT">Point-to-Point</option>
                    <option value="PUB_SUB">Publish / Subscribe</option>
                  </select>
                  <button type="submit" className="px-3.5 py-1.5 bg-[#2B5B84] text-white rounded font-semibold">
                    Create Queue
                  </button>
                </form>

                <div className="border border-[#E4E0D8] rounded overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[#FAF8F4] border-b border-[#E4E0D8] text-[#57534E]">
                      <tr>
                        <th className="px-4 py-2 text-left">Queue Name</th>
                        <th className="px-4 py-2 text-left">Type</th>
                        <th className="px-4 py-2 text-left">Messages</th>
                        <th className="px-4 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6]">
                      {details.queues.map((q: any) => (
                        <tr key={q.id}>
                          <td className="px-4 py-2.5 font-mono font-semibold text-[#1E293B]">{q.name}</td>
                          <td className="px-4 py-2.5 text-[#57534E]">{q.queue_type}</td>
                          <td className="px-4 py-2.5">{q.message_count}</td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={async () => {
                                await api(`/api/runtimes/${selectedRt.id}/queues/${q.id}/purge`, {
                                  method: 'POST',
                                });
                                await loadDetails(selectedRt.id);
                                flash(`Queue "${q.name}" purged`);
                              }}
                              className="px-2.5 py-1 border border-[#D8D3C8] bg-[#FAF8F4] rounded text-[11px] font-medium"
                            >
                              Purge Messages
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* PANEL 9: Environment Extensions (Structured Boomi Form) */}
            {panel === 'extensions' && (
              <div className="space-y-4">
                <form onSubmit={handleSaveExtension} className="p-4 bg-[#FAF8F4] border border-[#E4E0D8] rounded space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold text-[#334155] mb-1">
                      Select Connection or Process Property to Override in {details.runtime?.environment_name}
                    </label>
                    <select
                      value={extCompId}
                      onChange={(e) => {
                        const cid = e.target.value;
                        setExtCompId(cid);
                        const existing = extensions.find((x) => x.component_id === cid);
                        const comp = extensible.find((c) => c.id === cid);
                        if (existing) {
                          setExtFields(existing.values || {});
                        } else if (comp?.type === 'connection') {
                          setExtFields({
                            baseUrl: comp.config?.baseUrl || '',
                            token: '',
                            username: comp.config?.username || '',
                            password: '',
                          });
                        } else if (comp?.type === 'process_property') {
                          const map: Record<string, string> = {};
                          (comp.config?.properties || []).forEach((p: any) => {
                            map[p.key] = p.defaultValue || '';
                          });
                          setExtFields(map);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                    >
                      <option value="">-- Choose Extensible Component --</option>
                      {extensible.map((c) => (
                        <option key={c.id} value={c.id}>{c.name} ({c.type})</option>
                      ))}
                    </select>
                  </div>

                  {selectedExtComp && (
                    <div className="space-y-2.5 pt-2 border-t border-[#E4E0D8]">
                      {Object.entries(extFields).map(([k, v]) => (
                        <div key={k} className="grid grid-cols-3 gap-2 items-center">
                          <label className="font-mono font-semibold text-[#334155]">{k}</label>
                          <input
                            type={k.toLowerCase().includes('pass') || k.toLowerCase().includes('token') ? 'password' : 'text'}
                            value={v}
                            onChange={(e) => setExtFields({ ...extFields, [k]: e.target.value })}
                            className="col-span-2 px-2.5 py-1.5 border border-[#D8D3C8] rounded bg-white"
                          />
                        </div>
                      ))}
                      <button
                        type="submit"
                        className="px-4 py-1.5 bg-[#2B5B84] text-white rounded font-semibold"
                      >
                        Save Encrypted Extensions (AES-256)
                      </button>
                    </div>
                  )}
                </form>

                {extensions.length > 0 && (
                  <div className="border border-[#E4E0D8] rounded divide-y divide-[#EFECE6] text-xs">
                    {extensions.map((ex) => (
                      <div key={ex.id} className="p-3">
                        <div className="font-semibold text-[#1E293B]">{ex.component_name}</div>
                        <div className="text-[11px] font-mono text-[#57534E] mt-0.5">{JSON.stringify(ex.values)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PANEL 10: Atom Execution History */}
            {panel === 'logs' && (
              <div className="border border-[#E4E0D8] rounded overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#FAF8F4] border-b border-[#E4E0D8] text-[#57534E]">
                    <tr>
                      <th className="px-4 py-2 text-left">Process</th>
                      <th className="px-4 py-2 text-left">Mode</th>
                      <th className="px-4 py-2 text-left">Status</th>
                      <th className="px-4 py-2 text-left">In / Out</th>
                      <th className="px-4 py-2 text-left">Duration</th>
                      <th className="px-4 py-2 text-left">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFECE6]">
                    {details.recentExecutions.map((ex: any) => (
                      <tr key={ex.id}>
                        <td className="px-4 py-2 font-semibold text-[#1E293B]">{ex.process_name}</td>
                        <td className="px-4 py-2 text-[#57534E]">{ex.execution_mode}</td>
                        <td className="px-4 py-2 font-semibold">{ex.status}</td>
                        <td className="px-4 py-2">{ex.inbound_docs} / {ex.outbound_docs}</td>
                        <td className="px-4 py-2">{ex.duration_ms}ms</td>
                        <td className="px-4 py-2 text-[#78716C]">{new Date(ex.started_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Atom Modal */}
      {showNewAtom && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <form onSubmit={handleCreateAtom} className="bg-white border border-[#D8D3C8] rounded-lg shadow-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[#1E293B]">Provision New Atom / Molecule</h3>
            <input
              type="text"
              required
              placeholder="e.g. Prod Molecule - EU-West"
              value={atomName}
              onChange={(e) => setAtomName(e.target.value)}
              className="w-full px-3 py-2 border border-[#D8D3C8] rounded"
            />
            <select
              value={atomType}
              onChange={(e) => setAtomType(e.target.value as any)}
              className="w-full px-3 py-2 border border-[#D8D3C8] rounded"
            >
              <option value="ATOM">Local Atom</option>
              <option value="MOLECULE">Clustered Molecule</option>
              <option value="CLOUD">BoomiC Cloud</option>
            </select>
            <select
              value={atomEnvId}
              onChange={(e) => setAtomEnvId(e.target.value)}
              className="w-full px-3 py-2 border border-[#D8D3C8] rounded"
            >
              {environments.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.classification})</option>
              ))}
            </select>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNewAtom(false)} className="px-3 py-1.5 border border-[#D8D3C8] rounded">
                Cancel
              </button>
              <button type="submit" className="px-4 py-1.5 bg-[#2B5B84] text-white rounded font-semibold">
                Create Atom
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
