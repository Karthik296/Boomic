import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { v4 as uuid } from 'uuid';
import { interpolateTemplate, parseCsvToObjects } from './pathUtils.js';
import type { BoomiDocument, ConnectionConfig, OperationConfig } from '../types.js';

const DISK_ROOT = path.resolve(process.cwd(), 'data', 'disk');
const CLIENT_DB_ROOT = path.resolve(process.cwd(), 'data', 'client_dbs');

function ensureOrgDiskDir(orgId: string, subDir = ''): string {
  const safeOrg = orgId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const orgRoot = path.resolve(DISK_ROOT, safeOrg);
  const resolved = path.resolve(orgRoot, subDir.replace(/^[/\\]+/, ''));
  if (!resolved.startsWith(orgRoot)) {
    throw new Error('Invalid disk directory path (path traversal blocked)');
  }
  if (!fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

function getOrgSandboxSqlite(orgId: string): DatabaseSync {
  const safeOrg = orgId.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!fs.existsSync(CLIENT_DB_ROOT)) {
    fs.mkdirSync(CLIENT_DB_ROOT, { recursive: true });
  }
  const dbPath = path.join(CLIENT_DB_ROOT, `${safeOrg}.db`);
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      tier TEXT NOT NULL,
      country TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      order_number TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS erp_invoices (
      invoice_id TEXT PRIMARY KEY,
      order_ref TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      total_amount REAL NOT NULL,
      tax_amount REAL NOT NULL,
      status TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );
  `);

  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM customers').get() as { cnt: number };
  if (countRow.cnt === 0) {
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO customers (id, name, email, tier, country, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run('CUST-1001', 'Acme Global Corp', 'billing@acmeglobal.com', 'ENTERPRISE', 'US', now);
    db.prepare(
      `INSERT INTO customers (id, name, email, tier, country, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    ).run('CUST-1002', 'Indus Retail Pvt Ltd', 'ops@indusretail.in', 'GOLD', 'IN', now);

    db.prepare(
      `INSERT INTO orders (id, customer_id, order_number, amount, currency, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run('ORD-9001', 'CUST-1001', 'PO-2026-001', 12500.0, 'USD', 'APPROVED', now);
    db.prepare(
      `INSERT INTO orders (id, customer_id, order_number, amount, currency, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run('ORD-9002', 'CUST-1002', 'PO-2026-002', 4850.5, 'USD', 'PENDING', now);
  }
  return db;
}

export interface ConnectorExecResult {
  documents: BoomiDocument[];
  logs: string[];
}

export async function executeConnector(params: {
  orgId: string;
  connection: ConnectionConfig;
  operation: OperationConfig;
  inputDocs: BoomiDocument[];
  processProps: Record<string, string>;
}): Promise<ConnectorExecResult> {
  const { orgId, connection, operation, inputDocs, processProps } = params;
  const kind = operation.connectorKind || connection.connectorKind || 'http_rest';
  const logs: string[] = [];
  const outDocs: BoomiDocument[] = [];
  const docsToProcess =
    inputDocs.length > 0
      ? inputDocs
      : [
          {
            id: uuid(),
            data: {},
            contentType: 'application/json' as const,
            properties: {},
            trackedProperties: {},
          },
        ];

  if (kind === 'http_rest') {
    for (const doc of docsToProcess) {
      const baseUrl = (connection.baseUrl || '').replace(/\/+$/, '');
      const resourcePath = interpolateTemplate(
        operation.resourcePath || '',
        doc,
        processProps
      );
      const url = resourcePath.startsWith('http')
        ? resourcePath
        : `${baseUrl}${resourcePath.startsWith('/') ? '' : '/'}${resourcePath}`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(connection.headers || {}),
        ...(operation.headers || {}),
      };

      if (connection.authType === 'bearer' && connection.token) {
        headers['Authorization'] = `Bearer ${connection.token}`;
      } else if (connection.authType === 'api_key' && connection.token) {
        headers[connection.authHeader || 'X-API-Key'] = connection.token;
      } else if (connection.authType === 'basic' && connection.username) {
        const creds = Buffer.from(`${connection.username}:${connection.password || ''}`).toString('base64');
        headers['Authorization'] = `Basic ${creds}`;
      }

      const method = operation.action || 'GET';
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), operation.timeoutMs || 15000);

      try {
        logs.push(`HTTP ${method} ${url}`);
        const res = await fetch(url, {
          method,
          headers,
          body: ['POST', 'PUT', 'PATCH'].includes(method)
            ? typeof doc.data === 'string'
              ? doc.data
              : JSON.stringify(doc.data)
            : undefined,
          signal: controller.signal,
        });
        const text = await res.text();
        let parsed: any = text;
        try {
          parsed = JSON.parse(text);
        } catch {
          // keep text
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} ${res.statusText}: ${text.slice(0, 300)}`);
        }

        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          outDocs.push({
            id: uuid(),
            data: item,
            raw: typeof item === 'string' ? item : JSON.stringify(item),
            contentType: typeof item === 'string' ? 'text/plain' : 'application/json',
            properties: {
              ...doc.properties,
              'http.statusCode': String(res.status),
              'http.url': url,
            },
            trackedProperties: { ...doc.trackedProperties },
          });
        }
        logs.push(`Received HTTP ${res.status} (${items.length} doc(s))`);
      } finally {
        clearTimeout(timeout);
      }
    }
    return { documents: outDocs, logs };
  }

  if (kind === 'database') {
    const sqlTemplate = operation.querySql || 'SELECT * FROM orders';
    if (connection.dbType === 'postgres' && connection.connectionString) {
      const pool = new pg.Pool({ connectionString: connection.connectionString });
      try {
        for (const doc of docsToProcess) {
          const sql = interpolateTemplate(sqlTemplate, doc, processProps);
          logs.push(`Postgres SQL: ${sql}`);
          const res = await pool.query(sql);
          if (operation.action === 'QUERY' || operation.action === 'GET') {
            for (const row of res.rows) {
              outDocs.push({
                id: uuid(),
                data: row,
                raw: JSON.stringify(row),
                contentType: 'application/json',
                properties: { ...doc.properties, 'db.rowCount': String(res.rowCount ?? 0) },
                trackedProperties: { ...doc.trackedProperties },
              });
            }
          } else {
            outDocs.push({
              ...doc,
              properties: { ...doc.properties, 'db.rowCount': String(res.rowCount ?? 0) },
            });
          }
        }
      } finally {
        await pool.end();
      }
      return { documents: outDocs, logs };
    }

    const sqlite = getOrgSandboxSqlite(orgId);
    try {
      for (const doc of docsToProcess) {
        const sql = interpolateTemplate(sqlTemplate, doc, processProps);
        logs.push(`SQLite Sandbox SQL: ${sql}`);
        const trimmed = sql.trim().toUpperCase();
        if (trimmed.startsWith('SELECT') || trimmed.startsWith('PRAGMA') || trimmed.startsWith('WITH')) {
          const rows = sqlite.prepare(sql).all() as Record<string, any>[];
          logs.push(`Query returned ${rows.length} row(s)`);
          for (const row of rows) {
            outDocs.push({
              id: uuid(),
              data: row,
              raw: JSON.stringify(row),
              contentType: 'application/json',
              properties: { ...doc.properties, 'db.rowCount': String(rows.length) },
              trackedProperties: { ...doc.trackedProperties },
            });
          }
        } else {
          const res = sqlite.prepare(sql).run();
          logs.push(`Executed statement, changes=${res.changes}`);
          outDocs.push({
            ...doc,
            data: { success: true, changes: Number(res.changes), original: doc.data },
            properties: { ...doc.properties, 'db.changes': String(res.changes) },
          });
        }
      }
    } finally {
      sqlite.close();
    }
    return { documents: outDocs, logs };
  }

  if (kind === 'disk') {
    const dir = ensureOrgDiskDir(orgId, connection.directoryPath || '');
    if (operation.action === 'READ' || operation.action === 'GET') {
      const files = fs.readdirSync(dir).filter((f) => {
        if (!operation.filePattern || operation.filePattern === '*') return true;
        const regex = new RegExp(
          '^' + operation.filePattern.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$'
        );
        return regex.test(f);
      });
      logs.push(`Disk READ in ${connection.directoryPath || '/'}: found ${files.length} file(s)`);
      for (const file of files) {
        const full = path.join(dir, file);
        if (!fs.statSync(full).isFile()) continue;
        const content = fs.readFileSync(full, 'utf8');
        let parsed: any = content;
        let contentType: BoomiDocument['contentType'] = 'text/plain';
        if (file.endsWith('.json')) {
          try {
            parsed = JSON.parse(content);
            contentType = 'application/json';
          } catch {
            // keep raw
          }
        } else if (file.endsWith('.csv')) {
          parsed = parseCsvToObjects(content);
          contentType = 'text/csv';
        }
        outDocs.push({
          id: uuid(),
          data: parsed,
          raw: content,
          contentType,
          properties: { 'disk.fileName': file, 'disk.directory': connection.directoryPath || '/' },
          trackedProperties: {},
        });
      }
      return { documents: outDocs, logs };
    }

    // WRITE
    for (const doc of docsToProcess) {
      const fileName = interpolateTemplate(
        operation.fileName || doc.properties['disk.fileName'] || `doc-${doc.id}.json`,
        doc,
        processProps
      ).replace(/[/\\]/g, '_');
      const full = path.join(dir, fileName);
      const body =
        doc.raw ?? (typeof doc.data === 'string' ? doc.data : JSON.stringify(doc.data, null, 2));
      fs.writeFileSync(full, body, 'utf8');
      logs.push(`Disk WRITE saved ${fileName} (${body.length} bytes)`);
      outDocs.push({
        ...doc,
        properties: { ...doc.properties, 'disk.fileName': fileName },
      });
    }
    return { documents: outDocs, logs };
  }

  if (kind === 'salesforce_mock') {
    const sqlite = getOrgSandboxSqlite(orgId);
    try {
      for (const doc of docsToProcess) {
        const obj = operation.resourcePath || 'Account';
        if (operation.action === 'QUERY' || operation.action === 'GET') {
          const rows =
            obj.toLowerCase() === 'order'
              ? (sqlite.prepare('SELECT * FROM orders').all() as any[])
              : (sqlite.prepare('SELECT * FROM customers').all() as any[]);
          logs.push(`CRM Connector QUERY ${obj}: ${rows.length} record(s)`);
          for (const r of rows) {
            outDocs.push({
              id: uuid(),
              data: { sobject: obj, ...r },
              raw: JSON.stringify(r),
              contentType: 'application/json',
              properties: { ...doc.properties, 'crm.object': obj },
              trackedProperties: { ...doc.trackedProperties },
            });
          }
        } else {
          // UPSERT into erp_invoices / customers
          const d = doc.data || {};
          const invId = d.invoice_id || d.id || `INV-${uuid().slice(0, 8).toUpperCase()}`;
          sqlite
            .prepare(
              `INSERT OR REPLACE INTO erp_invoices (invoice_id, order_ref, customer_name, total_amount, tax_amount, status, synced_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              invId,
              String(d.order_ref || d.order_number || 'ORD-REF'),
              String(d.customer_name || d.name || 'Enterprise Client'),
              Number(d.total_amount ?? d.amount ?? 0),
              Number(d.tax_amount ?? 0),
              String(d.status || 'SYNCED'),
              new Date().toISOString()
            );
          logs.push(`CRM/ERP Connector UPSERT ${obj} id=${invId}`);
          outDocs.push({
            ...doc,
            data: { ...d, invoice_id: invId, status: 'SYNCED' },
            properties: { ...doc.properties, 'crm.upsertId': invId },
          });
        }
      }
    } finally {
      sqlite.close();
    }
    return { documents: outDocs, logs };
  }

  if (kind === 'email') {
    for (const doc of docsToProcess) {
      const to = interpolateTemplate(operation.resourcePath || 'alerts@client.com', doc, processProps);
      logs.push(
        `Email SENT via ${connection.smtpHost || 'smtp.boomic.local'}:${connection.smtpPort || 587} to ${to}`
      );
      outDocs.push({
        ...doc,
        properties: { ...doc.properties, 'mail.to': to, 'mail.status': 'DISPATCHED' },
      });
    }
    return { documents: outDocs, logs };
  }

  // Fallback passthrough
  logs.push(`Connector (${kind}) passthrough ${docsToProcess.length} doc(s)`);
  return { documents: docsToProcess, logs };
}
