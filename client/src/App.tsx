import React, { useEffect, useState } from 'react';
import {
  Layers,
  Home,
  Workflow,
  Rocket,
  Activity,
  Server,
  Globe,
  Settings,
  LogOut,
  CheckCircle2,
  ArrowRight,
  Plug,
  ArrowLeftRight,
  Building2,
} from 'lucide-react';
import { api, getToken, setToken } from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { BuildWorkspace } from './components/BuildWorkspace';
import { DeployManager } from './components/DeployManager';
import { ProcessReporting } from './components/ProcessReporting';
import { RuntimeManager } from './components/RuntimeManager';
import { ApiManagement, OrgSettings } from './components/ApiAndSettings';
import type { ComponentItem, Environment, ExecutionRecord, Folder, Organization, User } from './types';

type Service = 'home' | 'integration' | 'api' | 'settings';
type IntegrationSubTab = 'build' | 'deploy' | 'reporting' | 'runtime';

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [org, setOrg] = useState<Organization | null>(null);
  const [booting, setBooting] = useState(true);
  const [service, setService] = useState<Service>('integration');
  const [subTab, setSubTab] = useState<IntegrationSubTab>('build');

  const [folders, setFolders] = useState<Folder[]>([]);
  const [components, setComponents] = useState<ComponentItem[]>([]);
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [recentExecs, setRecentExecs] = useState<ExecutionRecord[]>([]);
  const [execStats, setExecStats] = useState<any>({});
  const [focusedExecId, setFocusedExecId] = useState<string | null>(null);

  const loadWorkspace = async () => {
    const [f, c, e, ex] = await Promise.all([
      api<Folder[]>('/api/folders'),
      api<ComponentItem[]>('/api/components'),
      api<Environment[]>('/api/environments'),
      api<{ executions: ExecutionRecord[]; stats: any }>('/api/executions?limit=10'),
    ]);
    setFolders(f);
    setComponents(c);
    setEnvironments(e);
    setRecentExecs(ex.executions);
    setExecStats(ex.stats || {});
  };

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api<{ user: User; organization: Organization }>('/api/auth/me')
      .then(async (res) => {
        setUser(res.user);
        setOrg(res.organization);
        await loadWorkspace();
      })
      .catch(() => {
        setToken(null);
      })
      .finally(() => setBooting(false));
  }, []);

  const handleAuthSuccess = async (u: User, o: Organization) => {
    setUser(u);
    setOrg(o);
    await loadWorkspace();
    setService('integration');
    setSubTab('build');
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    setOrg(null);
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#072B55] text-white text-sm">
        Loading BoomiC Enterprise Platform...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onSuccess={handleAuthSuccess} />;
  }

  const totalRuntimes = environments.reduce((acc, e) => acc + (e.runtimes?.length || 0), 0);
  const onlineRuntimes = environments.reduce(
    (acc, e) => acc + (e.runtimes?.filter((r) => r.status === 'ONLINE').length || 0),
    0
  );

  const goToIntegration = (tab: IntegrationSubTab) => {
    setService('integration');
    setSubTab(tab);
  };

  return (
    <div className="h-screen flex flex-col bg-[#F7F5F0] overflow-hidden">
      {/* Tier 1: Calm Boomi Enterprise Header — White & Warm Biscuit + Charcoal */}
      <header className="h-12 bg-[#FAF8F4] text-[#1E293B] border-b border-[#E4E0D8] px-4 flex items-center gap-6 shrink-0">
        <div
          onClick={() => setService('home')}
          className="flex items-center gap-2 cursor-pointer"
        >
          <div className="w-7 h-7 rounded bg-[#2B5B84] flex items-center justify-center">
            <Layers className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-bold tracking-tight text-[#1E293B]">boomic</span>
          <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#EFECE4] text-[#57534E] font-medium border border-[#E4E0D8]">
            Enterprise
          </span>
        </div>

        <nav className="flex items-center gap-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setService('home')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition ${
              service === 'home' ? 'bg-white text-[#1E293B] border border-[#DCD7CD] font-semibold' : 'text-[#57534E] hover:text-[#1E293B] hover:bg-[#EFECE4]'
            }`}
          >
            <Home className="w-3.5 h-3.5" /> Home
          </button>
          <button
            type="button"
            onClick={() => setService('integration')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition ${
              service === 'integration' ? 'bg-[#2B5B84] text-white font-semibold' : 'text-[#57534E] hover:text-[#1E293B] hover:bg-[#EFECE4]'
            }`}
          >
            <Workflow className="w-3.5 h-3.5" /> Integration
          </button>
          <button
            type="button"
            onClick={() => setService('api')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition ${
              service === 'api' ? 'bg-[#2B5B84] text-white font-semibold' : 'text-[#57534E] hover:text-[#1E293B] hover:bg-[#EFECE4]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" /> API Management
          </button>
          <button
            type="button"
            onClick={() => setService('settings')}
            className={`px-3 py-1.5 rounded flex items-center gap-1.5 transition ${
              service === 'settings' ? 'bg-[#2B5B84] text-white font-semibold' : 'text-[#57534E] hover:text-[#1E293B] hover:bg-[#EFECE4]'
            }`}
          >
            <Settings className="w-3.5 h-3.5" /> Settings
          </button>
        </nav>

        <div className="ml-auto flex items-center gap-3 text-xs">
          <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded bg-white border border-[#E4E0D8] text-[#475569]">
            <Building2 className="w-3.5 h-3.5 text-[#78716C]" />
            <span className="font-medium">{org?.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-[#EFECE4] border border-[#D4CFC5] text-[#1E293B] flex items-center justify-center text-[11px] font-bold">
              {(user.name || 'US').slice(0, 2).toUpperCase()}
            </div>
            <span className="hidden sm:inline text-[#334155] font-medium">{user.name}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="p-1.5 rounded text-[#57534E] hover:text-[#1E293B] hover:bg-[#EFECE4]"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Tier 2: Boomi Integration Sub-Navigation Bar */}
      <div className="h-9 bg-white border-b border-[#E4E0D8] px-4 flex items-center gap-1 shrink-0">
        {service === 'integration' ? (
          <>
            {[
              { id: 'build' as const, label: 'Build', icon: Workflow },
              { id: 'deploy' as const, label: 'Deploy', icon: Rocket },
              { id: 'reporting' as const, label: 'Process Reporting', icon: Activity },
              { id: 'runtime' as const, label: 'Atom Management', icon: Server },
            ].map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`h-full px-3.5 text-xs font-medium flex items-center gap-1.5 border-b-2 transition ${
                    active
                      ? 'border-[#2B5B84] text-[#2B5B84] font-semibold'
                      : 'border-transparent text-[#57534E] hover:text-[#1E293B]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </>
        ) : (
          <div className="text-xs font-medium text-[#57534E]">
            {service === 'home' && 'Platform Home'}
            {service === 'api' && 'API Management • Gateway & Keys'}
            {service === 'settings' && 'Account Information, Users & Audit Logs'}
          </div>
        )}
      </div>

      {/* Main Content */}
      <main
        className={`flex-1 min-h-0 flex flex-col ${
          service === 'integration' && subTab === 'build' ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {service === 'home' && (
          <div className="p-6 max-w-7xl mx-auto space-y-6">
            <div className="bg-white rounded-xl border border-[#D8E0E8] p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold text-[#072B55]">
                  Welcome to BoomiC Enterprise Platform
                </h1>
                <p className="text-xs text-slate-500 mt-1">
                  Account: <strong>{org?.name}</strong> • Build integrations, deploy packages to Atoms, and monitor real-time executions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => goToIntegration('build')}
                className="px-4 py-2 bg-[#0176D3] hover:bg-[#015ba3] text-white rounded text-xs font-semibold flex items-center gap-1.5 self-start"
              >
                Go to Integration Build <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Boomi Service Quick Cards */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div
                onClick={() => goToIntegration('build')}
                className="bg-white rounded-xl border border-[#D8E0E8] p-5 hover:border-[#0176D3] cursor-pointer transition shadow-xs"
              >
                <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3">
                  <Workflow className="w-5 h-5" />
                </div>
                <div className="font-bold text-sm text-slate-900">Build Integrations</div>
                <div className="text-xs text-slate-500 mt-1">
                  {components.length} components ({components.filter((c) => c.type === 'process').length} processes)
                </div>
              </div>

              <div
                onClick={() => goToIntegration('deploy')}
                className="bg-white rounded-xl border border-[#D8E0E8] p-5 hover:border-[#0176D3] cursor-pointer transition shadow-xs"
              >
                <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center mb-3">
                  <Rocket className="w-5 h-5" />
                </div>
                <div className="font-bold text-sm text-slate-900">Package &amp; Deploy</div>
                <div className="text-xs text-slate-500 mt-1">
                  {environments.length} Environments configured
                </div>
              </div>

              <div
                onClick={() => goToIntegration('reporting')}
                className="bg-white rounded-xl border border-[#D8E0E8] p-5 hover:border-[#0176D3] cursor-pointer transition shadow-xs"
              >
                <div className="w-9 h-9 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center mb-3">
                  <Activity className="w-5 h-5" />
                </div>
                <div className="font-bold text-sm text-slate-900">Process Reporting</div>
                <div className="text-xs text-slate-500 mt-1">
                  {execStats.total ?? 0} executions ({execStats.success_count ?? 0} succeeded)
                </div>
              </div>

              <div
                onClick={() => goToIntegration('runtime')}
                className="bg-white rounded-xl border border-[#D8E0E8] p-5 hover:border-[#0176D3] cursor-pointer transition shadow-xs"
              >
                <div className="w-9 h-9 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center mb-3">
                  <Server className="w-5 h-5" />
                </div>
                <div className="font-bold text-sm text-slate-900">Atom Management</div>
                <div className="text-xs text-slate-500 mt-1">
                  {onlineRuntimes} / {totalRuntimes} Runtimes Online
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white rounded-xl border border-[#D8E0E8] shadow-xs overflow-hidden">
                <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-sm text-[#072B55]">Recent Process Executions</span>
                  <button
                    type="button"
                    onClick={() => goToIntegration('reporting')}
                    className="text-xs text-[#0176D3] font-semibold hover:underline"
                  >
                    Open Process Reporting
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {recentExecs.map((ex) => (
                    <div
                      key={ex.id}
                      onClick={() => {
                        setFocusedExecId(ex.id);
                        goToIntegration('reporting');
                      }}
                      className="px-5 py-3 flex items-center justify-between text-xs hover:bg-slate-50 cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <CheckCircle2
                          className={`w-4 h-4 ${
                            ex.status === 'SUCCESS' ? 'text-emerald-600' : 'text-red-500'
                          }`}
                        />
                        <div>
                          <div className="font-bold text-slate-900">{ex.process_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {ex.execution_mode} • {ex.environment_name || 'Test'} • {ex.triggered_by}
                          </div>
                        </div>
                      </div>
                      <div className="text-right text-slate-500">
                        <div>
                          In: {ex.inbound_docs} / Out: {ex.outbound_docs}
                        </div>
                        <div className="text-[11px]">{ex.duration_ms}ms</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-[#D8E0E8] p-5 shadow-xs space-y-3">
                <div className="font-bold text-sm text-[#072B55]">Boomi Flow Guide</div>
                <div className="text-xs text-slate-600 space-y-2.5">
                  <div className="flex gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0176D3] text-white font-bold flex items-center justify-center shrink-0 text-[10px]">1</span>
                    <span><strong>Build:</strong> Create Connections, Operations, Profiles, Maps, and wire them in a Process Canvas.</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0176D3] text-white font-bold flex items-center justify-center shrink-0 text-[10px]">2</span>
                    <span><strong>Test:</strong> Click <strong>Test</strong> inside any Process to trace every shape &amp; document live.</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0176D3] text-white font-bold flex items-center justify-center shrink-0 text-[10px]">3</span>
                    <span><strong>Package &amp; Deploy:</strong> Create a Packaged Component and deploy to Development or Production.</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-5 h-5 rounded-full bg-[#0176D3] text-white font-bold flex items-center justify-center shrink-0 text-[10px]">4</span>
                    <span><strong>Manage:</strong> Schedule cron jobs, set Environment Extensions, and inspect Process Reporting.</span>
                  </div>
                </div>
                <div className="pt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => goToIntegration('build')}
                    className="flex-1 py-2 bg-[#0176D3] text-white rounded text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <Plug className="w-3.5 h-3.5" /> Open Canvas
                  </button>
                  <button
                    type="button"
                    onClick={() => setService('api')}
                    className="flex-1 py-2 border border-slate-300 text-slate-700 rounded text-xs font-semibold flex items-center justify-center gap-1"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" /> APIs
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {service === 'integration' && subTab === 'build' && (
          <BuildWorkspace
            folders={folders}
            components={components}
            environments={environments}
            organization={org}
            onRefresh={loadWorkspace}
            onCreatedPackage={() => setSubTab('deploy')}
          />
        )}

        {service === 'integration' && subTab === 'deploy' && (
          <DeployManager
            components={components}
            environments={environments}
            onExecuted={(execId) => {
              setFocusedExecId(execId);
              setSubTab('reporting');
            }}
          />
        )}

        {service === 'integration' && subTab === 'reporting' && (
          <ProcessReporting initialExecutionId={focusedExecId} />
        )}

        {service === 'integration' && subTab === 'runtime' && (
          <RuntimeManager
            environments={environments}
            components={components}
            onRefresh={loadWorkspace}
          />
        )}

        {service === 'api' && <ApiManagement environments={environments} organization={org} />}

        {service === 'settings' && <OrgSettings user={user} organization={org} />}
      </main>
    </div>
  );
}

export default App;
