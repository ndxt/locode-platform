import assert from 'node:assert/strict';
import test from 'node:test';
import type { VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { createLocodeAgentPlugin } from '../src/plugin.js';

test('AI Agents auxiliary panel opts into the host floating-window capability', () => {
  const plugin = createLocodeAgentPlugin({
    vfs: {} as VirtualFileSystemAdapter,
    getProjectId: () => 'application-1',
  });

  const panel = plugin.contributes?.auxiliaryPanels?.find(
    (candidate) => candidate.id === 'locode-ai-agents',
  );
  assert.equal(panel?.floatable, true);
  const commandIds = plugin.contributes?.commands?.map((command) => command.id) ?? [];
  assert.equal(commandIds.includes('locode.applicationMapPlan.control'), true);
  assert.equal(commandIds.includes('locode.applicationMapPlan.prepareCommit'), true);
  assert.equal(commandIds.includes('locode.applicationMapPlan.commit'), true);
});
