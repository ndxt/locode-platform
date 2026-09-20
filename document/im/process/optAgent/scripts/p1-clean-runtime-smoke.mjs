// Packaged Node restart from an empty runtime directory, using the existing test Java backend.
// No model credentials/configuration files are copied. No external model calls.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { mkdtemp, copyFile, readFile, readdir, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = new URL('../../../../../', import.meta.url);
const output = new URL('locode-platform-core/target/', root);
const directory = await mkdtemp(fileURLToPath(new URL('p1-clean-runtime-', output)));
const report = { at: new Date().toISOString(), runtimeDirectory: directory, javaBackend: 'existing test backend', modelCalls: 0, businessWrites: false, roleChanges: false, checks: [] };
const check = (name, passed) => { report.checks.push({ name, passed: !!passed }); assert.ok(passed, name); };
for (const name of ['server.cjs', 'server.mjs']) await copyFile(new URL(`locode-www/vendor/claude-lib/apps/web-api/dist/${name}`, root), `${directory}/${name}`);
const reservation = createServer();
reservation.listen(0, '127.0.0.1');
await once(reservation, 'listening');
const port = reservation.address().port;
await new Promise(resolve => reservation.close(resolve));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|SystemRoot|WINDIR|TEMP|TMP|COMSPEC|PATHEXT)$/i.test(key)));
Object.assign(env, { WEB_API_PORT: String(port), WEB_API_ENV_FILE: `${directory}/absent.env`, AGENT_RUNTIME_STATE_FILE: `${directory}/absent-runtime-state.json`, LOCODE_API_BASE_URL: 'http://127.0.0.1:8080/apis', AI_PROVIDER: 'zhipu', AGENT_RUNTIME_MODEL: 'glm-5.3', ZHIPU_MODEL: 'glm-5.3' });
let child;
const stop = async () => {
  if (child && child.exitCode === null) {
    const exit = once(child, 'exit'); child.kill(); await exit;
  }
};
async function start() {
  child = spawn(process.execPath, ['server.cjs'], { cwd: directory, env, windowsHide: true, stdio: 'ignore' });
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    assert.equal(child.exitCode, null, 'Packaged server exited during startup');
    try { if ((await fetch(`http://127.0.0.1:${port}/api/model/options`, { signal: AbortSignal.timeout(1000) })).ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Packaged server did not become ready');
}
async function smoke(flag) {
  const run = spawn(process.execPath, [fileURLToPath(new URL('p1-runtime-smoke.mjs', import.meta.url)), flag], { cwd: fileURLToPath(root), env: { ...env, OPT_AGENT_RUNTIME_BASE: `http://127.0.0.1:${port}/api/agent/runtime` }, windowsHide: true, stdio: 'ignore' });
  const [code] = await once(run, 'exit');
  const result = JSON.parse(await readFile(new URL(flag === '--seed' ? 'p1-runtime-smoke.json' : 'p1-runtime-restart.json', output), 'utf8'));
  report[flag === '--seed' ? 'freshStart' : 'restart'] = result;
  assert.equal(code, 0, result.failure ?? 'Child smoke failed');
}
try {
  check('Runtime directory contains only packaged server files', (await readdir(directory)).sort().join(',') === 'server.cjs,server.mjs');
  await start();
  await smoke('--seed');
  check('Clean packaged server supports dynamic scopes and Java sessions', true);
  await stop();
  await start();
  await smoke('--verify-restart');
  check('Restart restores Java history without local state files', true);
  check('No runtime state file created by dynamic business assistant', await stat(`${directory}/absent-runtime-state.json`).then(() => false, () => true));
  check('No legacy tool-set JSON supplied or created', !(await readdir(directory, { recursive: true })).some(path => /tool.?sets?.*\.json$/i.test(path)));
} catch (error) { report.failure = error.message; process.exitCode = 1; }
finally {
  await stop();
  await writeFile(new URL('p1-clean-runtime-result.json', output), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, freshStart: report.freshStart && { checks: report.freshStart.checks.length, failure: report.freshStart.failure }, restart: report.restart && { checks: report.restart.checks.length, failure: report.restart.failure } }, null, 2));
}
