import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

// A bounded synthetic protocol diagnosis. Returned calls are never executed.
const traceId = `trace_${randomUUID()}`;
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 55_000);
const startedAt = new Date().toISOString();
const calls = new Map();
let textChars = 0, builtinText = false, terminal = null, failure = null;
try {
  const response = await fetch('http://127.0.0.1:3100/api/model/stream', {
    method: 'POST', signal: controller.signal,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ provider: 'zhipu', model: 'glm-5.3', request: {
      model: 'glm-5.3', system: 'Use only the supplied local tool. Call protocol_echo once with value="probe-ok". Do not browse or analyze images. This is a synthetic protocol check, not a business task.',
      messages: [{ id:'probe-user', role:'user', content:'Call protocol_echo now.' }],
      tools: [{ name:'protocol_echo', description:'Read-only echo; no external access or persistent effects.', inputSchema:{ type:'object', properties:{ value:{ type:'string' } }, required:['value'], additionalProperties:false } }],
      thinking:{ mode:'off' }, trace:{ traceId, modelRequestId:`model_${randomUUID()}`, level:'metadata' },
    } }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  let pending = '';
  for await (const chunk of response.body) {
    pending += new TextDecoder().decode(chunk);
    const lines = pending.split('\n'); pending = lines.pop();
    for (const line of lines.filter(Boolean)) {
      const e = JSON.parse(line);
      if (e.type === 'text_delta') { textChars += e.text?.length ?? 0; builtinText ||= /Built-in Tool|analyze_image|webReader/.test(e.text ?? ''); }
      if (e.type === 'tool_use_delta') {
        const key=e.index ?? e.toolUseId;
        const old=calls.get(key) ?? { name:e.name, input:'' };
        old.name=e.name ?? old.name;
        old.input=e.inputMode === 'snapshot' ? (e.inputDelta ?? '') : old.input+(e.inputDelta ?? '');
        calls.set(key,old);
      }
      if(e.type === 'message_stop') terminal={ stopReason:e.stopReason, usage:e.usage ?? null };
      if(e.type === 'error') failure={ code:e.error?.code ?? null, protocolOutcome:e.diagnostics?.protocolOutcome ?? null };
    }
  }
} catch (e) { failure={code:controller.signal.aborted?'PROBE_TIMEOUT':e.name}; }
finally { clearTimeout(timer); }
const projected=[...calls.values()].map(c=>{let value; try {value=JSON.parse(c.input)}catch{} return {name:c.name,inputChars:c.input.length,validExpectedInput:value?.value==='probe-ok'};});
const result={caseId:'VERTICAL-PROTOCOL-001',traceId,startedAt,endedAt:new Date().toISOString(),provider:'zhipu',model:'glm-5.3',textChars,builtinText,terminal,failure,calls:projected,executedCalls:0,boundary:'Single synthetic request without task history. Does not establish five-domain quality or recovery correctness.'};
await writeFile(new URL('./protocol-probe.evidence.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
