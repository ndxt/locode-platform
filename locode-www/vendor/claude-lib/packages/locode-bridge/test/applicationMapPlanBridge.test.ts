import assert from 'node:assert/strict';
import test from 'node:test';
import type { LocodeArtifactService } from '@local/claude-code-agent-locode-mcp/browser';
import {
  controlActiveApplicationMapPlan,
  setActiveApplicationMapPlanRunInterrupt,
  setActiveApplicationMapPlanRunResume,
  setActiveApplicationMapPlanService,
  settleActiveApplicationMapPlanRun,
} from '../src/applicationMapPlanBridge.js';

function session(status: 'active' | 'paused' | 'staged' = 'active') {
  return {
    planId: 'plan-1',
    applicationId: 'app-1',
    status,
    nodeOrder: ['page-a'],
    activeNodeId: status === 'active' ? 'page-a' : undefined,
    nodeStates: {
      'page-a': { status: status === 'active' ? 'generating' : 'waiting' },
    },
  };
}

test.afterEach(() => {
  setActiveApplicationMapPlanRunInterrupt(undefined);
  setActiveApplicationMapPlanRunResume(undefined);
  setActiveApplicationMapPlanService(undefined);
});

test('plan pause persists before interrupt and resume restarts the same session', async () => {
  let current = session();
  const calls: string[] = [];
  const service = {
    async getApplicationMapPlan() {
      return { session: current };
    },
    async controlApplicationMapPlan(input: { action: 'pause' | 'resume' | 'discard' }) {
      calls.push(input.action);
      current = session(input.action === 'pause' ? 'paused' : 'active');
      return { session: current };
    },
  } as unknown as LocodeArtifactService;
  setActiveApplicationMapPlanService(service);
  setActiveApplicationMapPlanRunInterrupt(() => calls.push('interrupt'));
  setActiveApplicationMapPlanRunResume(async (value) => calls.push(`resume:${value.planId}`));

  await controlActiveApplicationMapPlan('pause');
  assert.deepEqual(calls, ['pause', 'interrupt']);
  await controlActiveApplicationMapPlan('resume');
  assert.deepEqual(calls, ['pause', 'interrupt', 'resume', 'resume:plan-1']);
});

test('settling stages a complete queue and marks an unfinished active node failed', async () => {
  let current = session();
  const calls: string[] = [];
  const service = {
    async getApplicationMapPlan() {
      return { session: current };
    },
    async failApplicationMapPlanActiveNode(input: { error: string }) {
      calls.push(`fail:${input.error}`);
      current = session('paused');
      return { session: current };
    },
    async stageApplicationMapPlan() {
      calls.push('stage');
      current = {
        ...session('staged'),
        nodeStates: { 'page-a': { status: 'completed' } },
      };
      return { session: current, stage: { ok: true, stageId: 'stage-1' } };
    },
  } as unknown as LocodeArtifactService;
  setActiveApplicationMapPlanService(service);

  await settleActiveApplicationMapPlanRun({ error: 'provider failed' });
  assert.deepEqual(calls, ['fail:provider failed']);

  current = {
    ...session(),
    activeNodeId: undefined,
    nodeStates: { 'page-a': { status: 'completed' } },
  };
  await settleActiveApplicationMapPlanRun({});
  assert.deepEqual(calls, ['fail:provider failed', 'stage']);
});
