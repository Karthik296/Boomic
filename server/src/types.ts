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

export interface ProcessNode {
  id: string;
  type: ShapeType;
  label: string;
  x: number;
  y: number;
  config: Record<string, any>;
}

export interface ProcessEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string; // e.g. 'true', 'false', 'try', 'catch', 'branch-1', 'default', 'route-0'
  label?: string;
}

export interface ProcessConfig {
  mode: 'GENERAL' | 'BRIDGE';
  allowSimultaneous?: boolean;
  nodes: ProcessNode[];
  edges: ProcessEdge[];
}

export type ConnectorKind = 'http_rest' | 'webhook' | 'database' | 'disk' | 'email' | 'salesforce_mock';

export interface ConnectionConfig {
  connectorKind: ConnectorKind;
  baseUrl?: string;
  authType?: 'none' | 'bearer' | 'basic' | 'api_key';
  authHeader?: string;
  token?: string; // encrypted or masked in API responses
  username?: string;
  password?: string;
  dbType?: 'sqlite_memory' | 'postgres';
  connectionString?: string;
  directoryPath?: string;
  smtpHost?: string;
  smtpPort?: number;
  headers?: Record<string, string>;
}

export interface OperationConfig {
  connectorKind: ConnectorKind;
  action: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'QUERY' | 'INSERT' | 'READ' | 'WRITE' | 'SEND' | 'LISTEN';
  resourcePath?: string;
  querySql?: string;
  filePattern?: string;
  fileName?: string;
  requestProfileId?: string;
  responseProfileId?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export interface ProfileField {
  id: string;
  name: string;
  dataType: 'string' | 'number' | 'boolean' | 'date' | 'object' | 'array';
  required?: boolean;
  children?: ProfileField[];
}

export interface ProfileConfig {
  format: 'JSON' | 'XML' | 'FLAT_FILE' | 'DATABASE';
  delimiter?: string; // for FLAT_FILE
  hasHeader?: boolean;
  rootName?: string;
  fields: ProfileField[];
  samplePayload?: string;
}

export interface MapFunctionNode {
  id: string;
  fn:
    | 'trim'
    | 'uppercase'
    | 'lowercase'
    | 'concat'
    | 'substring'
    | 'replace'
    | 'math_add'
    | 'math_multiply'
    | 'date_format'
    | 'default_value'
    | 'cross_ref_lookup'
    | 'custom_js';
  label: string;
  params: Record<string, any>;
  x?: number;
  y?: number;
}

export interface MapMapping {
  id: string;
  sourcePath?: string; // e.g. 'customer.email' or fn:<id>
  targetPath: string;
  functionId?: string;
  defaultValue?: string;
}

export interface MapConfig {
  sourceProfileId: string;
  targetProfileId: string;
  functions: MapFunctionNode[];
  mappings: MapMapping[];
}

export interface CrossReferenceConfig {
  columns: string[];
  rows: string[][];
}

export interface ProcessPropertyItem {
  key: string;
  label: string;
  dataType: 'string' | 'number' | 'boolean' | 'password';
  defaultValue: string;
  persist?: boolean;
}

export interface ProcessPropertyConfig {
  properties: ProcessPropertyItem[];
}

export interface ApiEndpointDef {
  id: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string; // relative to basePath
  processId: string;
  description?: string;
  requireAuth: boolean;
}

export interface ApiServiceConfig {
  title: string;
  version: string;
  basePath: string; // e.g. /orders/v1
  endpoints: ApiEndpointDef[];
}

export interface BoomiDocument {
  id: string;
  data: any;
  raw?: string;
  contentType: 'application/json' | 'text/plain' | 'text/csv' | 'application/xml';
  properties: Record<string, string>;
  trackedProperties: Record<string, string>;
}
