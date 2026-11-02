import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
const origin = 'https://192.168.137.12:8088',
  stage = path.resolve(process.argv[3] || '');
if (!process.argv[2] || !process.argv[3])
  throw Error('Usage: node stability-readonly.mjs PRIVATE_SESSION_JSON NEW_EVIDENCE_DIRECTORY');
fs.mkdirSync(stage, { recursive: true });
const sessions = JSON.parse(fs.readFileSync(process.argv[2])),
  durationMs = 30 * 60 * 1000,
  start = Date.now(),
  deadline = start + durationMs,
  caseId = 'SP895df430e274666c9fea234cec7930',
  counts = {},
  latencies = [],
  errors = [],
  outFile = stage + '/requests.jsonl';
if (
  Object.keys(sessions).sort().join(',') !==
  ['swt-admin', 'swt-review-a', 'swt-review-b', 'swt-viewer', 'swt-window'].join(',')
)
  throw Error('Exactly five normally authenticated synthetic accounts required');
if (fs.existsSync(outFile)) throw Error('Prior new-database workload exists; reconcile first');
fs.writeFileSync(outFile, '');
async function request(user, path, body, expected = 0) {
  const t = performance.now();
  let row = { at: new Date().toISOString(), user, path, expected };
  try {
    const r = await fetch(origin + '/locode2/api' + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          cookie: sessions[user].cookie,
          origin,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000),
      }),
      d = await r.json();
    row = {
      ...row,
      http: r.status,
      code: d.code,
      ms: Math.round((performance.now() - t) * 100) / 100,
    };
    if (r.status !== 200 || d.code !== expected)
      throw Error('Unexpected HTTP/code ' + r.status + '/' + d.code);
    if (path.includes('c8f31a11') && expected === 0 && d.data?.djId !== caseId)
      throw Error('Wrong business detail');
    if (path.includes('options') && d.data?.objList?.length !== 3)
      throw Error('Dictionary changed');
    row.passed = true;
  } catch (e) {
    row.ms ??= Math.round((performance.now() - t) * 100) / 100;
    row.passed = false;
    row.error = e.message;
    errors.push(row);
  }
  counts[user] = (counts[user] || 0) + 1;
  latencies.push(row.ms ?? performance.now() - t);
  fs.appendFileSync(outFile, JSON.stringify(row) + '\n');
}
async function worker(user) {
  let n = 0;
  while (Date.now() < deadline) {
    const routes = [
      () =>
        request(user, '/res/options/query', {
          applicationId: 'swt_native',
          source: 'dictionary',
          catalogCode: 'arrivedway',
        }),
      () =>
        request(
          user,
          '/dde/run/c8f31a11?djId=' + caseId,
          undefined,
          user === 'swt-admin' ? 403 : 0,
        ),
      () =>
        request(
          user,
          '/dde/run/0e9c48f4?pageNo=' + ((n++ % 2) + 1) + '&pageSize=1&userCode=Ud6fbfar',
          undefined,
          user === 'swt-admin' ? 403 : 0,
        ),
    ];
    for (const call of routes) {
      if (Date.now() >= deadline) break;
      await call();
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const timer = setInterval(
  () =>
    console.log(
      JSON.stringify({
        elapsedSeconds: Math.floor((Date.now() - start) / 1000),
        requests: latencies.length,
        errors: errors.length,
      }),
    ),
  60000,
);
console.log('Starting actual 30-minute five-user read/isolation workload');
await Promise.all(Object.keys(sessions).map(worker));
clearInterval(timer);
latencies.sort((a, b) => a - b);
const result = {
  sourceDatabase: 'jsswtsp_oracle_mig',
  schema: 'jsswtsp',
  caseId,
  syntheticCase: true,
  started: new Date(start).toISOString(),
  ended: new Date().toISOString(),
  elapsedMs: Date.now() - start,
  durationRequestedMs: durationMs,
  concurrentUsers: 5,
  counts,
  total: latencies.length,
  unexpectedErrors: errors.length,
  expectedDeniedRole: 'swt-admin',
  operations: [
    'dictionary options',
    'published business detail',
    'task pagination with forged user parameter',
  ],
  writes: false,
  p50Ms: latencies[Math.floor(latencies.length * 0.5)],
  p95Ms: latencies[Math.floor(latencies.length * 0.95)],
  p99Ms: latencies[Math.floor(latencies.length * 0.99)],
  maxMs: latencies.at(-1),
  errors: errors.slice(0, 30),
};
fs.writeFileSync(stage + '/summary.json', JSON.stringify(result, null, 2));
console.log(JSON.stringify(result));
if (errors.length) process.exitCode = 1;
