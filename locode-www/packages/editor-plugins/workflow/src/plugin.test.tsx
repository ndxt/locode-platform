import { describe, expect, it } from 'vitest';
import { createFlowManagementPlugin } from './plugin';

describe('createFlowManagementPlugin', () => {
  it('provides flow editing and instance views while file management remains in Files', () => {
    const plugin = createFlowManagementPlugin();

    expect(plugin.contributes?.activityBarItems).toBeUndefined();
    expect(plugin.contributes?.primaryPanels).toBeUndefined();
    expect(plugin.contributes?.canvasRenderers?.map((renderer) => renderer.fileTypes)).toEqual([
      ['flow'],
    ]);
    expect(plugin.contributes?.workbenchViews?.map((view) => view.id)).toEqual([
      'workflow.instances',
      'workflow.instance',
    ]);
    expect(plugin.contributes?.fileContextPanels?.map((panel) => panel.id)).toEqual([
      'flow.components',
      'flow.outline',
      'flow.context',
    ]);
    expect(plugin.contributes?.inspectorTabs?.map((tab) => tab.id)).toEqual([
      'flow.props',
      'instance.progress',
      'flow.logs',
      'flow.logic',
    ]);
  });
});
