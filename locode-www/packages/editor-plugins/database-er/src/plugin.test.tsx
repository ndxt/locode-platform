import { describe, expect, it } from 'vitest';
import { databaseErPlugin } from './plugin';

describe('databaseErPlugin', () => {
  it('contributes the database primary panel, db file-context panel, and db canvas renderer', () => {
    expect(databaseErPlugin.contributes?.activityBarItems?.map((item) => item.id)).toEqual(['data']);
    expect(databaseErPlugin.contributes?.primaryPanels?.map((panel) => panel.id)).toEqual(['data']);
    expect(databaseErPlugin.contributes?.fileContextPanels?.map((panel) => panel.id)).toEqual(['database.groups']);
    expect(databaseErPlugin.contributes?.canvasRenderers?.map((renderer) => renderer.fileTypes)).toEqual([['db']]);
  });
});
