import { describe, expect, it } from 'vitest';
import { readRealtimeMcpActivities } from './mcp-realtime-activity';

function createActivity(sequence = 1) {
  return {
    type: 'mcp-activity',
    schemaVersion: 1,
    eventId: `event-${sequence}`,
    operationId: 'operation-1',
    phase: 'succeeded',
    applicationId: 'app-1',
    statusScope: 'scope-1',
    occurredAt: '2026-08-12T10:00:00.000Z',
    toolName: 'artifact_commit',
    targets: [
      {
        targetId: 'page-1',
        kind: 'file',
        fileId: 'page-1',
        surface: 'page',
        action: 'updated',
      },
    ],
    sequence,
    detectedAt: 1_000,
    expiresAt: 10_000,
  };
}

describe('readRealtimeMcpActivities', () => {
  it('parses direct updates and snapshot replay in sequence order', () => {
    expect(readRealtimeMcpActivities(createActivity(), 'app-1', 'scope-1', 2_000)).toHaveLength(1);
    const replay = readRealtimeMcpActivities(
      {
        type: 'snapshot',
        applicationId: 'app-1',
        statusScope: 'scope-1',
        clients: [],
        activities: [createActivity(2), createActivity(1)],
      },
      'app-1',
      'scope-1',
      2_000,
    );
    expect(replay.map((item) => item.sequence)).toEqual([1, 2]);
  });

  it('rejects another application/scope, expired messages and unknown target kinds', () => {
    expect(readRealtimeMcpActivities(createActivity(), 'app-2', 'scope-1', 2_000)).toEqual([]);
    expect(readRealtimeMcpActivities(createActivity(), 'app-1', 'scope-2', 2_000)).toEqual([]);
    expect(readRealtimeMcpActivities(createActivity(), 'app-1', 'scope-1', 11_000)).toEqual([]);
    expect(
      readRealtimeMcpActivities(
        {
          ...createActivity(),
          targets: [{ targetId: 'bad', kind: 'url', url: 'https://example.com' }],
        },
        'app-1',
        'scope-1',
        2_000,
      ),
    ).toEqual([]);
  });
});
