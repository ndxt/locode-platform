import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const currentDir = dirname(fileURLToPath(import.meta.url));

describe('createFlowManagementPlugin', () => {
  it('declares workflow activity linkage to workflow workbench views', () => {
    const source = readFileSync(join(currentDir, 'plugin.tsx'), 'utf8');

    expect(source).toContain("target: { type: 'panel', panelId: 'workflow' }");
    expect(source).toContain('order: 40');
    expect(source).toContain('hidden: true');
    expect(source).toContain("relatedFileTypes: ['flow']");
    expect(source).toContain("relatedViewIds: ['workflow.instances', 'workflow.instance']");
  });
});
