import assert from 'node:assert/strict';
import { access, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { connect } from './backend.mjs';

const [output, ...history] = process.argv.slice(2);
assert.ok(output);
assert.ok(history.every(value => /^\d+$/.test(value)));
try { await access(output); throw new Error('Preserve existing plan evidence'); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const { service } = await connect();
const fileId = '65ddb66874cc4e62a28f9018efb565b5';
const read = await service.readFile({ fileId, fileType: 'md' });
assert.equal(read.ref.fileId, fileId);
assert.equal(typeof read.source, 'string');
const blocks = [...read.source.matchAll(/```task-requirements\s*\n([\s\S]*?)\n```/g)];
assert.equal(blocks.length, 1);
const requirements = JSON.parse(blocks[0][1]).requirements;
assert.deepEqual(requirements.map(row => row.id), Array.from({ length: 12 }, (_, i) => `R${String(i + 1).padStart(2, '0')}`));
const historyPresent = Object.fromEntries(history.map(value => [value, read.source.includes(`第${value}次`)]));
assert.ok(Object.values(historyPresent).every(Boolean));
const report = { caseId: 'VERTICAL-001', observedAt: new Date().toISOString(), fileId,
  contentSha256: createHash('sha256').update(read.source).digest('hex'), requirementBlocks: blocks.length,
  requirements: requirements.map(({ id, checks }) => ({ id, checkCount: Array.isArray(checks) ? checks.length : null })),
  targetDenominator: 15, requirementDenominator: 12, globalComplete: false, historyPresent,
  sourceScope: 'Native plan readback; not business/runtime acceptance', writes: 0 };
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ output, historyPresent, targetDenominator: 15, requirementDenominator: 12 }));
