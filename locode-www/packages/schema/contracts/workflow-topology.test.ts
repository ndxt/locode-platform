import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { collectFlowTopologyIssues } from '../types/workflow-topology';

const cases = JSON.parse(
  readFileSync(new URL('../tests/fixtures/workflow-topology.json', import.meta.url), 'utf8'),
) as Array<{ name: string; document: unknown; codes: string[] }>;
describe('workflow topology', () => {
  it.each(cases)('$name', ({ document, codes }) => {
    const before = JSON.stringify(document);
    expect([...new Set(collectFlowTopologyIssues(document).map((issue) => issue.code))]).toEqual(
      codes,
    );
    expect(JSON.stringify(document)).toBe(before);
  });
});
