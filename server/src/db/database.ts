import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';

export interface DbAdapter {
  driver: 'sqlite' | 'postgres';
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  get<T = any>(sql: string, params?: any[]): Promise<T | undefined>;
  run(sql: string, params?: any[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
}

function toPgPlaceholders(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

class SqliteAdapter implements DbAdapter {
  driver: 'sqlite' = 'sqlite';
  private db: DatabaseSync;

  constructor(filePath: string) {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(filePath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as T[];
  }

  async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    return stmt.get(...params) as T | undefined;
  }

  async run(sql: string, params: any[] = []): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params);
    return { changes: Number(res.changes ?? 0) };
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}

class PostgresAdapter implements DbAdapter {
  driver: 'postgres' = 'postgres';
  private pool: pg.Pool;

  constructor(connectionString: string) {
    this.pool = new pg.Pool({ connectionString });
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const res = await this.pool.query(toPgPlaceholders(sql), params);
    return res.rows as T[];
  }

  async get<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    const res = await this.pool.query(toPgPlaceholders(sql), params);
    return res.rows[0] as T | undefined;
  }

  async run(sql: string, params: any[] = []): Promise<{ changes: number }> {
    const res = await this.pool.query(toPgPlaceholders(sql), params);
    return { changes: res.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }
}

let dbInstance: DbAdapter | null = null;

export function getDb(): DbAdapter {
  if (dbInstance) return dbInstance;
  const driver = (process.env.DB_DRIVER || 'sqlite').toLowerCase();
  if (driver === 'postgres' && process.env.DATABASE_URL) {
    dbInstance = new PostgresAdapter(process.env.DATABASE_URL);
  } else {
    const sqlitePath = process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data', 'boomic.db');
    dbInstance = new SqliteAdapter(sqlitePath);
  }
  return dbInstance;
}

export async function initSchema(db: DbAdapter): Promise<void> {
  const schema = `
    CREATE TABLE IF NOT EXISTS organizations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      plan TEXT NOT NULL DEFAULT 'ENTERPRISE',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'developer',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      parent_id TEXT,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS components (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      folder_id TEXT NOT NULL,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      current_version INTEGER NOT NULL DEFAULT 1,
      locked_by TEXT,
      locked_at TEXT,
      config_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS component_revisions (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      component_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      config_json TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS component_dependencies (
      org_id TEXT NOT NULL,
      source_component_id TEXT NOT NULL,
      target_component_id TEXT NOT NULL,
      PRIMARY KEY (source_component_id, target_component_id)
    );

    CREATE TABLE IF NOT EXISTS packaged_components (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      component_id TEXT NOT NULL,
      component_name TEXT NOT NULL,
      component_type TEXT NOT NULL,
      package_version TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      manifest_json TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS environments (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      name TEXT NOT NULL,
      classification TEXT NOT NULL DEFAULT 'TEST',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runtimes (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      environment_id TEXT,
      name TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'ATOM',
      status TEXT NOT NULL DEFAULT 'ONLINE',
      host_info TEXT NOT NULL DEFAULT '',
      version TEXT NOT NULL DEFAULT '26.12.0',
      last_heartbeat TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS runtime_settings (
      runtime_id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      atom_properties_json TEXT NOT NULL,
      shared_web_server_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS atom_queues (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      runtime_id TEXT NOT NULL,
      name TEXT NOT NULL,
      queue_type TEXT NOT NULL DEFAULT 'POINT_TO_POINT',
      message_count INTEGER NOT NULL DEFAULT 0,
      sample_messages_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deployments (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      packaged_component_id TEXT NOT NULL,
      environment_id TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      deployed_by TEXT NOT NULL,
      deployed_at TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS environment_extensions (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      environment_id TEXT NOT NULL,
      component_id TEXT NOT NULL,
      extensions_encrypted TEXT NOT NULL,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS schedules (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      environment_id TEXT NOT NULL,
      process_id TEXT NOT NULL,
      cron_expression TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      last_run_at TEXT,
      next_run_at TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS executions (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      environment_id TEXT,
      runtime_id TEXT,
      process_id TEXT NOT NULL,
      process_name TEXT NOT NULL,
      execution_mode TEXT NOT NULL,
      status TEXT NOT NULL,
      inbound_docs INTEGER NOT NULL DEFAULT 0,
      outbound_docs INTEGER NOT NULL DEFAULT 0,
      error_docs INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      triggered_by TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS execution_steps (
      id TEXT PRIMARY KEY,
      execution_id TEXT NOT NULL,
      org_id TEXT NOT NULL,
      shape_id TEXT NOT NULL,
      shape_name TEXT NOT NULL,
      shape_type TEXT NOT NULL,
      status TEXT NOT NULL,
      docs_in INTEGER NOT NULL DEFAULT 0,
      docs_out INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      logs_json TEXT NOT NULL,
      sample_docs_json TEXT NOT NULL,
      executed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      environment_id TEXT NOT NULL,
      name TEXT NOT NULL,
      key_prefix TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      rate_limit_per_min INTEGER NOT NULL DEFAULT 120,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_gateway_logs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      api_service_id TEXT NOT NULL,
      environment_id TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      status_code INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      api_key_id TEXT,
      execution_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      org_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_email TEXT NOT NULL,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `;
  await db.exec(schema);
}
