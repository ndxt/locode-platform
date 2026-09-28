import { expect, it } from 'vitest';
import {
  verifyBatchTargets,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';
import type { RuntimeTool } from '../packages/core/src/tools/types.js';

it('resource verifier wins over file suffix matching and receives registered checks without path resolution', async () => {
  const path = 'resource://scope/item.md';
  const checks = [{ pointer: '/ok', equals: true }];
  const batch: BatchProgress = {
    id: 'scope',
    objective: 'scope',
    scopes: [{ id: 'scope', objective: 'scope', targets: [path] }],
    items: [{ path, checks, reviewed: true, status: 'in_progress' }],
  };
  let received: unknown;
  const tools = [
    {
      taskVerification: {
        supports: (value: string) => value.endsWith('.md'),
        read: async () => {
          throw new Error('File verifier selected');
        },
      },
    },
    {
      taskVerification: {
        targetKind: 'resource',
        supports: (value: string) => value.startsWith('resource://'),
        read: async (_path: string, _services: unknown, value: unknown) => {
          received = value;
          return { expected: { ok: true }, actual: { ok: true }, valid: true, details: [] };
        },
      },
    },
  ] as RuntimeTool[];
  const services = {
    workspace: {
      cwd: () => '/workspace',
      resolvePath: async () => {
        throw new Error('Resource treated as file');
      },
    },
    currentDirectory: '/workspace',
    abortSignal: new AbortController().signal,
  } as never;
  await verifyBatchTargets(batch, tools, services, { requestedPaths: [path] });
  expect(received).toEqual(checks);
  expect(batch.items[0]?.status).toBe('completed');
});

it('an unreadable resource preserves its checkpoint while another resource completes', async () => {
  const targets = ['resource://scope/unavailable', 'resource://scope/ready'];
  const batch: BatchProgress = {
    id: 'scope',
    objective: 'scope',
    scopes: [{ id: 'scope', objective: 'scope', targets }],
    items: targets.map((path) => ({
      path,
      checks: [{ pointer: '/ok', equals: true }],
      reviewed: true,
      status: 'in_progress',
    })),
  };
  const tools = [
    {
      taskVerification: {
        targetKind: 'resource',
        supports: () => true,
        read: async (path: string) => {
          if (path.endsWith('unavailable')) throw new Error('permission denied');
          return { expected: { ok: true }, actual: { ok: true }, valid: true, details: [] };
        },
      },
    },
  ] as RuntimeTool[];
  await verifyBatchTargets(batch, tools, { abortSignal: new AbortController().signal } as never);
  expect(batch.items[0]?.verification?.readback).toBe('unknown');
  expect(batch.items[0]?.status).toBe('in_progress');
  expect(batch.items[1]?.status).toBe('completed');
  expect(batch.scopes[0]?.targets).toEqual(targets);
});
