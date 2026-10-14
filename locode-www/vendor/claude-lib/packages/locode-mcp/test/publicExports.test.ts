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

test('compiled MCP root and browser exports expose ordinary plans without obsolete progress tools', () => {
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    const root = await import('@local/claude-code-agent-locode-mcp');
    const browser = await import('@local/claude-code-agent-locode-mcp/browser');
    console.log(JSON.stringify([root, browser].map(entry => [
      entry.LOCODE_PLAN_READ_TOOL_NAME, entry.LOCODE_PLAN_STAGE_TOOL_NAME,
      typeof entry.parseMarkdownPlan,
      typeof entry.LocodeArtifactService.prototype.readBusinessProgressRecord,
      entry.LOCODE_INTERNAL_TOOLS.some(tool => tool.name.startsWith('mcp__locode_progress__'))
    ])));
  `,
    ],
    { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' },
  );
  const expected = [
    'mcp__locode_plan__read',
    'mcp__locode_plan__stage',
    'function',
    'function',
    false,
  ];
  assert.deepEqual(JSON.parse(result), [expected, expected]);
});
