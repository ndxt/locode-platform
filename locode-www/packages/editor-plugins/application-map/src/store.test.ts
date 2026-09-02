import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyApplicationMapGraph } from '@shenbi/application-map';
import {
  clearApplicationMapEditorSnapshot,
  setApplicationMapEditorSnapshot,
  subscribeApplicationMapEditor,
  subscribeApplicationMapEditorAvailability,
  type ApplicationMapEditorController,
  type ApplicationMapEditorSnapshot,
} from './store';

const controller = {} as ApplicationMapEditorController;

function createSnapshot(
  patch: Partial<ApplicationMapEditorSnapshot> = {},
): ApplicationMapEditorSnapshot {
  return {
    applicationId: 'app-1',
    graph: createEmptyApplicationMapGraph('app-1'),
    loading: false,
    scanning: false,
    saving: false,
    dirty: false,
    conflict: false,
    remoteUpdateAvailable: false,
    canUndo: false,
    canRedo: false,
    statusText: '已保存 · r1',
    controller,
    ...patch,
  };
}

afterEach(() => clearApplicationMapEditorSnapshot());

describe('application map editor store subscriptions', () => {
  it('notifies AppShell availability subscribers only when the controller mounts or unmounts', () => {
    const snapshotListener = vi.fn();
    const availabilityListener = vi.fn();
    const unsubscribeSnapshot = subscribeApplicationMapEditor(snapshotListener);
    const unsubscribeAvailability = subscribeApplicationMapEditorAvailability(availabilityListener);

    setApplicationMapEditorSnapshot(createSnapshot());
    setApplicationMapEditorSnapshot(createSnapshot({ dirty: true }));
    setApplicationMapEditorSnapshot(createSnapshot({ selectedNodeId: 'page-1' }));

    expect(snapshotListener).toHaveBeenCalledTimes(3);
    expect(availabilityListener).toHaveBeenCalledTimes(1);

    clearApplicationMapEditorSnapshot('app-1');
    expect(snapshotListener).toHaveBeenCalledTimes(4);
    expect(availabilityListener).toHaveBeenCalledTimes(2);

    unsubscribeSnapshot();
    unsubscribeAvailability();
  });
});
