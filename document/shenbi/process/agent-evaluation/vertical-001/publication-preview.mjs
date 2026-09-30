import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { connect } from './backend.mjs';

const [fileId, fileType, output] = process.argv.slice(2);
assert.ok(fileId && ['api', 'page', 'mobile'].includes(fileType) && output, 'Explicit native ID, supported type and output required');
const { service } = await connect();
// This collector never passes confirmation and cannot issue a publication POST.
const result = await service.publishArtifact({ fileId, fileType });
assert.equal(result.writeAttempted, false);
const evidence = { observedAt: new Date().toISOString(), fileId, fileType, ok: result.ok,
  requiresConfirmation: result.requiresConfirmation, writeAttempted: result.writeAttempted,
  readback: result.readback, status: result.status, runtimeAcceptance: result.runtimeAcceptance,
  validation: { ok: result.validation?.ok ?? null, issueCount: result.validation?.issues?.length ?? null },
  boundaries: ['Authenticated native saved-draft preview only; no publication write or business acceptance.', 'Native digest and revision are distinct from collector content hashes.'] };
await writeFile(output, JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
