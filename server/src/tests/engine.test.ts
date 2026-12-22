import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuid } from 'uuid';

process.env.SQLITE_PATH = path.resolve(process.cwd(), 'data', 'test-boomic.db');
if (fs.existsSync(process.env.SQLITE_PATH)) {
  fs.unlinkSync(process.env.SQLITE_PATH);
}

import { getDb, initSchema } from '../db/database.js';
import { seedIfEmpty } from '../db/seed.js';
import { executeProcess } from '../engine/processEngine.js';
import { executeMapOnDocument } from '../engine/mapper.js';
import type { BoomiDocument, MapConfig } from '../types.js';

test('BoomiC iPaaS clean seed & process engine execution', async () => {
  const db = getDb();
  await initSchema(db);
  await seedIfEmpty();

  const org = await db.get<any>(`SELECT * FROM organizations LIMIT 1`);
  assert.ok(org, 'Seed organization should exist');

  // Verify fresh seed has 0 sample components
  const compCount = await db.get<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM components WHERE org_id = ?`, [org.id]);
  assert.equal(compCount?.cnt, 0, 'Fresh workspace should have 0 sample components');

  const folder = await db.get<any>(`SELECT * FROM folders WHERE org_id = ? LIMIT 1`, [org.id]);
  const user = await db.get<any>(`SELECT * FROM users WHERE org_id = ? LIMIT 1`, [org.id]);
  const env = await db.get<any>(`SELECT * FROM environments WHERE org_id = ? AND classification = 'PROD'`, [org.id]);
  assert.ok(env, 'Production environment should exist');

  // Create test process dynamically & execute it
  const procId = uuid();
  const now = new Date().toISOString();
  const procConfig = {
    mode: 'GENERAL',
    nodes: [
      {
        id: 'n1',
        type: 'start',
        label: 'Start',
        x: 100,
        y: 120,
        config: { startMode: 'data_passthrough', sampleInput: '[{"order":"PO-1","amount":1500},{"order":"PO-2","amount":400}]' },
      },
      {
        id: 'n2',
        type: 'decision',
        label: 'Amount > 1000',
        x: 300,
        y: 120,
        config: { firstSource: 'profile_element', firstKey: 'amount', operator: 'gt', secondValue: '1000' },
      },
      { id: 'n3', type: 'return_documents', label: 'Return Accepted', x: 500, y: 60, config: {} },
      { id: 'n4', type: 'stop', label: 'Stop Rejected', x: 500, y: 200, config: {} },
    ],
    edges: [
      { id: 'e1', source: 'n1', target: 'n2' },
      { id: 'e2', source: 'n2', target: 'n3', sourceHandle: 'true' },
      { id: 'e3', source: 'n2', target: 'n4', sourceHandle: 'false' },
    ],
  };

  await db.run(
    `INSERT INTO components (id, org_id, folder_id, type, name, description, current_version, config_json, created_by, created_at, updated_at)
     VALUES (?, ?, ?, 'process', 'Unit Test Process', '', 1, ?, ?, ?, ?)`,
    [procId, org.id, folder.id, JSON.stringify(procConfig), user.id, now, now]
  );

  const result = await executeProcess({
    orgId: org.id,
    processId: procId,
    environmentId: env.id,
    executionMode: 'TEST',
    triggeredBy: 'automated-test',
  });

  assert.equal(result.status, 'SUCCESS', `Expected SUCCESS, got error: ${result.errorMessage}`);
  assert.equal(result.inboundDocs, 2);
  assert.equal(result.returnedDocuments.length, 1);
  assert.equal(result.returnedDocuments[0].data.order, 'PO-1');
});

test('Map execution with functions & cross reference lookup', () => {
  const doc: BoomiDocument = {
    id: uuid(),
    data: { customer: { first: '  john ', last: 'doe' }, currency: 'IN', amount: 500 },
    contentType: 'application/json',
    properties: {},
    trackedProperties: {},
  };

  const mapConfig: MapConfig = {
    sourceProfileId: 'src',
    targetProfileId: 'tgt',
    functions: [
      { id: 'f1', fn: 'trim', label: 'Trim', params: { sourcePath: 'customer.first' } },
      { id: 'f2', fn: 'uppercase', label: 'Upper', params: { sourcePath: 'customer.last' } },
      {
        id: 'f3',
        fn: 'cross_ref_lookup',
        label: 'Tax Lookup',
        params: { crossReferenceId: 'xr1', sourcePath: 'currency', inputColIndex: 0, outputColIndex: 1 },
      },
      { id: 'f4', fn: 'math_multiply', label: 'Double', params: { leftPath: 'amount', multiplier: 2 } },
    ],
    mappings: [
      { id: 'm1', targetPath: 'firstName', functionId: 'f1' },
      { id: 'm2', targetPath: 'lastName', functionId: 'f2' },
      { id: 'm3', targetPath: 'taxRate', functionId: 'f3' },
      { id: 'm4', targetPath: 'doubled', functionId: 'f4' },
    ],
  };

  const out = executeMapOnDocument(doc, mapConfig, {
    crossReferences: new Map([
      [
        'xr1',
        {
          columns: ['Code', 'Rate'],
          rows: [
            ['US', '0.08'],
            ['IN', '0.18'],
          ],
        },
      ],
    ]),
  });

  assert.equal(out.data.firstName, 'john');
  assert.equal(out.data.lastName, 'DOE');
  assert.equal(out.data.taxRate, '0.18');
  assert.equal(out.data.doubled, 1000);
});
