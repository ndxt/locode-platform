import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const root = new URL('../../../../../', import.meta.url);
const require = createRequire(new URL('locode-www/vendor/claude-lib/packages/locode-mcp/package.json', root));
const Ajv = require('ajv');
const schema = JSON.parse(await readFile(new URL('../p0-interaction-contract.schema.json', import.meta.url), 'utf8'));
const examples = JSON.parse(await readFile(new URL('../p0-interaction-examples.json', import.meta.url), 'utf8'));
const validate = new Ajv({ strict: true, allowUnionTypes: true, allErrors: true }).compile(schema);
for (const example of examples) assert.ok(validate(example), JSON.stringify(validate.errors));
const invalid = [
  { ...examples[0], url: 'https://untrusted.invalid' },
  { ...examples[0], pageId: '../unbound' },
  { ...examples[1], type: 'action.sql', sql: 'select 1' },
  { ...examples[1], policyDigest: 'stale' },
  { ...examples[1], scope: { applicationId: 'TestOnt01' } },
  { ...examples[2], data: undefined },
  { ...examples[2], status: 'failed', message: 'Failed' },
];
for (const example of invalid) assert.equal(validate(example), false, 'Invalid fixture was accepted');
console.log(JSON.stringify({ valid: examples.length, invalidRejected: invalid.length, passed: true }));
