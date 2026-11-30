import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { subscribeLocodeAgentCompose } from '../src/composeBridge.js';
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
  assert.equal(commandIds.includes('locode.aiAgents.compose'), true);
  const applicationMapCommandCount = commandIds.filter((id) =>
    id.includes('applicationMapPlan'),
  ).length;
  assert.equal(applicationMapCommandCount, 0);
});

test('the compose command accepts files without prompt text or task context', async () => {
  const plugin = createLocodeAgentPlugin({
    vfs: {} as VirtualFileSystemAdapter,
    getProjectId: () => 'application-1',
    getLocodeContext: () => ({ applicationId: 'application-1', userCode: 'alice' }),
  });
  const command = plugin.contributes?.commands?.find(
    (candidate) => candidate.id === 'locode.aiAgents.compose',
  );
  assert.ok(command);
  const received: unknown[] = [];
  const unsubscribe = subscribeLocodeAgentCompose(
    (request) => {
      received.push(request);
    },
    'application-1',
    'alice',
  );
  try {
    const files = {
      applicationId: 'application-1',
      append: true,
      workspacePaths: ['/workspace/测试 文档.md'],
    };
    assert.deepEqual(await command.execute({} as PluginContext, files), {
      accepted: true,
      pending: false,
    });
    assert.deepEqual(received, [{ ...files, autoSubmit: false }]);
  } finally {
    unsubscribe();
  }
});
