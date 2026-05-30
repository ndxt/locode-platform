import { describe, expect, it } from 'vitest';
import type { TabState } from '@shenbi/editor-core';
import type { WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { canUseDesignerPanels, getTabWorkbenchModeId } from './workbench-mode';

const adminViews: WorkbenchViewContribution[] = [
  {
    id: 'admin.system.unit',
    label: '机构维护',
    modeId: 'admin',
    render: () => null,
  },
];

describe('workbench-mode', () => {
  it('resolves file tabs as IDE mode', () => {
    const tab: TabState = {
      kind: 'file',
      fileId: 'page-1',
      filePath: '/page-1.json',
      fileType: 'page',
      fileName: 'Page 1',
      isDirty: false,
    };

    expect(getTabWorkbenchModeId(tab, adminViews)).toBe('ide');
  });

  it('resolves admin workbench tabs from contributed view mode', () => {
    const tab: TabState = {
      kind: 'workbench',
      fileId: 'workbench:admin.system.unit',
      viewId: 'admin.system.unit',
      fileName: '机构维护',
      isDirty: false,
    };

    expect(getTabWorkbenchModeId(tab, adminViews)).toBe('admin');
  });

  it('only allows designer panels in IDE mode', () => {
    expect(canUseDesignerPanels('ide')).toBe(true);
    expect(canUseDesignerPanels('admin')).toBe(false);
  });
});
