import { readFile, writeFile } from 'node:fs/promises';
import { CapabilityStore } from '../../../../../locode-www/apps/applications/src/runtime/agent/capability-store.ts';

// Requires a fresh, explicit approval for this batch. Run via web-api's tsx loader.
// The checkpoint prevents accidental repeat model calls on rerun.
if (!process.argv.includes('--approved-glm-5.3')) throw new Error('This run requires explicit approval');
const root = new URL('../../../../../', import.meta.url);
const reportUrl = new URL('locode-platform-core/target/p1-model-acceptance.json', root);
const previous = await readFile(reportUrl, 'utf8').then(JSON.parse).catch(() => null);
if (previous?.turns?.length && !process.argv.includes('--resume-approved-batch')) throw new Error('A model batch already exists; inspect its outcomes before another run');
const accounts = await readFile(new URL('document/model-design/process/test-ontplogy-case.md', root), 'utf8');
const base = 'http://127.0.0.1:8080/apis';
const runtime = 'http://127.0.0.1:8890/api/agent/runtime';
const report = previous?.turns?.length ? previous : { at: new Date().toISOString(), provider: 'zhipu', model: 'glm-5.3', authorizedTurnLimit: 6,
  businessWrites: false, roleChanges: false, turns: [], cleanup: [] };
const save = () => writeFile(reportUrl, JSON.stringify(report, null, 2));
const tokens = new Map();
const sessions = [];
async function request(role, path, method = 'GET', body, origin = runtime) {
  return fetch(origin + path, { method, redirect: 'manual', signal: AbortSignal.timeout(150000),
    headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:8890', ...(tokens.has(role) ? { 'x-auth-token': tokens.get(role) } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}
try {
  const defaults = await (await fetch('http://127.0.0.1:3100/api/model/options')).json();
  if (defaults.defaultProvider !== 'zhipu' || defaults.defaultModel !== 'glm-5.3') throw new Error('Runtime default model mismatch');
  for (const role of ['A', 'B']) {
    const match = accounts.match(new RegExp(`^\\| ${role} \\| (User${role}) \\| ([^|]+) \\|`, 'm'));
    const login = await request(role, '/sys/auth/testLogin', 'POST', { username: match[1], password: match[2].trim(), topUnit: 'Toftxj8v', loginSource: 'p1-model-acceptance' }, base);
    const token = login.headers.get('x-auth-token');
    if (!token || (await login.json()).code !== 0) throw new Error('Login failed');
    tokens.set(role, token);
  }
  const scenarios = [
    { role: 'A', kind: 'navigation', message: '我要领油，请帮我打开出库申请页面。我会进入页面后自己填写，不要提交。' },
    { role: 'A', kind: 'navigation', message: '打开我的申请列表，我要查看自己已经提交的申请。只导航，不调用业务查询接口。' },
    { role: 'A', kind: 'statistics', message: '请查询我在2099-01-01至2099-01-02的申请单状态分布，包含所有审批状态。只使用状态分布统计接口，不查询其他日期。' },
    { role: 'B', kind: 'task', message: '我要处理待审核申请，请列出我本人待办的办理页面入口。有多个待办就让我选择，不要审批或查询单据详情。' },
    { role: 'A', kind: 'clarification', message: '申请相关的入口有哪些？我还没决定是新增申请还是查看已有申请，先帮我区分，不要查询数据或替我选定页面。' },
  ];
  if (process.argv.includes('--resume-approved-batch')) {
    // Only recover this batch's exact fixed questions, after their running lease expires.
    for (const role of ['A', 'B']) {
      const list = await (await request(role, '/sessions?applicationId=TestOnt01&profileId=default')).json();
      for (const item of list.sessions ?? []) {
        const stored = await (await request(role, `/im/agent/conversations/${item.sessionId}`, 'GET', undefined, base)).json();
        const state = stored.data?.state;
        if (!state || state.session.createdAt < report.at || !state.messages.some(m => m.role === 'user' && scenarios.some(s => s.role === role && s.message === m.content))) continue;
        if (state.session.turnLeaseUntil && Date.parse(state.session.turnLeaseUntil) > Date.now()) throw new Error('Prior model turn lease still active');
        const removed = await request(role, `/im/agent/conversations/${item.sessionId}?revision=${stored.data.revision}`, 'DELETE', undefined, base);
        const result = await removed.json();
        report.cleanup.push({ role, recovered: true, deleted: removed.ok && result.code === 0 });
      }
    }
  }
  for (const scenario of scenarios) {
    if (report.turns.some(t => t.message === scenario.message && t.status === 'PASSED')) continue;
    if (report.turns.length >= 6) throw new Error('Approved turn budget exhausted');
    const role = scenario.role;
    const created = await request(role, '/sessions', 'POST', { applicationId: 'TestOnt01', profileId: 'default', modelProvider: 'zhipu', model: 'glm-5.3' });
    const session = await created.json();
    if (!created.ok || !session.sessionId) throw new Error('Session creation failed');
    sessions.push({ role, id: session.sessionId });
    const stored = await (await request(role, `/im/agent/conversations/${session.sessionId}`, 'GET', undefined, base)).json();
    const modelSession = stored.data?.state?.session;
    if (modelSession?.modelProvider !== 'zhipu' || modelSession?.model !== 'glm-5.3') throw new Error('Default model is not zhipu/glm-5.3; no model request sent');
    const capability = new CapabilityStore({ applicationId: 'TestOnt01', topUnit: 'Toftxj8v', userCode: role === 'A' ? 'Urlk7ejo' : 'Uscubjwi', loginEpoch: 'acceptance' },
      (path, init) => fetch(base + path, { ...init, headers: { ...init?.headers, 'x-auth-token': tokens.get(role) } }));
    const candidates = (await capability.candidates(scenario.message)).slice(0, 5);
    const navigationCandidates = await capability.navigationCandidates(scenario.message);
    const turn = { role, sessionId: session.sessionId, kind: scenario.kind, message: scenario.message, status: 'STARTED', candidateCount: candidates.length, navigationCount: navigationCandidates.length };
    report.turns.push(turn); await save();
    const response = await request(role, `/sessions/${session.sessionId}/messages/stream`, 'POST', { message: scenario.message, candidates, navigationCandidates });
    const raw = await response.text();
    const events = raw.split(/\r?\n\r?\n/).flatMap(block => {
      const event = block.match(/^event: (.+)$/m)?.[1];
      const data = block.match(/^data: (.+)$/m)?.[1];
      return event && data ? [{ event, data: JSON.parse(data) }] : [];
    });
    const results = events.filter(e => e.event === 'tool_result');
    turn.http = response.status;
    turn.errors = events.filter(e => e.event === 'error').map(e => e.data);
    turn.answer = events.filter(e => e.event === 'message_delta').map(e => e.data.text).join('');
    turn.tools = results.map(e => ({ toolId: e.data.toolId, success: e.data.success, readOnly: e.data.readOnly,
      ...(e.data.result?.navigation ? { navigation: { source: e.data.result.navigation.source, title: e.data.result.navigation.title, pageId: e.data.result.navigation.pageId } } : {}) }));
    turn.persisted = (await (await request(role, `/sessions/${session.sessionId}`)).json()).messages?.length >= 2;
    const expectedResult = scenario.kind === 'clarification'
      ? results.length === 0 && /申请/.test(turn.answer) && /新增|新建|发起|创建/.test(turn.answer) && /查看|查询|已有|列表/.test(turn.answer)
      : scenario.kind === 'statistics' ? results.some(e => e.data.success && !e.data.result?.navigation)
      : results.some(e => e.data.success && e.data.result?.navigation?.source === (scenario.kind === 'task' ? 'task' : 'menu'));
    turn.status = response.ok && events.some(e => e.event === 'message_done') && !turn.errors.length && turn.persisted && expectedResult ? 'PASSED' : 'FAILED';
    await save(); console.log(JSON.stringify({ role, kind: turn.kind, status: turn.status, tools: turn.tools, errors: turn.errors }));
    if (turn.status !== 'PASSED') { process.exitCode = 1; break; }
  }
} catch (error) {
  report.failure = error.message; process.exitCode = 1;
} finally {
  for (const session of sessions) {
    const response = await request(session.role, `/sessions/${session.id}`, 'DELETE').catch(() => null);
    report.cleanup.push({ role: session.role, deleted: response?.ok === true });
    if (!response?.ok) process.exitCode = 1;
  }
  await save(); console.log(JSON.stringify({ turns: report.turns.length, passed: report.turns.filter(t => t.status === 'PASSED').length, cleanup: report.cleanup, failure: report.failure }));
}
