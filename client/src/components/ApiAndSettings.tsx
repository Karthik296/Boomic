import React, { useEffect, useState } from 'react';
import { Key, Trash2, Copy, Users, ShieldCheck, Activity } from 'lucide-react';
import { api } from '../api/client';
import type { Environment, Organization, Role, User } from '../types';

export const ApiManagement: React.FC<{ environments: Environment[]; organization: Organization | null }> = ({
  environments,
  organization,
}) => {
  const [keys, setKeys] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [envId, setEnvId] = useState(environments[0]?.id || '');
  const [rateLimit, setRateLimit] = useState(120);
  const [newRawKey, setNewRawKey] = useState('');

  const load = async () => {
    const [k, l] = await Promise.all([api<any[]>('/api/api-keys'), api<any[]>('/api/gateway-logs')]);
    setKeys(k);
    setLogs(l);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !envId) return;
    const res = await api<any>('/api/api-keys', {
      method: 'POST',
      body: JSON.stringify({ name: name.trim(), environmentId: envId, rateLimitPerMin: rateLimit }),
    });
    setNewRawKey(res.rawKey);
    setName('');
    await load();
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">API Management &amp; Gateway</h2>
        <p className="text-xs text-slate-500">
          Gateway Base URL: <code className="bg-slate-200 px-1.5 py-0.5 rounded">/gateway/{organization?.slug}/...</code>
        </p>
      </div>

      {newRawKey && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-center justify-between text-xs">
          <div>
            <div className="font-bold text-amber-900">Copy your API Key now (shown only once):</div>
            <code className="text-sm font-mono text-amber-800">{newRawKey}</code>
          </div>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(newRawKey)}
            className="px-3 py-1.5 bg-amber-600 text-white rounded-lg font-semibold flex items-center gap-1"
          >
            <Copy className="w-3.5 h-3.5" /> Copy
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={handleCreateKey} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <Key className="w-4 h-4 text-indigo-600" /> Issue Client API Key
          </h3>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Client Application Name"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
          />
          <select
            value={envId}
            onChange={(e) => setEnvId(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
          >
            {environments.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Rate Limit (req/min)</label>
            <input
              type="number"
              value={rateLimit}
              onChange={(e) => setRateLimit(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <button
            type="submit"
            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg"
          >
            Generate API Key
          </button>
        </form>

        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-slate-800">Active API Keys</h3>
          <div className="divide-y divide-slate-100 border rounded-lg">
            {keys.length === 0 ? (
              <div className="p-4 text-xs text-slate-400 text-center">No API keys created yet.</div>
            ) : (
              keys.map((k) => (
                <div key={k.id} className="p-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-800">{k.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Prefix: <code>{k.key_prefix}...</code> • Env: {k.environment_name} • Limit: {k.rate_limit_per_min}/min
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api(`/api/api-keys/${k.id}`, { method: 'DELETE' });
                      await load();
                    }}
                    className="text-red-500 p-1"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Gateway Request Logs */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm text-slate-800 flex items-center gap-2">
          <Activity className="w-4 h-4 text-emerald-600" /> Live API Gateway Request Logs
        </div>
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-2 text-left">Method</th>
              <th className="px-4 py-2 text-left">Path</th>
              <th className="px-4 py-2 text-left">Status</th>
              <th className="px-4 py-2 text-left">Latency</th>
              <th className="px-4 py-2 text-left">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">
                  No gateway requests recorded yet. Test an API Service endpoint in Build!
                </td>
              </tr>
            ) : (
              logs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-2.5 font-bold">{l.method}</td>
                  <td className="px-4 py-2.5 font-mono text-indigo-700">{l.path}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded font-bold ${
                        l.status_code < 400 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {l.status_code}
                    </span>
                  </td>
                  <td className="px-4 py-2.5">{l.duration_ms}ms</td>
                  <td className="px-4 py-2.5 text-slate-500">{new Date(l.created_at).toLocaleString()}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const OrgSettings: React.FC<{ user: User; organization: Organization | null }> = ({
  user,
  organization,
}) => {
  const [users, setUsers] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('developer');
  const [err, setErr] = useState('');

  const load = async () => {
    const [u, a] = await Promise.all([api<any[]>('/api/org/users'), api<any[]>('/api/org/audit-logs')]);
    setUsers(u);
    setAudits(a);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      await api('/api/org/users', {
        method: 'POST',
        body: JSON.stringify({ name, email, password, role }),
      });
      setName('');
      setEmail('');
      setPassword('');
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{organization?.name}</h2>
          <p className="text-xs text-slate-500">
            Tenant Slug: <code>{organization?.slug}</code> • Plan: <strong>{organization?.plan}</strong>
          </p>
        </div>
        <span className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold">
          Signed in as {user.name} ({user.role})
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {user.role === 'admin' && (
          <form onSubmit={handleAddUser} className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" /> Invite Team / Client User
            </h3>
            <input
              type="text"
              required
              placeholder="Full Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
            <input
              type="password"
              required
              placeholder="Temporary Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
            >
              <option value="admin">Administrator</option>
              <option value="developer">Integration Developer</option>
              <option value="operator">Runtime Operator</option>
              <option value="viewer">Read-Only Viewer</option>
            </select>
            {err && <div className="text-xs text-red-600">{err}</div>}
            <button
              type="submit"
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg"
            >
              Create User
            </button>
          </form>
        )}

        <div className={`${user.role === 'admin' ? 'lg:col-span-2' : 'lg:col-span-3'} bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3`}>
          <h3 className="text-sm font-bold text-slate-800">Organization Users &amp; RBAC Roles</h3>
          <div className="divide-y divide-slate-100 border rounded-lg">
            {users.map((u) => (
              <div key={u.id} className="p-3 flex items-center justify-between text-xs">
                <div>
                  <div className="font-bold text-slate-900">{u.name}</div>
                  <div className="text-slate-500">{u.email}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-bold uppercase text-[10px]">
                  {u.role}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 font-bold text-sm text-slate-800 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-indigo-600" /> Enterprise Audit Log
        </div>
        <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
          {audits.map((a) => (
            <div key={a.id} className="px-5 py-2.5 flex items-center justify-between text-xs">
              <div>
                <span className="font-bold text-indigo-700">{a.action}</span>{' '}
                <span className="text-slate-600">
                  by {a.user_email} on {a.resource_type} ({a.resource_id.slice(0, 8)})
                </span>
              </div>
              <span className="text-slate-400">{new Date(a.created_at).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
