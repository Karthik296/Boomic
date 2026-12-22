import React, { useMemo, useState } from 'react';
import {
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Plus,
  Search,
  Save,
  Play,
  Package,
  History,
  Trash2,
  X,
  Workflow,
  Plug,
  Settings2,
  FileCode2,
  ArrowLeftRight,
  Table2,
  Sliders,
  Globe,
  CheckCircle2,
  AlertCircle,
  ChevronRight,
  ChevronDown,
  Link2,
} from 'lucide-react';
import { api } from '../api/client';
import { ProcessCanvas } from './ProcessCanvas';
import { BoomiMapEditor } from './BoomiMapEditor';
import {
  ApiServiceEditor,
  ConnectionEditor,
  CrossReferenceEditor,
  OperationEditor,
  ProcessPropertyEditor,
  ProfileEditor,
} from './ComponentEditors';
import type {
  ComponentItem,
  ComponentType,
  Environment,
  ExecutionStep,
  Folder,
  Organization,
} from '../types';

const COMP_TYPE_META: Record<
  ComponentType,
  { label: string; short: string; badgeBg: string; color: string; icon: React.ComponentType<any>; defaultConfig: () => any }
> = {
  process: {
    label: 'Process',
    short: 'P',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: Workflow,
    defaultConfig: () => ({
      mode: 'GENERAL',
      nodes: [
        { id: 'n-start', type: 'start', label: 'Start', x: 140, y: 180, config: { startMode: 'no_data' } },
      ],
      edges: [],
    }),
  },
  connection: {
    label: 'Connection',
    short: 'C',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: Plug,
    defaultConfig: () => ({ connectorKind: 'http_rest', baseUrl: 'https://jsonplaceholder.typicode.com', authType: 'none' }),
  },
  operation: {
    label: 'Operation',
    short: 'O',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: Settings2,
    defaultConfig: () => ({ connectorKind: 'http_rest', action: 'GET', resourcePath: '/posts/1' }),
  },
  profile: {
    label: 'Profile',
    short: 'Pr',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: FileCode2,
    defaultConfig: () => ({ format: 'JSON', fields: [{ id: 'id', name: 'id', dataType: 'string' }] }),
  },
  map: {
    label: 'Map',
    short: 'M',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: ArrowLeftRight,
    defaultConfig: () => ({ sourceProfileId: '', targetProfileId: '', functions: [], mappings: [] }),
  },
  cross_reference: {
    label: 'Cross Reference Table',
    short: 'XR',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: Table2,
    defaultConfig: () => ({ columns: ['Key', 'Value'], rows: [['US', 'USD']] }),
  },
  process_property: {
    label: 'Process Property',
    short: 'PP',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: Sliders,
    defaultConfig: () => ({ properties: [{ key: 'API_TIMEOUT', label: 'API Timeout', dataType: 'number', defaultValue: '15000' }] }),
  },
  api_service: {
    label: 'API Service',
    short: 'API',
    badgeBg: 'bg-[#ECE8DF] text-[#334155] border border-[#D4CFC5]',
    color: 'text-[#334155]',
    icon: Globe,
    defaultConfig: () => ({ title: 'New API Service', version: '1.0.0', basePath: '/custom/v1', endpoints: [] }),
  },
};

interface Props {
  folders: Folder[];
  components: ComponentItem[];
  environments: Environment[];
  organization: Organization | null;
  onRefresh: () => Promise<void>;
  onCreatedPackage: () => void;
}

export const BuildWorkspace: React.FC<Props> = ({
  folders,
  components,
  environments,
  organization,
  onRefresh,
  onCreatedPackage,
}) => {
  const [search, setSearch] = useState('');
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());
  const [openTabs, setOpenTabs] = useState<string[]>(() => {
    const firstProc = components.find((c) => c.type === 'process');
    return firstProc ? [firstProc.id] : [];
  });
  const [activeTabId, setActiveTabId] = useState<string | null>(() => {
    const firstProc = components.find((c) => c.type === 'process');
    return firstProc ? firstProc.id : null;
  });
  const [drafts, setDrafts] = useState<Record<string, ComponentItem>>({});
  const [dirtyIds, setDirtyIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Test mode state
  const [testEnvId, setTestEnvId] = useState<string>(environments[0]?.id || '');
  const [testing, setTesting] = useState(false);
  const [selectedTestStepId, setSelectedTestStepId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{
    executionId: string;
    status: string;
    durationMs: number;
    steps: ExecutionStep[];
    errorMessage?: string;
  } | null>(null);

  // Modals
  const [showNewComp, setShowNewComp] = useState(false);
  const [newCompType, setNewCompType] = useState<ComponentType>('process');
  const [newCompName, setNewCompName] = useState('');
  const [newCompFolder, setNewCompFolder] = useState(folders[0]?.id || '');

  const [showPkgModal, setShowPkgModal] = useState(false);
  const [pkgVersion, setPkgVersion] = useState('v1.0.1');
  const [pkgNotes, setPkgNotes] = useState('');

  const [historyModal, setHistoryModal] = useState<{
    compId: string;
    revisions: any[];
    whereUsed: any[];
  } | null>(null);

  const toggleFolder = (folderId: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  };

  const openComponent = (comp: ComponentItem) => {
    if (!openTabs.includes(comp.id)) {
      setOpenTabs((prev) => [...prev, comp.id]);
    }
    setActiveTabId(comp.id);
    setTestResult(null);
    setSelectedTestStepId(null);
  };

  const closeTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = openTabs.filter((t) => t !== id);
    setOpenTabs(next);
    if (activeTabId === id) {
      setActiveTabId(next[next.length - 1] || null);
    }
  };

  const activeComponent = useMemo(() => {
    if (!activeTabId) return null;
    if (drafts[activeTabId]) return drafts[activeTabId];
    return components.find((c) => c.id === activeTabId) || null;
  }, [activeTabId, drafts, components]);

  const updateDraft = (comp: ComponentItem, nextConfig: any, nextName?: string) => {
    setDrafts((prev) => ({
      ...prev,
      [comp.id]: { ...comp, name: nextName ?? comp.name, config: nextConfig },
    }));
    setDirtyIds((prev) => new Set(prev).add(comp.id));
  };

  const handleSave = async () => {
    if (!activeComponent) return;
    setSaving(true);
    setBanner(null);
    try {
      const updated = await api<ComponentItem>(`/api/components/${activeComponent.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: activeComponent.name,
          description: activeComponent.description,
          config: activeComponent.config,
          comment: 'Saved from Build Canvas',
        }),
      });
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[activeComponent.id];
        return copy;
      });
      setDirtyIds((prev) => {
        const copy = new Set(prev);
        copy.delete(activeComponent.id);
        return copy;
      });
      await onRefresh();
      setBanner({ type: 'ok', text: `Saved "${updated.name}" (Rev ${updated.current_version})` });
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTestProcess = async () => {
    if (!activeComponent || activeComponent.type !== 'process') return;
    setTesting(true);
    setBanner(null);
    try {
      if (dirtyIds.has(activeComponent.id)) {
        await handleSave();
      }
      const res = await api<any>(`/api/processes/${activeComponent.id}/test`, {
        method: 'POST',
        body: JSON.stringify({ environmentId: testEnvId || undefined }),
      });
      const detail = await api<{ steps: ExecutionStep[] }>(`/api/executions/${res.executionId}`);
      setTestResult({
        executionId: res.executionId,
        status: res.status,
        durationMs: res.durationMs,
        steps: detail.steps || [],
        errorMessage: res.errorMessage,
      });
      setSelectedTestStepId(detail.steps?.[0]?.id || null);
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleCreateFolder = async () => {
    const name = window.prompt('New Folder Name:');
    if (!name?.trim()) return;
    await api('/api/folders', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
    await onRefresh();
  };

  const handleCreateComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompName.trim()) return;
    const created = await api<ComponentItem>('/api/components', {
      method: 'POST',
      body: JSON.stringify({
        folderId: newCompFolder || folders[0]?.id,
        type: newCompType,
        name: newCompName.trim(),
        config: COMP_TYPE_META[newCompType].defaultConfig(),
      }),
    });
    setShowNewComp(false);
    setNewCompName('');
    await onRefresh();
    openComponent(created);
  };

  const quickCreateComponent = async (
    type: ComponentType,
    name: string,
    extraConfig?: any
  ): Promise<ComponentItem | null> => {
    try {
      const baseCfg = COMP_TYPE_META[type].defaultConfig();
      const created = await api<ComponentItem>('/api/components', {
        method: 'POST',
        body: JSON.stringify({
          folderId: folders[0]?.id,
          type,
          name,
          config: { ...baseCfg, ...(extraConfig || {}) },
        }),
      });
      await onRefresh();
      return created;
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
      return null;
    }
  };

  const openComponentById = async (id: string) => {
    const found = components.find((c) => c.id === id);
    if (found) {
      openComponent(found);
      return;
    }
    try {
      const fetched = await api<ComponentItem>(`/api/components/${id}`);
      openComponent(fetched);
    } catch {
      // ignore
    }
  };

  const handleDeleteComponent = async (comp: ComponentItem) => {
    if (!window.confirm(`Delete "${comp.name}"?`)) return;
    try {
      await api(`/api/components/${comp.id}`, { method: 'DELETE' });
      setOpenTabs((prev) => prev.filter((id) => id !== comp.id));
      if (activeTabId === comp.id) setActiveTabId(null);
      await onRefresh();
    } catch (err: any) {
      setBanner({ type: 'err', text: err.message });
    }
  };

  const openRevisionsAndWhereUsed = async (compId: string) => {
    const [revisions, whereUsed] = await Promise.all([
      api<any[]>(`/api/components/${compId}/revisions`),
      api<any[]>(`/api/components/${compId}/where-used`),
    ]);
    setHistoryModal({ compId, revisions, whereUsed });
  };

  const handleCreatePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeComponent) return;
    await api('/api/packages', {
      method: 'POST',
      body: JSON.stringify({
        componentId: activeComponent.id,
        packageVersion: pkgVersion,
        notes: pkgNotes,
      }),
    });
    setShowPkgModal(false);
    setPkgNotes('');
    setBanner({ type: 'ok', text: `Packaged "${activeComponent.name}" as ${pkgVersion}` });
    onCreatedPackage();
  };

  const filteredComponents = components.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  const selectedTestStep = testResult?.steps.find((s) => s.id === selectedTestStepId) || testResult?.steps[0];

  return (
    <div className="flex flex-1 min-h-0 h-full overflow-hidden bg-[#F7F5F0]">
      {/* Boomi Left Component Explorer — Warm Biscuit */}
      <aside className="w-[260px] bg-[#FAF8F4] border-r border-[#E4E0D8] flex flex-col shrink-0">
        <div className="p-3 border-b border-[#E4E0D8] bg-[#F5F2EB] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1E293B]">Component Explorer</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleCreateFolder}
                title="New Folder"
                className="p-1 rounded hover:bg-white text-[#475569]"
              >
                <FolderPlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setNewCompFolder(folders[0]?.id || '');
                  setShowNewComp(true);
                }}
                className="px-2.5 py-1 bg-[#2B5B84] text-white rounded text-[11px] font-medium flex items-center gap-1 hover:bg-[#214768]"
              >
                <Plus className="w-3 h-3" /> New
              </button>
            </div>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter components..."
              className="w-full pl-8 pr-2.5 py-1.5 bg-white border border-[#DCD7CD] rounded text-xs outline-none focus:border-[#2B5B84]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {folders.map((folder) => {
            const items = filteredComponents.filter((c) => c.folder_id === folder.id);
            const isCollapsed = collapsedFolders.has(folder.id);
            return (
              <div key={folder.id}>
                <div
                  onClick={() => toggleFolder(folder.id)}
                  className="group flex items-center gap-1.5 px-1.5 py-1 rounded hover:bg-[#EFECE4] cursor-pointer text-xs font-medium text-[#334155]"
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#78716C] shrink-0" />
                  )}
                  {isCollapsed ? (
                    <FolderIcon className="w-3.5 h-3.5 text-[#8C7A5B] shrink-0" />
                  ) : (
                    <FolderOpen className="w-3.5 h-3.5 text-[#8C7A5B] shrink-0" />
                  )}
                  <span className="truncate flex-1">{folder.name}</span>
                  <button
                    type="button"
                    title="New component in folder"
                    onClick={(e) => {
                      e.stopPropagation();
                      setNewCompFolder(folder.id);
                      setShowNewComp(true);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white text-[#2B5B84]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                {!isCollapsed && (
                  <div className="pl-5 mt-0.5 space-y-0.5">
                    {items.map((comp) => {
                      const meta = COMP_TYPE_META[comp.type] || COMP_TYPE_META.process;
                      const isActive = activeTabId === comp.id;
                      return (
                        <div
                          key={comp.id}
                          onClick={() => openComponent(comp)}
                          className={`flex items-center gap-2 px-2 py-1 rounded cursor-pointer text-xs transition ${
                            isActive
                              ? 'bg-white text-[#1E293B] font-semibold border border-[#DCD7CD] shadow-2xs'
                              : 'text-[#475569] hover:bg-[#EFECE4]'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-[3px] ${meta.badgeBg} text-[9px] font-bold flex items-center justify-center shrink-0`}
                          >
                            {meta.short}
                          </span>
                          <span className="truncate flex-1">{comp.name}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Center Build Tabs + Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Tab Strip — Warm Biscuit Bar */}
        <div className="bg-[#F2EFE8] border-b border-[#E4E0D8] flex items-end px-2 pt-1.5 gap-1 overflow-x-auto">
          {openTabs.map((id) => {
            const c = drafts[id] || components.find((x) => x.id === id);
            if (!c) return null;
            const meta = COMP_TYPE_META[c.type] || COMP_TYPE_META.process;
            const isActive = id === activeTabId;
            const isDirty = dirtyIds.has(id);
            return (
              <div
                key={id}
                onClick={() => setActiveTabId(id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-t text-xs cursor-pointer border-t border-x max-w-[230px] ${
                  isActive
                    ? 'bg-white border-[#E4E0D8] font-semibold text-[#1E293B] -mb-px pb-2'
                    : 'bg-[#E9E4DA] border-transparent text-[#57534E] hover:bg-[#FAF8F4]'
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-[3px] ${meta.badgeBg} text-[9px] font-bold flex items-center justify-center shrink-0`}
                >
                  {meta.short}
                </span>
                <span className="truncate">{c.name}{isDirty ? ' *' : ''}</span>
                <button
                  type="button"
                  onClick={(e) => closeTab(id, e)}
                  className="ml-1 text-[#78716C] hover:text-[#1E293B]"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {activeComponent ? (
          <>
            {/* Component Action Bar — Clean White & Biscuit */}
            <div className="bg-white border-b border-[#E4E0D8] px-4 py-2 flex items-center gap-2.5 flex-wrap">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={activeComponent.name}
                  onChange={(e) => updateDraft(activeComponent, activeComponent.config, e.target.value)}
                  className="text-sm font-semibold text-[#1E293B] border-b border-transparent hover:border-[#D4CFC5] focus:border-[#2B5B84] outline-none px-1 py-0.5 min-w-[210px]"
                />
                <span className="text-[11px] px-2 py-0.5 rounded bg-[#FAF8F4] text-[#57534E] font-medium border border-[#E4E0D8]">
                  Rev {activeComponent.current_version}
                </span>
              </div>

              {banner && (
                <span
                  className={`text-xs px-2.5 py-1 rounded font-medium ${
                    banner.type === 'ok'
                      ? 'bg-[#F3F8F4] text-[#2D5A38] border border-[#C6DEC9]'
                      : 'bg-[#FAF3F2] text-[#9B2C2C] border border-[#E5C5C3]'
                  }`}
                >
                  {banner.text}
                </span>
              )}

              <div className="ml-auto flex items-center gap-2">
                {activeComponent.type === 'process' && (
                  <div className="flex items-center border border-[#7EA886] rounded overflow-hidden">
                    <select
                      value={testEnvId}
                      onChange={(e) => setTestEnvId(e.target.value)}
                      className="px-2 py-1 bg-[#FAF8F4] text-xs text-[#334155] border-r border-[#E4E0D8] outline-none"
                    >
                      {environments.map((env) => (
                        <option key={env.id} value={env.id}>{env.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleTestProcess}
                      disabled={testing}
                      className="px-3 py-1 bg-[#2D6A4F] hover:bg-[#23533D] text-white text-xs font-medium flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" /> {testing ? 'Testing...' : 'Test'}
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="px-3 py-1.5 text-xs font-medium bg-[#2B5B84] hover:bg-[#214768] text-white rounded flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save'}
                </button>

                {(activeComponent.type === 'process' || activeComponent.type === 'api_service') && (
                  <button
                    type="button"
                    onClick={() => setShowPkgModal(true)}
                    className="px-3 py-1.5 text-xs font-medium bg-[#FAF8F4] hover:bg-[#F2EFE8] text-[#334155] border border-[#D8D3C8] rounded flex items-center gap-1.5"
                  >
                    <Package className="w-3.5 h-3.5 text-[#57534E]" /> Create Packaged Component
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openRevisionsAndWhereUsed(activeComponent.id)}
                  className="px-2.5 py-1.5 text-xs font-medium text-[#334155] bg-[#FAF8F4] hover:bg-[#F2EFE8] border border-[#D8D3C8] rounded flex items-center gap-1"
                >
                  <History className="w-3.5 h-3.5" /> Revisions
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteComponent(activeComponent)}
                  title="Delete Component"
                  className="p-1.5 text-[#78716C] hover:text-[#9B2C2C] hover:bg-[#FAF3F2] rounded border border-transparent hover:border-[#E5C5C3]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Canvas / Editor Area */}
            <div className="flex-1 min-h-0 flex flex-col">
              <div
                className={`flex-1 min-h-0 ${
                  activeComponent.type === 'process' ? 'flex flex-col overflow-hidden' : 'overflow-auto'
                }`}
              >
                {activeComponent.type === 'process' && (
                  <ProcessCanvas
                    key={activeComponent.id}
                    config={activeComponent.config}
                    components={components}
                    testSteps={testResult?.steps}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                    onOpenComponent={openComponentById}
                    onCreateComponent={quickCreateComponent}
                  />
                )}
                {activeComponent.type === 'connection' && (
                  <ConnectionEditor
                    component={activeComponent}
                    allComponents={components}
                    organization={organization}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                  />
                )}
                {activeComponent.type === 'operation' && (
                  <OperationEditor
                    component={activeComponent}
                    allComponents={components}
                    organization={organization}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                  />
                )}
                {activeComponent.type === 'profile' && (
                  <ProfileEditor
                    component={activeComponent}
                    allComponents={components}
                    organization={organization}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                  />
                )}
                {activeComponent.type === 'map' && (
                  <BoomiMapEditor
                    component={activeComponent}
                    allComponents={components}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                    onOpenComponent={openComponentById}
                    onCreateComponent={quickCreateComponent}
                  />
                )}
                {activeComponent.type === 'cross_reference' && (
                  <CrossReferenceEditor
                    component={activeComponent}
                    allComponents={components}
                    organization={organization}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                  />
                )}
                {activeComponent.type === 'process_property' && (
                  <ProcessPropertyEditor
                    component={activeComponent}
                    allComponents={components}
                    organization={organization}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                  />
                )}
                {activeComponent.type === 'api_service' && (
                  <ApiServiceEditor
                    component={activeComponent}
                    allComponents={components}
                    organization={organization}
                    onChange={(nextCfg) => updateDraft(activeComponent, nextCfg)}
                  />
                )}
              </div>

              {/* Boomi Bottom Test Results Split-Pane Drawer */}
              {testResult && activeComponent.type === 'process' && (
                <div className="h-56 bg-white border-t border-[#D8D3C8] flex flex-col shrink-0">
                  <div className="px-4 py-1.5 bg-[#FAF8F4] border-b border-[#E4E0D8] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-3">
                      {testResult.status === 'SUCCESS' ? (
                        <span className="flex items-center gap-1.5 text-[#2D6A4F] font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Test Execution Complete ({testResult.durationMs}ms)
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-[#9B2C2C] font-semibold">
                          <AlertCircle className="w-3.5 h-3.5" /> Test Error: {testResult.errorMessage}
                        </span>
                      )}
                    </div>
                    <button type="button" onClick={() => setTestResult(null)} className="text-[#78716C] hover:text-[#1E293B]">
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex-1 min-h-0 grid grid-cols-12">
                    {/* Left: Shape Steps List */}
                    <div className="col-span-4 border-r border-[#E4E0D8] overflow-y-auto divide-y divide-[#F0EDE6]">
                      {testResult.steps.map((s) => (
                        <div
                          key={s.id}
                          onClick={() => setSelectedTestStepId(s.id)}
                          className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between ${
                            selectedTestStep?.id === s.id ? 'bg-[#FAF8F4] font-semibold text-[#1E293B]' : 'hover:bg-[#FAF8F4]/60 text-[#475569]'
                          }`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            {s.status === 'SUCCESS' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0" />
                            ) : (
                              <AlertCircle className="w-3.5 h-3.5 text-[#9B2C2C] shrink-0" />
                            )}
                            <span className="truncate">{s.shape_name}</span>
                          </div>
                          <span className="text-[11px] text-[#78716C] shrink-0">
                            {s.docs_in} → {s.docs_out} ({s.duration_ms}ms)
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Right: Step Logs & Document Data */}
                    <div className="col-span-8 p-3 overflow-y-auto bg-[#FAF8F4]/50 space-y-2 text-xs">
                      {selectedTestStep ? (
                        <>
                          <div className="font-semibold text-[#1E293B]">
                            Shape Logs — {selectedTestStep.shape_name} ({selectedTestStep.shape_type})
                          </div>
                          <div className="bg-white border border-[#E4E0D8] rounded p-2 font-mono text-[11px] text-[#334155] space-y-0.5">
                            {selectedTestStep.logs.map((l, i) => (
                              <div key={i}>{l}</div>
                            ))}
                          </div>
                          {selectedTestStep.sampleDocs.length > 0 && (
                            <div>
                              <div className="font-semibold text-[#334155] mb-1">
                                Sample Document Data ({selectedTestStep.sampleDocs.length} doc)
                              </div>
                              <pre className="p-2.5 bg-white border border-[#E4E0D8] text-[#1E293B] rounded text-[11px] overflow-x-auto max-h-28 font-mono">
                                {JSON.stringify(selectedTestStep.sampleDocs[0], null, 2)}
                              </pre>
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-[#78716C]">Select a shape on the left to inspect logs &amp; documents.</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Boomi Build Welcome Screen when no tab is open */
          <div className="flex-1 flex items-center justify-center p-8 overflow-y-auto bg-[#FAF8F4]">
            <div className="max-w-2xl w-full bg-white rounded-lg border border-[#E4E0D8] p-8 shadow-2xs space-y-6">
              <div>
                <h2 className="text-lg font-bold text-[#1E293B]">Welcome to BoomiC Build</h2>
                <p className="text-xs text-[#64748B] mt-1">
                  Select a component from the Component Explorer on the left, or create a new component below:
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {(['process', 'connection', 'map', 'profile'] as ComponentType[]).map((t) => {
                  const meta = COMP_TYPE_META[t];
                  const Icon = meta.icon;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setNewCompType(t);
                        setNewCompFolder(folders[0]?.id || '');
                        setShowNewComp(true);
                      }}
                      className="p-4 rounded-lg border border-[#E4E0D8] hover:border-[#2B5B84] hover:bg-[#FAF8F4] text-left flex items-center gap-3 transition"
                    >
                      <span className={`w-9 h-9 rounded-lg ${meta.badgeBg} flex items-center justify-center shrink-0`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#1E293B]">Create {meta.label}</div>
                        <div className="text-[11px] text-[#64748B]">New {meta.label} component</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* New Component Modal */}
      {showNewComp && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateComponent} className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-[#072B55]">Create Component</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={newCompType}
                onChange={(e) => setNewCompType(e.target.value as ComponentType)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
              >
                {(Object.keys(COMP_TYPE_META) as ComponentType[]).map((t) => (
                  <option key={t} value={t}>{COMP_TYPE_META[t].label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Component Name</label>
              <input
                type="text"
                required
                value={newCompName}
                onChange={(e) => setNewCompName(e.target.value)}
                placeholder="e.g. Sync Customers to NetSuite"
                className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Folder</label>
              <select
                value={newCompFolder}
                onChange={(e) => setNewCompFolder(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
              >
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowNewComp(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#0176D3] text-white rounded hover:bg-[#015ba3]"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Package Modal */}
      {showPkgModal && activeComponent && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreatePackage} className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-[#072B55]">
              Create Packaged Component: {activeComponent.name}
            </h3>
            <p className="text-xs text-slate-500">
              Captures an immutable snapshot of this component and all dependent Connections, Operations, Maps, Profiles, and Cross Reference Tables.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Package Version</label>
              <input
                type="text"
                required
                value={pkgVersion}
                onChange={(e) => setPkgVersion(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Release Notes</label>
              <textarea
                rows={3}
                value={pkgNotes}
                onChange={(e) => setPkgNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPkgModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#0176D3] text-white rounded hover:bg-[#015ba3]"
              >
                Create Package
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Revisions & Where Used Modal */}
      {historyModal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl p-6 space-y-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold text-[#072B55]">Revision History &amp; Where Used</h3>
              <button type="button" onClick={() => setHistoryModal(null)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div>
              <div className="text-xs font-bold uppercase text-slate-500 mb-2 flex items-center gap-1">
                <Link2 className="w-3.5 h-3.5" /> Where Used ({historyModal.whereUsed.length})
              </div>
              {historyModal.whereUsed.length === 0 ? (
                <div className="text-xs text-slate-400">Not referenced by any parent component.</div>
              ) : (
                <div className="space-y-1">
                  {historyModal.whereUsed.map((w) => (
                    <div key={w.id} className="px-3 py-1.5 bg-slate-50 rounded border text-xs flex justify-between">
                      <span className="font-semibold">{w.name}</span>
                      <span className="text-slate-500">{w.type} • v{w.current_version}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div className="text-xs font-bold uppercase text-slate-500 mb-2">
                Revision History ({historyModal.revisions.length})
              </div>
              <div className="divide-y divide-slate-100 border rounded">
                {historyModal.revisions.map((r) => (
                  <div key={r.id} className="p-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-[#0176D3]">Rev {r.version}</span>
                      <span className="ml-2 text-slate-700">{r.comment}</span>
                      <div className="text-[11px] text-slate-400">
                        {r.author_name || 'System'} • {new Date(r.created_at).toLocaleString()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/api/components/${historyModal.compId}/rollback`, {
                          method: 'POST',
                          body: JSON.stringify({ version: r.version }),
                        });
                        setHistoryModal(null);
                        await onRefresh();
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold text-slate-700"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
