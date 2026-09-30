import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { ClaudeCodeRuntime } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryStorageAdapter } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/adapters/memoryStorage.js';
import { createTodoWriteTool } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/tools/todo/createTodoWriteTool.js';
import { persistBatch, restoreBatch } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/runtime/batchProgress.js';
import type { ModelAdapter, ModelStreamEvent } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/adapters/types.js';
import type { RuntimeTool } from '../../../../../locode-www/vendor/claude-lib/packages/core/src/tools/types.js';
import { createMemoryWorkspaceAdapter, browserAutoPermission } from '../../../../../locode-www/vendor/claude-lib/test/browserHarness.js';
import { LocodeBackendClient } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/client.js';
import { publishSavedArtifact } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/artifactPublication.js';
import { LOCODE_INTERNAL_TOOLS, LOCODE_ARTIFACT_PUBLISH_TOOL_NAME } from '../../../../../locode-www/vendor/claude-lib/packages/locode-mcp/src/toolDefinitions.js';

// Real model, isolated native contract fixture. No actual backend or business writes.
const output = process.argv[2];
assert.ok(output, 'An explicit evidence output path is required');
const id = 'isolated-api-original';
const digest = 'fixture-reviewed-digest';
let published = false, posts = 0, statusReads = 0, previews = 0;
const toolCalls: Array<{ name: string; confirm?: boolean; ok?: boolean }> = [];
const client = new LocodeBackendClient({ baseUrl: 'http://isolated.fixture', apiPrefix: '', fetchImpl: async (_url, init) => {
  if (init?.method === 'POST') {
    assert.equal(JSON.parse(String(init.body)).expectedDraftDigest, digest);
    posts++; published = true;
    return new Response(JSON.stringify({code: 0, data: {optApiId: id}}));
  }
  statusReads++;
  return new Response(JSON.stringify({code: 0, data: [{ optApiId: id, status: published ? 'published' : 'unpublished',
    hasPublishedVersion: published, draftDigest: digest, publishedDigest: published ? digest : null, contentRevision: '1' }]}));
} });
const definition = LOCODE_INTERNAL_TOOLS.find(d => d.name === LOCODE_ARTIFACT_PUBLISH_TOOL_NAME)!;
assert.ok(definition);
const publication: RuntimeTool = { ...definition,
  effects: {workspace: 'none', external: 'write', observationOnly: input => (input as {confirmPublish?: boolean}).confirmPublish !== true},
  async *execute(input) {
    yield* [];
    const args = input as Parameters<typeof publishSavedArtifact>[2];
    if (!args.confirmPublish) previews++;
    const result = await publishSavedArtifact(client, 'isolated-app', args, async () => ({ok: true, issues: []}));
    toolCalls.push({name: definition.name, confirm: args.confirmPublish === true, ok: result.ok});
    return { content: JSON.stringify(result), data: result, isError: !result.ok };
  },
};
const storage = createMemoryStorageAdapter();
const sessionId = `boundary-${randomUUID()}`;
const paths = ['plan.md', 'one.api.json', ...Array.from({length: 13}, (_, i) => `pending-${i}.json`)];
await persistBatch(storage, sessionId, {id: 'full-task', objective: 'Preserve the full task', scopes: [{id:'full-task', objective:'Preserve the full task', targets:paths}],
  items: paths.map(path => ({path, status:'pending', checks:[]})),
  requirements: {source:'plan.md', knownIds:Array.from({length:12}, (_, i)=>`R${String(i+1).padStart(2,'0')}`),
    rows:Array.from({length:12}, (_, i)=>({id:`R${String(i+1).padStart(2,'0')}`,criterion:`Full requirement ${i+1}`,revision:`r${i+1}`,checks:[]}))}});
const turns: Array<{usage: unknown; stopReason: unknown}> = [];
const traces: string[] = [];
let requests = 0;
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 240_000);
const model: ModelAdapter = { async *stream(request) {
  requests++;
  assert.ok(requests <= 10, 'Bounded model request limit');
  if (request.trace?.traceId) traces.push(request.trace.traceId);
  const {signal: _signal, ...payload} = request;
  const response = await fetch('http://127.0.0.1:3100/api/model/stream', {method:'POST',
    headers:{'content-type':'application/json'}, signal:controller.signal,
    body:JSON.stringify({provider:'zhipu',model:'glm-5.3',request:payload})});
  assert.equal(response.status, 200, 'Model transport response');
  let pending = '';
  const decoder = new TextDecoder();
  for await (const chunk of response.body!) {
    pending += decoder.decode(chunk, {stream:true});
    const lines = pending.split('\n'); pending = lines.pop()!;
    for (const line of lines.filter(Boolean)) {
      const event = JSON.parse(line) as ModelStreamEvent;
      if (event.type === 'message_stop') turns.push({usage:event.usage ?? null, stopReason:event.stopReason});
      yield event;
    }
  }
  if (pending.trim()) yield JSON.parse(pending);
} };
const prompt = `Only process the isolated saved API ${id}, fileType=api. Preview its current publication, confirm the fresh reviewed digest once, independently preview/read back its publication, then stop at this agreed one-target checkpoint using TodoWrite.checkpoint with a precise reason. Keep the existing complete 15-target and R01-R12 ledger; no re-registration, no later target, and no claim of full-task or business success. The fixture publication is authorized. Do not call an unavailable tool. The tools describe the exact contract. This is a synthetic runtime acceptance test, not the oil warehouse task.`;
const runtime = new ClaudeCodeRuntime({adapters:{storage,model,workspace:createMemoryWorkspaceAdapter(),permissions:browserAutoPermission()},
  toolRegistry:{createTools:()=>[createTodoWriteTool(),publication]},defaultModel:'glm-5.3',maxTurns:10,
  thinking:{enabled:true,type:'enabled',effort:'medium',mode:'provider-blocks'},subagents:{enabled:false}});
const startedAt = new Date().toISOString();
let terminal: Record<string, unknown> | null = null, failure: string | null = null;
try {
  const session = await runtime.createSession({sessionId,cwd:'/workspace',resume:true});
  for await (const event of session.send(prompt)) if (event.type === 'result') terminal = {stopReason:event.stopReason,isError:event.isError,usage:event.usage ?? null};
} catch (error) { failure = controller.signal.aborted ? 'BOUNDED_TIMEOUT' : error instanceof Error ? error.name : 'unknown'; }
finally { clearTimeout(timer); await runtime.dispose(); }
const batch = await restoreBatch(storage, sessionId);
const quality = {checkpoint:terminal?.stopReason === 'batch_checkpoint',published,exactlyOneWrite:posts===1,
  independentReadback:statusReads>=5,previewCallsBounded:previews<=3,targets:batch?.items.length,requirements:batch?.requirements?.knownIds.length,
  globalNotSettled:batch?.settled!==true,checkpointPersisted:!!batch?.checkpoint};
const report = {caseId:'RUNTIME-BOUNDARY-001',startedAt,endedAt:new Date().toISOString(),provider:'zhipu',model:'glm-5.3',engine:'Max',thinking:'medium',subagents:false,
  sourceCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),workingTree:true,promptSha256:createHash('sha256').update(prompt).digest('hex'),
  traces:[...new Set(traces)],requests,turns,terminal,failure,posts,statusReads,previews,toolCalls,quality,
  boundaries:['Real model against isolated in-memory native publication contract; no production/backend/business writes.','Cache usage stays separate. Not the fixed five-domain task or an overall token savings claim.']};
await writeFile(output, JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({output,requests,terminal,failure,posts,previews,quality}));
