import React, { useEffect, useState } from 'react';
import { Package, Rocket, Play, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../api/client';
import type { ComponentItem, Environment } from '../types';

interface Props {
  components: ComponentItem[];
  environments: Environment[];
  onExecuted: (executionId: string) => void;
}

export const DeployManager: React.FC<Props> = ({ components, environments, onExecuted }) => {
  const [packages, setPackages] = useState<any[]>([]);
  const [deployments, setDeployments] = useState<any[]>([]);
  const [selectedPkgId, setSelectedPkgId] = useState('');
  const [selectedEnvId, setSelectedEnvId] = useState(environments[0]?.id || '');
  const [deployNotes, setDeployNotes] = useState('');
  const [msg, setMsg] = useState('');

  // Quick package creator
  const [newCompId, setNewCompId] = useState('');
  const [newVersion, setNewVersion] = useState('v1.0.0');

  const load = async () => {
    const [p, d] = await Promise.all([api<any[]>('/api/packages'), api<any[]>('/api/deployments')]);
    setPackages(p);
    setDeployments(d);
    if (!selectedPkgId && p[0]) setSelectedPkgId(p[0].id);
    if (!selectedEnvId && environments[0]) setSelectedEnvId(environments[0].id);
  };

  useEffect(() => {
    void load();
  }, [environments.length]);

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    await api('/api/deployments', {
      method: 'POST',
      body: JSON.stringify({
        packagedComponentId: selectedPkgId,
        environmentId: selectedEnvId,
        notes: deployNotes,
      }),
    });
    setDeployNotes('');
    setMsg('Deployed successfully!');
    await load();
  };

  const handleCreatePkg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompId) return;
    await api('/api/packages', {
      method: 'POST',
      body: JSON.stringify({ componentId: newCompId, packageVersion: newVersion, notes: 'Packaged from Deploy console' }),
    });
    await load();
  };

  const handleRunDeployment = async (depId: string) => {
    const res = await api<any>(`/api/deployments/${depId}/run`, { method: 'POST' });
    setMsg(`Executed job (${res.status}) in ${res.durationMs}ms`);
    onExecuted(res.executionId);
  };

  const deployable = components.filter((c) => c.type === 'process' || c.type === 'api_service');

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Deployments &amp; Packaged Components</h2>
          <p className="text-xs text-slate-500">
            Package immutable process snapshots and deploy them across Development, QA, and Production environments.
          </p>
        </div>
        {msg && (
          <div className="px-3 py-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold rounded-lg">
            {msg}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Package */}
        <form onSubmit={handleCreatePkg} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Package className="w-4 h-4 text-amber-600" /> Create Packaged Component
          </h3>
          <div className="grid grid-cols-3 gap-3">
            <select
              value={newCompId}
              onChange={(e) => setNewCompId(e.target.value)}
              className="col-span-2 px-3 py-2 border border-slate-300 rounded-lg text-xs"
            >
              <option value="">-- Select Process or API Service --</option>
              {deployable.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({c.type})</option>
              ))}
            </select>
            <input
              type="text"
              value={newVersion}
              onChange={(e) => setNewVersion(e.target.value)}
              placeholder="v1.0.0"
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg"
          >
            Package Component
          </button>
        </form>

        {/* Deploy Package */}
        <form onSubmit={handleDeploy} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Rocket className="w-4 h-4 text-indigo-600" /> Deploy Package to Environment
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <select
              value={selectedPkgId}
              onChange={(e) => setSelectedPkgId(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
            >
              <option value="">-- Select Package --</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.component_name} ({p.package_version})
                </option>
              ))}
            </select>
            <select
              value={selectedEnvId}
              onChange={(e) => setSelectedEnvId(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
            >
              {environments.map((e) => (
                <option key={e.id} value={e.id}>{e.name} ({e.classification})</option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={deployNotes}
              onChange={(e) => setDeployNotes(e.target.value)}
              placeholder="Deployment notes..."
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg"
            >
              Deploy Now
            </button>
          </div>
        </form>
      </div>

      {/* Deployments Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm text-slate-800">
          Environment Deployments
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2.5 text-left">Status</th>
              <th className="px-4 py-2.5 text-left">Component</th>
              <th className="px-4 py-2.5 text-left">Package Version</th>
              <th className="px-4 py-2.5 text-left">Environment</th>
              <th className="px-4 py-2.5 text-left">Deployed At</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {deployments.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  {d.active ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                      <Clock className="w-3 h-3" /> Superseded
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 font-semibold text-slate-800">
                  {d.component_name} <span className="text-slate-400">({d.component_type})</span>
                </td>
                <td className="px-4 py-3 font-mono text-indigo-700">{d.package_version}</td>
                <td className="px-4 py-3">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      d.classification === 'PROD' ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    {d.environment_name}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-500">{new Date(d.deployed_at).toLocaleString()}</td>
                <td className="px-4 py-3 text-right">
                  {d.active === 1 && d.component_type === 'process' && (
                    <button
                      type="button"
                      onClick={() => handleRunDeployment(d.id)}
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md font-semibold inline-flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" /> Run Job
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
