import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

// Use a freshly built image. The container has no network, host environment file,
// or writable image filesystem; only its own temporary runtime directory is writable.
const image = process.argv[2];
if (!image || image.startsWith('-')) {
  throw new Error('Usage: node docker/agent/test-image.mjs <image>');
}
const root = new URL('../../', import.meta.url);
const runner = fileURLToPath(
  new URL('vendor/claude-lib/apps/web-api/test/fixtures/built-attachment-runner.mjs', root),
);
const pdf = fileURLToPath(new URL('test/fixtures/documents/low-code-engine-whitepaper.pdf', root));
const name = `locode-agent-verification-${randomUUID()}`;
const docker = (args) =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    timeout: 180_000,
    maxBuffer: 4 * 1024 * 1024,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const description = JSON.parse(docker(['image', 'inspect', image]))[0];
assert.equal(description.Os, 'linux');
assert.equal(description.Architecture, 'amd64');

let created = false;
try {
  docker([
    'create',
    '--name',
    name,
    '--network',
    'none',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=64m',
    '--tmpfs',
    '/app/.agent-runtime:rw,noexec,nosuid,size=128m',
    '--env',
    'AGENT_TRACE_LEVEL=off',
    '--mount',
    `type=bind,source=${runner},target=/verification/runner.mjs,readonly`,
    '--mount',
    `type=bind,source=${pdf},target=/verification/whitepaper.pdf,readonly`,
    image,
  ]);
  created = true;
  docker(['start', name]);
  const health = JSON.parse(
    docker([
      'exec',
      name,
      'node',
      '--input-type=module',
      '-e',
      `
      import assert from 'node:assert/strict';
      import { readFile } from 'node:fs/promises';
      const dependencies = JSON.parse(await readFile('/app/runtime-dependencies.json', 'utf8'));
      assert.equal(dependencies.platform, 'linux');
      assert.equal(dependencies.arch, 'x64');
      assert.ok(dependencies.packages.some(pkg => pkg.name === '@napi-rs/canvas-linux-x64-gnu'));
      let health;
      for (let attempt = 0; attempt < 30; attempt++) {
        try {
          const response = await fetch('http://127.0.0.1:3100/api/agent/health');
          assert.equal(response.status, 200);
          health = await response.json();
          break;
        } catch (error) {
          if (attempt === 29) throw error;
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }
      assert.equal(health.ok, true);
      assert.equal(health.envFile, undefined);
      const response = await fetch('http://127.0.0.1:3100/api/agent/skills');
      assert.equal(response.status, 200);
      const { skills } = await response.json();
      assert.ok(skills.some(skill => skill.name === 'locode-page'));
      console.log(JSON.stringify({ ok: health.ok, skillCount: skills.length, dependencies }));
    `,
    ]),
  );
  const extraction = JSON.parse(
    docker([
      'exec',
      name,
      'node',
      '/verification/runner.mjs',
      'file:///app/server.mjs',
      '/verification/whitepaper.pdf',
    ]),
  );
  assert.equal(extraction.externalFetchCalls, 0);
  assert.equal(extraction.sharedEnvFileLoaded, false);
  for (const route of extraction.routes) {
    assert.equal(route.valid.status, 200);
    assert.equal(route.valid.extracted, true, route.valid.error);
    assert.equal(route.valid.hasContentsHeading, true);
    assert.equal(route.valid.hasLowCodeText, true);
    assert.equal(route.valid.hasLastPageMarker, true);
    assert.ok(route.valid.textLength > 1000);
    assert.equal(route.invalid.extracted, false);
    assert.match(route.invalid.error, /invalid pdf/i);
    assert.deepEqual(route.afterInvalid, route.valid);
  }
  assert.equal(extraction.routes[0].valid.textSHA256, extraction.routes[1].valid.textSHA256);
  // Exercise the exact command installed in the image's HEALTHCHECK as well.
  const check = description.Config.Healthcheck.Test;
  assert.equal(check[0], 'CMD-SHELL');
  docker(['exec', name, 'sh', '-c', check[1]]);
  console.log(
    JSON.stringify(
      {
        image,
        imageId: description.Id,
        platform: `${description.Os}/${description.Architecture}`,
        network: 'none',
        readOnly: true,
        health,
        extraction,
      },
      null,
      2,
    ),
  );
} finally {
  if (created) docker(['rm', '--force', name]);
}
