import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  addEdge,
  reconnectEdge,
  useNodesState,
  useEdgesState,
  useReactFlow,
  ReactFlowProvider,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  Play,
  Plug,
  ArrowLeftRight,
  GitBranch,
  Split,
  Sliders,
  Cpu,
  Route as RouteIcon,
  ShieldAlert,
  MessageSquare,
  Bell,
  Workflow,
  CornerUpLeft,
  OctagonX,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  LayoutGrid,
  Copy,
  Unlink,
  Settings2,
  DatabaseZap,
  Terminal,
  GitFork,
  Diff,
  Scale,
  Sparkles,
  AlertTriangle,
  Gauge,
} from 'lucide-react';
import { ShapeConfigDialog } from './ShapeConfigDialog';
import type { ComponentItem, ComponentType, ExecutionStep, ProcessEdgeData, ProcessNodeData, ShapeType } from '../types';

const SHAPE_META: Record<
  ShapeType,
  {
    label: string;
    group: 'Execute' | 'Logic';
    isCircle?: boolean;
    tone: 'start' | 'stop' | 'neutral';
    icon: React.ComponentType<any>;
  }
> = {
  start: { label: 'Start', group: 'Execute', isCircle: true, tone: 'start', icon: Play },
  connector: { label: 'Connector', group: 'Execute', tone: 'neutral', icon: Plug },
  map: { label: 'Map', group: 'Execute', tone: 'neutral', icon: ArrowLeftRight },
  set_properties: { label: 'Set Properties', group: 'Execute', tone: 'neutral', icon: Sliders },
  message: { label: 'Message', group: 'Execute', tone: 'neutral', icon: MessageSquare },
  notify: { label: 'Notify', group: 'Execute', tone: 'neutral', icon: Bell },
  data_process: { label: 'Data Process', group: 'Execute', tone: 'neutral', icon: Cpu },
  document_cache: { label: 'Document Cache', group: 'Execute', tone: 'neutral', icon: DatabaseZap },
  program_command: { label: 'Program Command', group: 'Execute', tone: 'neutral', icon: Terminal },
  process_call: { label: 'Process Call', group: 'Execute', tone: 'neutral', icon: Workflow },
  process_route: { label: 'Process Route', group: 'Execute', tone: 'neutral', icon: GitFork },
  find_changes: { label: 'Find Changes', group: 'Execute', tone: 'neutral', icon: Diff },
  branch: { label: 'Branch', group: 'Logic', tone: 'neutral', icon: Split },
  route: { label: 'Route', group: 'Logic', tone: 'neutral', icon: RouteIcon },
  decision: { label: 'Decision', group: 'Logic', tone: 'neutral', icon: GitBranch },
  business_rules: { label: 'Business Rules', group: 'Logic', tone: 'neutral', icon: Scale },
  cleanse: { label: 'Cleanse', group: 'Logic', tone: 'neutral', icon: Sparkles },
  flow_control: { label: 'Flow Control', group: 'Logic', tone: 'neutral', icon: Gauge },
  try_catch: { label: 'Try/Catch', group: 'Logic', tone: 'neutral', icon: ShieldAlert },
  exception: { label: 'Exception', group: 'Logic', tone: 'stop', icon: AlertTriangle },
  return_documents: { label: 'Return Documents', group: 'Logic', tone: 'neutral', icon: CornerUpLeft },
  stop: { label: 'Stop', group: 'Logic', isCircle: true, tone: 'stop', icon: OctagonX },
};

interface BoomiNodePayload {
  shapeType: ShapeType;
  label: string;
  subtitle?: string;
  config: Record<string, any>;
  stepTrace?: ExecutionStep;
  [key: string]: any;
}

const BoomiShapeNode: React.FC<NodeProps<Node<BoomiNodePayload>>> = ({ data, selected }) => {
  const meta = SHAPE_META[data.shapeType] || SHAPE_META.connector;
  const Icon = meta.icon;
  const trace = data.stepTrace;

  const tileStyle =
    meta.tone === 'start'
      ? 'bg-[#F3F8F4] border-[#7EA886] text-[#2D5A38]'
      : meta.tone === 'stop'
      ? 'bg-[#FAF3F2] border-[#C48B85] text-[#7D352E]'
      : 'bg-[#FAF8F4] border-[#C9C2B6] text-[#2E3846]';

  return (
    <div className="relative flex flex-col items-center w-[88px] select-none group">
      <div className="relative flex items-center justify-center">
        {data.shapeType !== 'start' && (
          <Handle
            type="target"
            position={Position.Left}
            style={{ left: -5 }}
            className="!w-2 !h-2 !bg-[#5A6577] !border !border-white"
          />
        )}

        <div
          className={`w-9 h-9 ${meta.isCircle ? 'rounded-full' : 'rounded-lg'} border ${tileStyle} flex items-center justify-center shadow-xs transition ${
            selected
              ? 'ring-2 ring-[#2B5B84] border-[#2B5B84] bg-white'
              : trace?.status === 'ERROR'
              ? 'ring-2 ring-red-500/60'
              : trace?.status === 'SUCCESS'
              ? 'ring-2 ring-emerald-600/50'
              : 'group-hover:border-[#2B5B84] group-hover:bg-white'
          }`}
        >
          <Icon className="w-4 h-4 stroke-[1.8]" />
        </div>

        {trace && (
          <div
            className={`absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center border border-white ${
              trace.status === 'SUCCESS' ? 'bg-[#2D6A4F] text-white' : 'bg-[#9B2C2C] text-white'
            }`}
            title={`${trace.status} • ${trace.docs_out} doc(s) • ${trace.duration_ms}ms`}
          >
            {trace.status === 'SUCCESS' ? (
              <CheckCircle2 className="w-2.5 h-2.5" />
            ) : (
              <AlertCircle className="w-2.5 h-2.5" />
            )}
          </div>
        )}

        {/* Output Port Handles */}
        {data.shapeType === 'decision' ? (
          <>
            <Handle
              type="source"
              id="true"
              position={Position.Right}
              style={{ top: '24%', right: -5, background: '#2D6A4F' }}
              className="!w-2 !h-2 !border !border-white"
            />
            <span className="absolute left-[43px] top-[-3px] text-[8px] font-semibold text-[#2D6A4F] bg-white/95 px-0.5 rounded pointer-events-none">
              True
            </span>
            <Handle
              type="source"
              id="false"
              position={Position.Right}
              style={{ top: '76%', right: -5, background: '#9B2C2C' }}
              className="!w-2 !h-2 !border !border-white"
            />
            <span className="absolute left-[43px] bottom-[-3px] text-[8px] font-semibold text-[#9B2C2C] bg-white/95 px-0.5 rounded pointer-events-none">
              False
            </span>
          </>
        ) : data.shapeType === 'try_catch' ? (
          <>
            <Handle
              type="source"
              id="try"
              position={Position.Right}
              style={{ top: '24%', right: -5, background: '#2B5B84' }}
              className="!w-2 !h-2 !border !border-white"
            />
            <span className="absolute left-[43px] top-[-3px] text-[8px] font-semibold text-[#2B5B84] bg-white/95 px-0.5 rounded pointer-events-none">
              Try
            </span>
            <Handle
              type="source"
              id="catch"
              position={Position.Right}
              style={{ top: '76%', right: -5, background: '#9B2C2C' }}
              className="!w-2 !h-2 !border !border-white"
            />
            <span className="absolute left-[43px] bottom-[-3px] text-[8px] font-semibold text-[#9B2C2C] bg-white/95 px-0.5 rounded pointer-events-none">
              Catch
            </span>
          </>
        ) : data.shapeType === 'branch' ? (() => {
          const count = Math.min(8, Math.max(2, Number(data.config?.branchCount ?? 2)));
          return (
            <>
              {Array.from({ length: count }).map((_, idx) => {
                const topPct = Math.round(((idx + 1) / (count + 1)) * 100);
                return (
                  <React.Fragment key={idx}>
                    <Handle
                      type="source"
                      id={`branch-${idx + 1}`}
                      position={Position.Right}
                      style={{ top: `${topPct}%`, right: -5, background: '#475569' }}
                      className="!w-2 !h-2 !border !border-white"
                    />
                    <span
                      style={{ top: `calc(${topPct}% - 7px)` }}
                      className="absolute left-[43px] text-[8px] font-semibold text-slate-600 bg-white/95 px-0.5 rounded pointer-events-none"
                    >
                      {idx + 1}
                    </span>
                  </React.Fragment>
                );
              })}
            </>
          );
        })() : data.shapeType === 'route' ? (() => {
          const routes: any[] = data.config?.routes || [];
          const total = routes.length + 1;
          return (
            <>
              {routes.map((r, idx) => {
                const topPct = Math.round(((idx + 1) / (total + 1)) * 100);
                return (
                  <React.Fragment key={r.handle || idx}>
                    <Handle
                      type="source"
                      id={r.handle || `route-${idx}`}
                      position={Position.Right}
                      style={{ top: `${topPct}%`, right: -5, background: '#2B5B84' }}
                      className="!w-2 !h-2 !border !border-white"
                    />
                    <span
                      style={{ top: `calc(${topPct}% - 7px)` }}
                      className="absolute left-[43px] text-[8px] font-semibold text-[#2B5B84] bg-white/95 px-0.5 rounded pointer-events-none whitespace-nowrap"
                    >
                      {r.label || r.value || `R${idx + 1}`}
                    </span>
                  </React.Fragment>
                );
              })}
              <Handle
                type="source"
                id="default"
                position={Position.Right}
                style={{ top: `${Math.round((total / (total + 1)) * 100)}%`, right: -5, background: '#64748b' }}
                className="!w-2 !h-2 !border !border-white"
              />
            </>
          );
        })() : data.shapeType === 'business_rules' ? (
          <>
            <Handle type="source" id="accepted" position={Position.Right} style={{ top: '24%', right: -5, background: '#2D6A4F' }} className="!w-2 !h-2 !border !border-white" />
            <span className="absolute left-[43px] top-[-3px] text-[8px] font-semibold text-[#2D6A4F] bg-white/95 px-0.5 rounded pointer-events-none">Accepted</span>
            <Handle type="source" id="rejected" position={Position.Right} style={{ top: '76%', right: -5, background: '#9B2C2C' }} className="!w-2 !h-2 !border !border-white" />
            <span className="absolute left-[43px] bottom-[-3px] text-[8px] font-semibold text-[#9B2C2C] bg-white/95 px-0.5 rounded pointer-events-none">Rejected</span>
          </>
        ) : data.shapeType === 'cleanse' ? (
          <>
            <Handle type="source" id="clean" position={Position.Right} style={{ top: '24%', right: -5, background: '#2D6A4F' }} className="!w-2 !h-2 !border !border-white" />
            <span className="absolute left-[43px] top-[-3px] text-[8px] font-semibold text-[#2D6A4F] bg-white/95 px-0.5 rounded pointer-events-none">Clean</span>
            <Handle type="source" id="rejected" position={Position.Right} style={{ top: '76%', right: -5, background: '#9B2C2C' }} className="!w-2 !h-2 !border !border-white" />
            <span className="absolute left-[43px] bottom-[-3px] text-[8px] font-semibold text-[#9B2C2C] bg-white/95 px-0.5 rounded pointer-events-none">Rejected</span>
          </>
        ) : data.shapeType === 'find_changes' ? (
          <>
            <Handle type="source" id="add" position={Position.Right} style={{ top: '20%', right: -5, background: '#2D6A4F' }} className="!w-2 !h-2 !border !border-white" />
            <Handle type="source" id="update" position={Position.Right} style={{ top: '50%', right: -5, background: '#2B5B84' }} className="!w-2 !h-2 !border !border-white" />
            <Handle type="source" id="delete" position={Position.Right} style={{ top: '80%', right: -5, background: '#9B2C2C' }} className="!w-2 !h-2 !border !border-white" />
          </>
        ) : data.shapeType !== 'stop' && data.shapeType !== 'return_documents' && data.shapeType !== 'exception' ? (
          <Handle
            type="source"
            position={Position.Right}
            style={{ right: -5 }}
            className="!w-2 !h-2 !bg-[#2B5B84] !border !border-white"
          />
        ) : null}
      </div>

      <div className="mt-1 text-center w-full px-0.5">
        <div className="text-[10.5px] font-medium text-[#1E293B] leading-tight line-clamp-2">
          {data.label}
        </div>
        {data.subtitle && (
          <div className="text-[9.5px] text-[#64748B] truncate mt-0.5">{data.subtitle}</div>
        )}
      </div>
    </div>
  );
};

const nodeTypes = { boomiShape: BoomiShapeNode };

interface Props {
  config: { mode?: 'GENERAL' | 'BRIDGE'; nodes: ProcessNodeData[]; edges: ProcessEdgeData[] };
  components: ComponentItem[];
  testSteps?: ExecutionStep[];
  onChange: (nextConfig: any) => void;
  onOpenComponent: (compId: string) => void;
  onCreateComponent: (type: ComponentType, defaultName: string, extraConfig?: any) => Promise<ComponentItem | null>;
}

function makeEdgeStyle(sourceHandle?: string | null) {
  const isErr = sourceHandle === 'false' || sourceHandle === 'catch';
  const isTrue = sourceHandle === 'true';
  const stroke = isErr ? '#9B2C2C' : isTrue ? '#2D6A4F' : '#64748B';
  return {
    stroke,
    label: sourceHandle && sourceHandle !== 'default' ? sourceHandle : undefined,
    labelStyle: { fontSize: 9.5, fontWeight: 600, fill: stroke },
    labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.92 },
    markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 14, height: 14 },
    style: { strokeWidth: 1.5, stroke },
  };
}

function toRfEdges(edges: ProcessEdgeData[] = [], animated = false): Edge[] {
  return edges.map((e) => {
    const styled = makeEdgeStyle(e.sourceHandle);
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle,
      label: e.label || styled.label,
      labelStyle: styled.labelStyle,
      labelBgStyle: styled.labelBgStyle,
      animated,
      type: 'smoothstep',
      interactionWidth: 24,
      markerEnd: styled.markerEnd,
      style: styled.style,
    };
  });
}

const EMPTY_STEPS: ExecutionStep[] = [];

type ContextMenuState =
  | { kind: 'pane'; x: number; y: number; clientX: number; clientY: number }
  | { kind: 'node'; x: number; y: number; nodeId: string }
  | { kind: 'edge'; x: number; y: number; edgeId: string }
  | null;

const ProcessCanvasInner: React.FC<Props> = ({
  config,
  components,
  testSteps,
  onChange,
  onOpenComponent,
  onCreateComponent,
}) => {
  const safeSteps = testSteps ?? EMPTY_STEPS;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [drawerNodeId, setDrawerNodeId] = useState<string | null>(null);
  const [shapeFilter, setShapeFilter] = useState('');
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [clipboardNode, setClipboardNode] = useState<Node<BoomiNodePayload> | null>(null);
  const { screenToFlowPosition, fitView } = useReactFlow();

  const compNameById = useMemo(() => {
    const m = new Map<string, string>();
    components.forEach((c) => m.set(c.id, c.name));
    return m;
  }, [components]);

  const traceByShape = useMemo(() => {
    const map = new Map<string, ExecutionStep>();
    for (const s of safeSteps) map.set(s.shape_id, s);
    return map;
  }, [safeSteps]);

  const getSubtitle = useCallback(
    (type: ShapeType, cfg: Record<string, any>): string | undefined => {
      if (cfg.connectionId) return compNameById.get(cfg.connectionId);
      if (cfg.mapId) return compNameById.get(cfg.mapId);
      if (cfg.subProcessId) return compNameById.get(cfg.subProcessId);
      if (type === 'decision' && cfg.firstKey) return `${cfg.firstKey} ${cfg.operator || '='} ${cfg.secondValue ?? ''}`;
      return undefined;
    },
    [compNameById]
  );

  const buildRfNodes = (pNodes: ProcessNodeData[]): Node<BoomiNodePayload>[] =>
    pNodes.map((n) => ({
      id: n.id,
      type: 'boomiShape',
      position: { x: n.x, y: n.y },
      data: {
        shapeType: n.type,
        label: n.label,
        subtitle: getSubtitle(n.type, n.config || {}),
        config: n.config || {},
        stepTrace: traceByShape.get(n.id),
      },
    }));

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<BoomiNodePayload>>(
    buildRfNodes(config?.nodes || [])
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(
    toRfEdges(config?.edges || [], safeSteps.length > 0)
  );

  const prevStepsRef = useRef<ExecutionStep[] | undefined>(testSteps);
  useEffect(() => {
    if (prevStepsRef.current === testSteps) return;
    prevStepsRef.current = testSteps;
    setNodes((nds) =>
      nds.map((n) => ({
        ...n,
        data: { ...n.data, stepTrace: traceByShape.get(n.id) },
      }))
    );
    setEdges((eds) =>
      eds.map((e) => ({ ...e, animated: safeSteps.length > 0 }))
    );
  }, [testSteps, safeSteps.length, traceByShape, setNodes, setEdges]);

  const emitConfig = useCallback(
    (nextRfNodes: Node<BoomiNodePayload>[], nextRfEdges: Edge[]) => {
      const pNodes: ProcessNodeData[] = nextRfNodes.map((rn) => ({
        id: rn.id,
        type: rn.data.shapeType,
        label: rn.data.label,
        x: Math.round(rn.position.x),
        y: Math.round(rn.position.y),
        config: rn.data.config || {},
      }));
      const pEdges: ProcessEdgeData[] = nextRfEdges.map((re) => ({
        id: re.id,
        source: re.source,
        target: re.target,
        sourceHandle: re.sourceHandle ?? undefined,
        label: typeof re.label === 'string' ? re.label : undefined,
      }));
      onChange({ ...config, nodes: pNodes, edges: pEdges });
    },
    [config, onChange]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      const styled = makeEdgeStyle(conn.sourceHandle);
      const newEdge: Edge = {
        ...conn,
        id: `e-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label: styled.label,
        labelStyle: styled.labelStyle,
        labelBgStyle: styled.labelBgStyle,
        type: 'smoothstep',
        interactionWidth: 24,
        markerEnd: styled.markerEnd,
        style: styled.style,
      } as Edge;
      setEdges((eds) => {
        const next = addEdge(newEdge, eds);
        emitConfig(nodes, next);
        return next;
      });
    },
    [nodes, setEdges, emitConfig]
  );

  const handleReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      setEdges((eds) => {
        const next = reconnectEdge(oldEdge, newConnection, eds);
        emitConfig(nodes, next);
        return next;
      });
    },
    [nodes, setEdges, emitConfig]
  );

  const addShapeToCanvas = useCallback(
    (shapeType: ShapeType, clientPos?: { x: number; y: number }, openDrawer = true) => {
      const meta = SHAPE_META[shapeType];
      if (!meta) return;

      let flowPos = { x: 240 + (nodes.length % 5) * 45, y: 180 + (nodes.length % 4) * 45 };
      if (clientPos) {
        const computed = screenToFlowPosition(clientPos);
        if (Number.isFinite(computed.x) && Number.isFinite(computed.y)) {
          flowPos = { x: computed.x - 44, y: computed.y - 20 };
        }
      } else if (wrapperRef.current) {
        const rect = wrapperRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const computed = screenToFlowPosition({
            x: rect.left + rect.width * 0.45 + (nodes.length % 4) * 36,
            y: rect.top + rect.height * 0.42 + (nodes.length % 3) * 36,
          });
          if (Number.isFinite(computed.x) && Number.isFinite(computed.y)) {
            flowPos = { x: computed.x - 44, y: computed.y - 20 };
          }
        }
      }

      const id = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const defaultCfg =
        shapeType === 'start'
          ? { startMode: 'no_data' }
          : shapeType === 'decision'
          ? { firstSource: 'profile_element', firstKey: '', operator: 'equals', secondValue: '' }
          : shapeType === 'set_properties'
          ? { assignments: [{ targetType: 'DDP', key: 'DDP_KEY', sourceType: 'static', value: '' }] }
          : shapeType === 'data_process'
          ? { steps: [{ action: 'split_json', params: {} }] }
          : shapeType === 'notify'
          ? { level: 'INFO', message: 'Processed {{data.id}}' }
          : {};

      const newRfNode: Node<BoomiNodePayload> = {
        id,
        type: 'boomiShape',
        position: { x: Math.round(flowPos.x), y: Math.round(flowPos.y) },
        data: { shapeType, label: meta.label, config: defaultCfg },
      };

      const nextNodes = [...nodes, newRfNode];
      setNodes(nextNodes);
      emitConfig(nextNodes, edges);
      if (openDrawer) setDrawerNodeId(id);
    },
    [nodes, edges, screenToFlowPosition, setNodes, emitConfig]
  );

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const shapeType = (event.dataTransfer.getData('application/reactflow') ||
        event.dataTransfer.getData('text/plain')) as ShapeType;
      if (!shapeType || !SHAPE_META[shapeType]) return;
      addShapeToCanvas(shapeType, { x: event.clientX, y: event.clientY });
    },
    [addShapeToCanvas]
  );

  const deleteNodeById = useCallback(
    (nodeId: string) => {
      const nextNodes = nodes.filter((n) => n.id !== nodeId);
      const nextEdges = edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
      setNodes(nextNodes);
      setEdges(nextEdges);
      emitConfig(nextNodes, nextEdges);
      if (drawerNodeId === nodeId) setDrawerNodeId(null);
    },
    [nodes, edges, drawerNodeId, setNodes, setEdges, emitConfig]
  );

  const deleteEdgeById = useCallback(
    (edgeId: string) => {
      const nextEdges = edges.filter((e) => e.id !== edgeId);
      setEdges(nextEdges);
      emitConfig(nodes, nextEdges);
    },
    [nodes, edges, setEdges, emitConfig]
  );

  const disconnectNodeLines = useCallback(
    (nodeId: string) => {
      const nextEdges = edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
      setEdges(nextEdges);
      emitConfig(nodes, nextEdges);
    },
    [nodes, edges, setEdges, emitConfig]
  );

  const duplicateNode = useCallback(
    (srcNode: Node<BoomiNodePayload>, targetPos?: { x: number; y: number }) => {
      const id = `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const copy: Node<BoomiNodePayload> = {
        id,
        type: 'boomiShape',
        position: targetPos ?? { x: srcNode.position.x + 60, y: srcNode.position.y + 60 },
        data: {
          ...srcNode.data,
          config: structuredClone(srcNode.data.config || {}),
          stepTrace: undefined,
        },
      };
      const nextNodes = [...nodes, copy];
      setNodes(nextNodes);
      emitConfig(nextNodes, edges);
      setDrawerNodeId(id);
    },
    [nodes, edges, setNodes, emitConfig]
  );

  const arrangeShapes = useCallback(() => {
    // Topological left-to-right auto-arrange just like Boomi's Arrange button
    const adj = new Map<string, string[]>();
    nodes.forEach((n) => adj.set(n.id, []));
    edges.forEach((e) => adj.get(e.source)?.push(e.target));

    const startNode = nodes.find((n) => n.data.shapeType === 'start') || nodes[0];
    if (!startNode) return;

    const depth = new Map<string, number>();
    const queue: string[] = [startNode.id];
    depth.set(startNode.id, 0);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      const d = depth.get(curr) ?? 0;
      for (const nxt of adj.get(curr) || []) {
        if (!depth.has(nxt) || depth.get(nxt)! < d + 1) {
          depth.set(nxt, d + 1);
          queue.push(nxt);
        }
      }
    }

    const columns = new Map<number, Node<BoomiNodePayload>[]>();
    nodes.forEach((n) => {
      const col = depth.get(n.id) ?? 0;
      if (!columns.has(col)) columns.set(col, []);
      columns.get(col)!.push(n);
    });

    const arranged = nodes.map((n) => {
      const col = depth.get(n.id) ?? 0;
      const list = columns.get(col) || [];
      const rowIdx = list.indexOf(n);
      return {
        ...n,
        position: { x: 80 + col * 180, y: 120 + rowIdx * 120 },
      };
    });
    setNodes(arranged);
    emitConfig(arranged, edges);
    setTimeout(() => fitView({ padding: 0.2 }), 50);
  }, [nodes, edges, setNodes, emitConfig, fitView]);

  // Keyboard shortcuts: Ctrl+C / Ctrl+V / Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') {
        return;
      }
      if (e.key === 'Escape') {
        setContextMenu(null);
        setDrawerNodeId(null);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const sel = nodes.find((n) => n.selected);
        if (sel) setClipboardNode(sel);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboardNode) {
        duplicateNode(clipboardNode);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nodes, clipboardNode, duplicateNode]);

  const drawerNode = useMemo(
    () => nodes.find((n) => n.id === drawerNodeId) || null,
    [nodes, drawerNodeId]
  );

  const updateDrawerNode = (patch: { label?: string; config?: Record<string, any> }) => {
    if (!drawerNode) return;
    const nextNodes = nodes.map((n) => {
      if (n.id !== drawerNode.id) return n;
      const nextCfg = patch.config ?? n.data.config;
      const nextLabel = patch.label ?? n.data.label;
      return {
        ...n,
        data: {
          ...n.data,
          label: nextLabel,
          subtitle: getSubtitle(n.data.shapeType, nextCfg),
          config: nextCfg,
        },
      };
    });
    setNodes(nextNodes);
    emitConfig(nextNodes, edges);
  };

  const allShapes = (Object.keys(SHAPE_META) as ShapeType[]).filter((st) =>
    SHAPE_META[st].label.toLowerCase().includes(shapeFilter.toLowerCase())
  );
  const executeShapes = allShapes.filter((s) => SHAPE_META[s].group === 'Execute');
  const logicShapes = allShapes.filter((s) => SHAPE_META[s].group === 'Logic');

  const getLocalMenuPos = (clientX: number, clientY: number) => {
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return {
      x: Math.min(clientX - rect.left, Math.max(20, rect.width - 210)),
      y: Math.min(clientY - rect.top, Math.max(20, rect.height - 260)),
    };
  };

  return (
    <div className="flex flex-1 h-full w-full overflow-hidden bg-white">
      {/* Shapes Palette — Calm Warm Biscuit & Charcoal */}
      <div className="w-[188px] bg-[#FAF8F4] border-r border-[#E4E0D8] flex flex-col shrink-0 select-none">
        <div className="p-2.5 border-b border-[#E4E0D8] bg-[#F5F2EB]">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#334155]">Shapes</span>
            <button
              type="button"
              onClick={arrangeShapes}
              title="Auto-Arrange Shapes"
              className="text-[10.5px] font-medium text-[#2B5B84] hover:underline flex items-center gap-1"
            >
              <LayoutGrid className="w-3 h-3" /> Arrange
            </button>
          </div>
          <div className="relative">
            <Search className="w-3 h-3 text-slate-400 absolute left-2 top-2" />
            <input
              type="text"
              value={shapeFilter}
              onChange={(e) => setShapeFilter(e.target.value)}
              placeholder="Search shapes..."
              className="w-full pl-6 pr-2 py-1 text-[11px] bg-white border border-[#DCD7CD] rounded outline-none focus:border-[#2B5B84]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C] px-1.5 mb-1">
              Execute
            </div>
            <div className="space-y-0.5">
              {executeShapes.map((st) => {
                const meta = SHAPE_META[st];
                const Icon = meta.icon;
                return (
                  <button
                    key={st}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/reactflow', st);
                      e.dataTransfer.setData('text/plain', st);
                      e.dataTransfer.effectAllowed = 'copyMove';
                    }}
                    onClick={() => addShapeToCanvas(st)}
                    className="w-full flex items-center gap-2 px-2 py-1 rounded cursor-pointer hover:bg-white border border-transparent hover:border-[#DFDBD2] text-[11.5px] text-[#1E293B] font-medium text-left transition"
                  >
                    <span className="w-5 h-5 rounded bg-white border border-[#D4CFC5] text-[#334155] flex items-center justify-center shrink-0">
                      <Icon className="w-3 h-3" />
                    </span>
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C] px-1.5 mb-1">
              Logic
            </div>
            <div className="space-y-0.5">
              {logicShapes.map((st) => {
                const meta = SHAPE_META[st];
                const Icon = meta.icon;
                return (
                  <button
                    key={st}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/reactflow', st);
                      e.dataTransfer.setData('text/plain', st);
                      e.dataTransfer.effectAllowed = 'copyMove';
                    }}
                    onClick={() => addShapeToCanvas(st)}
                    className="w-full flex items-center gap-2 px-2 py-1 rounded cursor-pointer hover:bg-white border border-transparent hover:border-[#DFDBD2] text-[11.5px] text-[#1E293B] font-medium text-left transition"
                  >
                    <span className="w-5 h-5 rounded bg-white border border-[#D4CFC5] text-[#334155] flex items-center justify-center shrink-0">
                      <Icon className="w-3 h-3" />
                    </span>
                    <span className="truncate">{meta.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* White Process Canvas */}
      <div
        ref={wrapperRef}
        className="flex-1 h-full min-h-[360px] relative bg-white"
        onDragOver={onDragOver}
        onDrop={onDrop}
        onClick={() => contextMenu && setContextMenu(null)}
      >
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgesReconnectable
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onReconnect={handleReconnect}
          onNodeDragStop={(_e, _n, allNodes) => emitConfig(allNodes, edges)}
          onNodesDelete={(deleted) => {
            const delIds = new Set(deleted.map((d) => d.id));
            emitConfig(
              nodes.filter((n) => !delIds.has(n.id)),
              edges.filter((e) => !delIds.has(e.source) && !delIds.has(e.target))
            );
          }}
          onEdgesDelete={(deleted) => {
            const delIds = new Set(deleted.map((d) => d.id));
            emitConfig(nodes, edges.filter((e) => !delIds.has(e.id)));
          }}
          onConnect={handleConnect}
          onNodeDoubleClick={(_e, node) => setDrawerNodeId(node.id)}
          onNodeClick={(_e, node) => {
            setContextMenu(null);
            setDrawerNodeId(node.id);
          }}
          onEdgeClick={() => setContextMenu(null)}
          onPaneClick={() => {
            setContextMenu(null);
            setDrawerNodeId(null);
          }}
          onPaneContextMenu={(e) => {
            e.preventDefault();
            const pos = getLocalMenuPos(e.clientX, e.clientY);
            setContextMenu({ kind: 'pane', x: pos.x, y: pos.y, clientX: e.clientX, clientY: e.clientY });
          }}
          onNodeContextMenu={(e, node) => {
            e.preventDefault();
            const pos = getLocalMenuPos(e.clientX, e.clientY);
            setContextMenu({ kind: 'node', x: pos.x, y: pos.y, nodeId: node.id });
          }}
          onEdgeContextMenu={(e, edge) => {
            e.preventDefault();
            const pos = getLocalMenuPos(e.clientX, e.clientY);
            setContextMenu({ kind: 'edge', x: pos.x, y: pos.y, edgeId: edge.id });
          }}
          deleteKeyCode={['Backspace', 'Delete']}
          fitView
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#DDD8CE" />
          <Controls />
          <MiniMap zoomable pannable className="!bg-[#FAF8F4] !border !border-[#E4E0D8]" />
        </ReactFlow>

        {/* Subtle Canvas Hint */}
        <div className="pointer-events-none absolute top-2.5 left-3 text-[11px] text-[#78716C] bg-[#FAF8F4]/90 border border-[#E4E0D8] px-2.5 py-1 rounded">
          Right-click canvas/shapes/lines for actions • Drag line ends to reconnect • Select line + Del to disconnect
        </div>

        {/* Right-Click Context Menu */}
        {contextMenu && (
          <div
            style={{ left: contextMenu.x, top: contextMenu.y }}
            onClick={(e) => e.stopPropagation()}
            className="absolute z-50 w-52 bg-white border border-[#D8D3C8] rounded-md shadow-lg py-1 text-xs text-[#1E293B]"
          >
            {contextMenu.kind === 'pane' && (
              <>
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Add Shape Here
                </div>
                <div className="max-h-48 overflow-y-auto border-b border-[#EFECE6]">
                  {(Object.keys(SHAPE_META) as ShapeType[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        addShapeToCanvas(st, { x: contextMenu.clientX, y: contextMenu.clientY });
                        setContextMenu(null);
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#64748B]" />
                      {SHAPE_META[st].label}
                    </button>
                  ))}
                </div>
                {clipboardNode && (
                  <button
                    type="button"
                    onClick={() => {
                      const pos = screenToFlowPosition({ x: contextMenu.clientX, y: contextMenu.clientY });
                      duplicateNode(clipboardNode, { x: Math.round(pos.x), y: Math.round(pos.y) });
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" /> Paste Shape
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    arrangeShapes();
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2"
                >
                  <LayoutGrid className="w-3.5 h-3.5 text-slate-500" /> Arrange Canvas
                </button>
              </>
            )}

            {contextMenu.kind === 'node' && (() => {
              const targetNode = nodes.find((n) => n.id === contextMenu.nodeId);
              if (!targetNode) return null;
              return (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDrawerNodeId(targetNode.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2 font-medium"
                  >
                    <Settings2 className="w-3.5 h-3.5 text-[#2B5B84]" /> Configure...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setClipboardNode(targetNode);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" /> Copy Shape
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      duplicateNode(targetNode);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2"
                  >
                    <Copy className="w-3.5 h-3.5 text-slate-500" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      disconnectNodeLines(targetNode.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F5F2EB] flex items-center gap-2"
                  >
                    <Unlink className="w-3.5 h-3.5 text-slate-500" /> Disconnect Lines
                  </button>
                  <div className="my-1 border-t border-[#EFECE6]" />
                  <button
                    type="button"
                    onClick={() => {
                      deleteNodeById(targetNode.id);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-red-50 text-[#9B2C2C] flex items-center gap-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Shape
                  </button>
                </>
              );
            })()}

            {contextMenu.kind === 'edge' && (
              <button
                type="button"
                onClick={() => {
                  deleteEdgeById(contextMenu.edgeId);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-red-50 text-[#9B2C2C] flex items-center gap-2 font-medium"
              >
                <Unlink className="w-3.5 h-3.5" /> Disconnect Line
              </button>
            )}
          </div>
        )}
      </div>

      {/* Boomi Full Shape Properties Dialog */}
      {drawerNode && (
        <ShapeConfigDialog
          nodeId={drawerNode.id}
          shapeType={drawerNode.data.shapeType}
          label={drawerNode.data.label}
          config={drawerNode.data.config || {}}
          components={components}
          onSave={(nextLabel, nextCfg) => {
            updateDrawerNode({ label: nextLabel, config: nextCfg });
            setDrawerNodeId(null);
          }}
          onDisconnect={() => disconnectNodeLines(drawerNode.id)}
          onDelete={() => deleteNodeById(drawerNode.id)}
          onClose={() => setDrawerNodeId(null)}
          onOpenComponent={onOpenComponent}
          onCreateComponent={onCreateComponent}
        />
      )}
    </div>
  );
};

export const ProcessCanvas: React.FC<Props> = (props) => (
  <ReactFlowProvider>
    <ProcessCanvasInner {...props} />
  </ReactFlowProvider>
);
