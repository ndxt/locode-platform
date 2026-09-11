import assert from 'node:assert/strict';
import test from 'node:test';
import { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';
import { createLocodeRuntimeToolRegistry } from '../src/runtimeHost.js';

test('design mode exposes ontology discovery and diagnostics without enabling business writes', () => {
  const service = new LocodeArtifactService({ applicationId: 'app1', moduleId: 'module1' });
  for (const chatMode of ['design', 'assistant'] as const) {
    const tools = createLocodeRuntimeToolRegistry({
      chatMode,
      locodeArtifactService: service,
    }).createTools({ planMode: { enabled: false } } as never);
    for (const suffix of ['schema', 'scope', 'summary', 'full', 'neighborhood', 'validate', 'drift',
      'candidates', 'transition_draft', 'action_preview']) {
      const name = `mcp__locode_ontology__${suffix}`;
      const tool = tools.find((candidate) => candidate.name === name);
      assert.ok(tool, `${chatMode}: ${name}`);
      assert.deepEqual(tool.effects, { workspace: 'none', external: 'read' });
    }
    if (chatMode === 'design') {
      for (const name of [
        'mcp__locode_ontology__publish',
        'mcp__locode_ontology__execute',
        'mcp__locode_dictionary__create',
        'mcp__locode_dictionary__update',
      ]) {
        assert.equal(tools.some((tool) => tool.name === name), false, name);
      }
    }
  }
});
