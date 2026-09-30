import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { connectActor } from './actor-client.mjs';

assert.ok(process.argv[2], 'Explicit output required');
const { client } = await connectActor('A');
const records = [];
for (const id of ['b8428e854d174094b16757de3d0f2029', '18c31c4b0d564d10b38c00a970c7af61']) {
  const row = await client.request('/dde/run/d6f05a9de92ef7e83de493', { query: { id } });
  assert.equal(row.id, id);
  const fields = Object.fromEntries(['flowInstId', 'decision', 'reviewedAt'].map(field =>
    [field, { declared: Object.hasOwn(row, field), isNull: row[field] === null }]));
  records.push({ id, status: row.status, fields,
    passed: Object.values(fields).every(field => field.declared && field.isNull) });
}
const result = { observedAt: new Date().toISOString(), records,
  passed: records.every(record => record.passed), businessWrites: 0,
  boundary: 'Read existing isolated records only. Original runtime failure evidence is retained.' };
await writeFile(process.argv[2], JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
