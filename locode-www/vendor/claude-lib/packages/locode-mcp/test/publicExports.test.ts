import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('compiled MCP root and browser exports expose the publication contract', () => {
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    const root = await import('@local/claude-code-agent-locode-mcp');
    const browser = await import('@local/claude-code-agent-locode-mcp/browser');
    console.log(JSON.stringify([root.LOCODE_ARTIFACT_PUBLISH_TOOL_NAME, browser.LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
      typeof root.LocodeArtifactService.prototype.publishArtifact, typeof browser.LocodeArtifactService.prototype.publishArtifact]));
  `,
    ],
    { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' },
  );
  assert.deepEqual(JSON.parse(result), [
    'mcp__locode_artifact__publish',
    'mcp__locode_artifact__publish',
    'function',
    'function',
  ]);
});

test('compiled MCP root and browser exports expose the same progress verification contract', () => {
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    const root = await import('@local/claude-code-agent-locode-mcp');
    const browser = await import('@local/claude-code-agent-locode-mcp/browser');
    console.log(JSON.stringify([root, browser].map(entry => [
      entry.LOCODE_PROGRESS_REVIEW_TOOL_NAME, entry.LOCODE_PROGRESS_VERIFY_TOOL_NAME,
      typeof entry.LocodeArtifactService.prototype.reviewBusinessProgress,
      typeof entry.LocodeArtifactService.prototype.verifyBusinessProgress
    ])));
  `,
    ],
    { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' },
  );
  const expected = [
    'mcp__locode_progress__review',
    'mcp__locode_progress__verify',
    'function',
    'function',
  ];
  assert.deepEqual(JSON.parse(result), [expected, expected]);
});
