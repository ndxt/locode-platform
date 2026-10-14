import { describe, expect, it } from 'vitest';
import { markdownRequirementInventory } from '../packages/core/src/runtime/markdownRequirements.js';
import {
  captureRequirements,
  requirementCoverage,
  requirementBindings,
} from '../packages/core/src/runtime/batchRequirements.js';
import type { BatchProgress } from '../packages/core/src/runtime/batchProgress.js';

const markdown =
  '# Module plan\n\n## Tasks\n### T01 Add filter\n状态：进行中\n完成结果：Support batch filtering\n核对：T01-A01 Preserve access restrictions\n### T02 Confirm empty batches\n完成结果：Define the empty-batch rule\n';

function batch(): BatchProgress {
  return {
    id: 'module',
    objective: 'Filter',
    scopes: [{ id: 'module', objective: 'Filter', targets: ['/plan.md', '/api.json'] }],
    items: [
      {
        path: '/plan.md',
        status: 'completed',
        checks: [{ pointer: '', contains: 'T01' }],
        verification: {
          saved: true,
          valid: true,
          checksPassed: true,
          readback: 'matched',
          fingerprint: 'plan-v1',
          checkedAt: 1,
          details: [],
        },
      },
      { path: '/api.json', status: 'pending', checks: [] },
    ],
    requirements: {
      source: '/plan.md',
      knownIds: [],
      rows: [],
      selectedIds: ['T01-A01'],
      allocations: [
        { id: 'T01-A01', checks: [{ target: '/api.json', pointer: '/role', equals: 'approver' }] },
      ],
    },
  };
}

describe('ordinary Markdown plan requirements', () => {
  it('accepts readable template bullets and ignores generated status records', () => {
    const source =
      '# Plan\n### T01 Rule\n- 完成条件：Expected\n- 核对：T01-A01 First；T01-A02 Second\n<!-- locode-plan-progress -->\n### T99 Not a requirement\n<!-- /locode-plan-progress -->';
    expect(markdownRequirementInventory(source)).toEqual([
      { id: 'T01-A01', criterion: 'First' },
      { id: 'T01-A02', criterion: 'Second' },
    ]);
  });
  it('extracts stable criteria without requiring machine JSON or interpreting work ticks as proof', () => {
    expect(markdownRequirementInventory(markdown)).toEqual([
      { id: 'T01-A01', criterion: 'Preserve access restrictions' },
      { id: 'T02', criterion: 'Define the empty-batch rule' },
    ]);
    expect(markdownRequirementInventory(markdown.replace('进行中', '全部已验收通过'))).toEqual(
      markdownRequirementInventory(markdown),
    );
  });
  it('does not read task headings from code examples and rejects duplicate criterion IDs', () => {
    expect(markdownRequirementInventory('```md\n### X Fake\n```\n' + markdown)).toEqual(
      markdownRequirementInventory(markdown),
    );
    expect(() =>
      markdownRequirementInventory(markdown + '\n### T03 Other\n核对：T01-A01 Duplicate\n'),
    ).toThrow('Duplicate');
    expect(() =>
      markdownRequirementInventory(markdown + '\n### T01 Duplicate task\n核对：T01-A99 Another\n'),
    ).toThrow('Duplicate Markdown task');
    expect(
      markdownRequirementInventory('````md\n```\n### X Fake\n核对：X-A01 Fake\n````\n' + markdown),
    ).toEqual(markdownRequirementInventory(markdown));
    expect(() =>
      markdownRequirementInventory(markdown + '\n<!-- locode-plan-progress -->'),
    ).toThrow('Incomplete');
  });
  it('uses separately allocated local checks, preserving selected scope and unverified target', async () => {
    const state = batch();
    await captureRequirements(state, state.items[0]!, markdown);
    expect(state.requirements!.error).toBeUndefined();
    expect(state.requirements!.knownIds).toEqual(['T01-A01']);
    expect(state.requirements!.rows[0]!.checks).toEqual(
      state.requirements!.allocations![0]!.checks,
    );
    expect(requirementCoverage(state)).toMatchObject({ total: 1, covered: 0, unresolved: 1 });
    expect(requirementBindings(state, '/api.json')).toHaveProperty('T01-A01');
  });
  it('cannot silently lose a selected criterion or allocate outside the source', async () => {
    const state = batch();
    await captureRequirements(state, state.items[0]!, markdown);
    await captureRequirements(
      state,
      state.items[0]!,
      markdown.replace('核对：T01-A01 Preserve access restrictions', '核对：T01-A02 Changed rule'),
    );
    expect(state.requirements!.error).toMatch(/missing/);
    expect(state.requirements!.knownIds).toEqual(['T01-A01']);
    state.requirements!.selectedIds = undefined;
    state.requirements!.allocations![0]!.id = 'INVENTED';
    await captureRequirements(state, state.items[0]!, markdown);
    expect(state.requirements!.error).toMatch(/outside/);
  });
  it('invalidates criterion revisions while retaining human status-only edits', async () => {
    const state = batch();
    await captureRequirements(state, state.items[0]!, markdown);
    const first = state.requirements!.rows[0]!.revision;
    await captureRequirements(state, state.items[0]!, markdown.replace('进行中', '工作完成'));
    expect(state.requirements!.rows[0]!.revision).toBe(first);
    await captureRequirements(
      state,
      state.items[0]!,
      markdown.replace('Preserve access restrictions', 'Verify tenant isolation'),
    );
    expect(state.requirements!.rows[0]!.revision).not.toBe(first);
  });
});
