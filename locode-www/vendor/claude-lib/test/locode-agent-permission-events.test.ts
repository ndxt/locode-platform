import { describe, expect, it } from 'vitest';
import type { AgentStreamEvent } from '../packages/core/src/index.js';
import {
  partitionPendingPermissionsByRunIds,
  reconcilePendingPermissions,
  resolvePendingTimelinePermissionsForRuns,
  unwrapPermissionEvent,
} from '../packages/locode-bridge/src/permissionEvents.js';

const request = {
  type: 'permission_request' as const,
  requestId: 'permission-1',
  toolUseId: 'tool-1',
  toolName: 'Write',
  input: { file_path: '/workspace/example.page.json' },
  message: 'Create /workspace/example.page.json',
};

describe('Locode background permission events', () => {
  it('normalizes direct requests with their sub-agent run identity', () => {
    expect(
      unwrapPermissionEvent(request, {
        agentId: 'agent-1',
        runId: 'run-1',
        displayName: 'Curie',
      }),
    ).toMatchObject({
      ...request,
      agentId: 'agent-1',
      runId: 'run-1',
      displayName: 'Curie',
    });
  });

  it('unwraps nested sub-agent permission requests and resolutions', () => {
    const wrappedRequest: AgentStreamEvent = {
      type: 'subagent_event',
      agentId: 'agent-wrapper',
      event: {
        type: 'subagent_event',
        agentId: 'agent-inner',
        event: request,
      },
    };
    expect(
      unwrapPermissionEvent(wrappedRequest, {
        agentId: 'agent-run',
        runId: 'run-1',
        displayName: 'Turing',
      }),
    ).toMatchObject({
      type: 'permission_request',
      requestId: 'permission-1',
      agentId: 'agent-inner',
      runId: 'run-1',
      displayName: 'Turing',
    });

    expect(
      unwrapPermissionEvent({
        type: 'subagent_event',
        agentId: 'agent-wrapper',
        event: {
          type: 'permission_resolved',
          requestId: 'permission-1',
          decision: { behavior: 'allow' },
        },
      }),
    ).toEqual({
      type: 'permission_resolved',
      requestId: 'permission-1',
      decision: { behavior: 'allow' },
    });
  });

  it('deduplicates repeated requests without losing the richer run identity', () => {
    const enriched = unwrapPermissionEvent(request, {
      agentId: 'agent-1',
      runId: 'run-1',
      displayName: 'Noether',
    });
    expect(enriched?.type).toBe('permission_request');
    if (!enriched || enriched.type !== 'permission_request') return;

    const first = reconcilePendingPermissions([], enriched);
    const duplicate = reconcilePendingPermissions(first, request);
    expect(duplicate).toHaveLength(1);
    expect(duplicate[0]).toMatchObject({
      requestId: 'permission-1',
      agentId: 'agent-1',
      runId: 'run-1',
      displayName: 'Noether',
    });
    expect(reconcilePendingPermissions(duplicate, enriched)).toBe(duplicate);
  });

  it('upgrades a sparse delivery and removes it after resolution', () => {
    const first = reconcilePendingPermissions([], request);
    const enriched = unwrapPermissionEvent(request, {
      agentId: 'agent-1',
      runId: 'run-1',
      displayName: 'Euler',
    });
    expect(enriched?.type).toBe('permission_request');
    if (!enriched || enriched.type !== 'permission_request') return;

    const upgraded = reconcilePendingPermissions(first, enriched);
    expect(upgraded[0]).toMatchObject({
      agentId: 'agent-1',
      runId: 'run-1',
      displayName: 'Euler',
    });
    expect(
      reconcilePendingPermissions(upgraded, {
        type: 'permission_resolved',
        requestId: 'permission-1',
        decision: { behavior: 'deny', message: 'Denied by user.' },
      }),
    ).toEqual([]);
  });

  it('does not revive a request after it was resolved or its run terminated', () => {
    const resolvedRequestIds = new Set<string>();
    const terminalRunIds = new Set<string>();
    const tombstones = {
      closedRequestIds: resolvedRequestIds,
      terminalRunIds,
    };
    let pending = reconcilePendingPermissions([], request, tombstones);
    resolvedRequestIds.add('permission-1');
    pending = reconcilePendingPermissions(
      pending,
      {
        type: 'permission_resolved',
        requestId: 'permission-1',
        decision: { behavior: 'allow' },
      },
      tombstones,
    );
    expect(reconcilePendingPermissions(pending, request, tombstones)).toEqual([]);

    const runRequest = { ...request, requestId: 'permission-2', runId: 'run-2' };
    terminalRunIds.add('run-2');
    expect(
      reconcilePendingPermissions([], runRequest, {
        closedRequestIds: resolvedRequestIds,
        terminalRunIds,
      }),
    ).toEqual([]);
  });

  it('removes only permissions owned by the stopped child runs', () => {
    const rootRequest = { ...request, requestId: 'permission-root' };
    const firstChild = { ...request, requestId: 'permission-child-1', runId: 'run-1' };
    const secondChild = { ...request, requestId: 'permission-child-2', runId: 'run-2' };
    const { remaining, removed } = partitionPendingPermissionsByRunIds(
      [rootRequest, firstChild, secondChild],
      new Set(['run-1', 'run-2']),
    );

    expect(remaining.map((item) => item.requestId)).toEqual(['permission-root']);
    expect(removed.map((item) => item.requestId)).toEqual([
      'permission-child-1',
      'permission-child-2',
    ]);
  });

  it('marks only terminal child permission cards as no longer pending', () => {
    const rootCard = {
      type: 'permission' as const,
      id: 'permission_root',
      requestId: 'permission-root',
      toolName: 'Write',
      input: {},
      message: 'Root write',
      status: 'pending' as const,
      createdAt: 1,
      updatedAt: 1,
    };
    const childCard = {
      ...rootCard,
      id: 'permission_child',
      requestId: 'permission-child',
      message: 'Child write',
      runId: 'run-1',
    };
    const decision = { behavior: 'deny' as const, message: 'Sub-agent ended.' };
    const items = resolvePendingTimelinePermissionsForRuns(
      [rootCard, childCard],
      new Set(['run-1']),
      decision,
      10,
    );

    expect(items[0]).toBe(rootCard);
    expect(items[1]).toMatchObject({
      requestId: 'permission-child',
      status: 'deny',
      decision,
      updatedAt: 10,
    });
  });
});
