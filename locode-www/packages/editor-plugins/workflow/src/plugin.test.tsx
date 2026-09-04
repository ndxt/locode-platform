import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const currentDir = dirname(fileURLToPath(import.meta.url));

describe('createFlowManagementPlugin', () => {
  it('keeps the hidden workflow activity item detached from flow tabs and instance views', () => {
    const source = readFileSync(join(currentDir, 'plugin.tsx'), 'utf8');

    expect(source).toContain("target: { type: 'panel', panelId: 'workflow' }");
    expect(source).toContain('order: 40');
    expect(source).toContain('hidden: true');
    // 流程文件标签与流程实例列表/实例图激活时，活动栏应保持原位（如「文件」）
    // 或回落到「文件」，因此本隐藏活动项不得通过 relatedFileTypes/relatedViewIds
    // 被关联激活
    expect(source).not.toContain("relatedFileTypes: ['flow']");
    expect(source).not.toContain("relatedViewIds: ['workflow.instances'");
  });
});
