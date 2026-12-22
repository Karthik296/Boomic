export type Role = 'admin' | 'developer' | 'operator' | 'viewer';

export type ComponentType =
  | 'process'
  | 'connection'
  | 'operation'
  | 'profile'
  | 'map'
  | 'cross_reference'
  | 'process_property'
  | 'api_service';

export type ShapeType =
  | 'start'
  | 'connector'
  | 'map'
  | 'decision'
  | 'branch'
  | 'set_properties'
  | 'data_process'
  | 'route'
  | 'try_catch'
  | 'message'
  | 'notify'
  | 'process_call'
  | 'return_documents'
  | 'stop'
  | 'document_cache'
  | 'program_command'
  | 'process_route'
  | 'find_changes'
  | 'business_rules'
  | 'cleanse'
  | 'exception'
  | 'flow_control';

export interface User {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
}

export interface Folder {
  id: string;
  org_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
}

export interface ComponentItem {
  id: string;
  org_id: string;
  folder_id: string;
  type: ComponentType;
  name: string;
  description: string;
  current_version: number;
  locked_by: string | null;
  locked_at: string | null;
  config: any;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ProcessNodeData {
  id: string;
  type: ShapeType;
  label: string;
  x: number;
  y: number;
  config: Record<string, any>;
}

export interface ProcessEdgeData {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string;
  label?: string;
}

export interface Environment {
  id: string;
  name: string;
  classification: 'TEST' | 'PROD';
  created_at: string;
  runtimes: RuntimeAtom[];
}

export interface RuntimeAtom {
  id: string;
  environment_id: string | null;
  environment_name?: string;
  name: string;
  type: 'ATOM' | 'MOLECULE' | 'CLOUD';
  status: 'ONLINE' | 'OFFLINE' | 'RESTARTING';
  host_info: string;
  version: string;
  last_heartbeat: string;
}

export interface ExecutionRecord {
  id: string;
  environment_id: string | null;
  environment_name?: string;
  runtime_id: string | null;
  runtime_name?: string;
  process_id: string;
  process_name: string;
  execution_mode: string;
  status: 'IN_PROGRESS' | 'SUCCESS' | 'ERROR' | 'WARNING';
  inbound_docs: number;
  outbound_docs: number;
  error_docs: number;
  error_message: string | null;
  started_at: string;
  finished_at: string | null;
  duration_ms: number;
  triggered_by: string;
}

export interface ExecutionStep {
  id: string;
  shape_id: string;
  shape_name: string;
  shape_type: ShapeType;
  status: 'SUCCESS' | 'ERROR';
  docs_in: number;
  docs_out: number;
  duration_ms: number;
  logs: string[];
  sampleDocs: Array<{ id: string; contentType: string; properties: Record<string, string>; data: any }>;
  executed_at: string;
}
