import React, { useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, CheckCircle2, AlertCircle, Clock, FileText } from 'lucide-react';
import { api } from '../api/client';
import type { ExecutionRecord, ExecutionStep } from '../types';

interface Props {
  initialExecutionId?: string | null;
}

export const ProcessReporting: React.FC<Props> = ({ initialExecutionId }) => {
  const [executions, setExecutions] = useState<ExecutionRecord[]>([]);
  const [stats, setStats] = useState<any>({});
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(initialExecutionId || null);
  const [detail, setDetail] = useState<{ execution: ExecutionRecord; steps: ExecutionStep[] } | null>(null);

  const loadList = async () => {
    const qs = statusFilter ? `?status=${statusFilter}` : '';
    const res = await api<{ executions: ExecutionRecord[]; stats: any }>(`/api/executions${qs}`);
    setExecutions(res.executions);
    setStats(res.stats || {});
    if (!selectedId && res.executions[0]) {
      setSelectedId(res.executions[0].id);
    }
  };

  const loadDetail = async (id: string) => {
    const res = await api<{ execution: ExecutionRecord; steps: ExecutionStep[] }>(`/api/executions/${id}`);
    setDetail(res);
  };

  useEffect(() => {
    void loadList();
  }, [statusFilter]);

  useEffect(() => {
    if (selectedId) void loadDetail(selectedId);
  }, [selectedId]);

  const handleRerun = async (id: string) => {
    const res = await api<any>(`/api/executions/${id}/rerun`, { method: 'POST' });
    await loadList();
    setSelectedId(res.executionId);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Process Reporting</h2>
          <p className="text-xs text-slate-500">
            Real-time execution monitoring, shape-level document counts, logs, and payload inspection.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
          >
            <option value="">All Statuses</option>
            <option value="SUCCESS">Success</option>
            <option value="ERROR">Error</option>
          </select>
          <button
            type="button"
            onClick={loadList}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Executions</div>
          <div className="text-2xl font-bold text-slate-900">{stats.total ?? 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500">Succeeded</div>
          <div className="text-2xl font-bold text-emerald-600">{stats.success_count ?? 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500">Errors</div>
          <div className="text-2xl font-bold text-red-600">{stats.error_count ?? 0}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
          <div className="text-xs text-slate-500">Docs Processed (In / Out)</div>
          <div className="text-2xl font-bold text-indigo-700">
            {stats.total_inbound ?? 0} / {stats.total_outbound ?? 0}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Execution List */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs uppercase text-slate-600">
            Recent Executions
          </div>
          <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
            {executions.map((ex) => (
              <div
                key={ex.id}
                onClick={() => setSelectedId(ex.id)}
                className={`p-3.5 cursor-pointer transition text-xs space-y-1 ${
                  selectedId === ex.id ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 truncate">{ex.process_name}</span>
                  {ex.status === 'SUCCESS' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                      <CheckCircle2 className="w-3 h-3" /> SUCCESS
                    </span>
                  ) : ex.status === 'ERROR' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-semibold">
                      <AlertCircle className="w-3 h-3" /> ERROR
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold">
                      <Clock className="w-3 h-3" /> {ex.status}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {ex.execution_mode} • {ex.environment_name || 'Draft'}
                  </span>
                  <span>
                    In: {ex.inbound_docs} Out: {ex.outbound_docs} • {ex.duration_ms}ms
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {new Date(ex.started_at).toLocaleString()} • {ex.triggered_by}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Shape-by-Shape Trace */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          {detail ? (
            <div className="flex flex-col h-full">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div>
                  <div className="text-sm font-bold text-slate-900">{detail.execution.process_name}</div>
                  <div className="text-[11px] text-slate-500 font-mono">Execution ID: {detail.execution.id}</div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRerun(detail.execution.id)}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Rerun
                </button>
              </div>
              <div className="p-4 space-y-3 max-h-[520px] overflow-y-auto">
                {detail.execution.error_message && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold">
                    {detail.execution.error_message}
                  </div>
                )}
                {detail.steps.map((s, idx) => (
                  <div key={s.id} className="border border-slate-200 rounded-lg p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-800">
                        {idx + 1}. {s.shape_name}{' '}
                        <span className="text-[11px] font-normal text-slate-500 uppercase">({s.shape_type})</span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="text-slate-500">
                          Docs In: <strong>{s.docs_in}</strong> / Out: <strong>{s.docs_out}</strong>
                        </span>
                        <span className="text-slate-400">{s.duration_ms}ms</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            s.status === 'SUCCESS' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {s.status}
                        </span>
                      </div>
                    </div>
                    <div className="bg-slate-50 rounded p-2 text-[11px] text-slate-700 font-mono space-y-0.5">
                      {s.logs.map((l, i) => (
                        <div key={i}>{l}</div>
                      ))}
                    </div>
                    {s.sampleDocs.length > 0 && (
                      <details className="text-[11px]">
                        <summary className="cursor-pointer font-semibold text-indigo-600 flex items-center gap-1">
                          <FileText className="w-3 h-3" /> View Sample Document Payload &amp; Properties ({s.sampleDocs.length})
                        </summary>
                        <pre className="mt-1.5 p-2.5 bg-slate-900 text-cyan-300 rounded-lg overflow-x-auto max-h-48">
                          {JSON.stringify(s.sampleDocs[0], null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-xs text-slate-400">
              Select an execution to inspect shape-by-shape traces and documents.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
