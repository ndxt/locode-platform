import { describe, expect, it } from 'vitest';
import { DocumentSessionManager } from './document-session';

function ensureDemoSession(manager: DocumentSessionManager) {
  return manager.ensureSession({
    fileId: 'demo',
    fileType: 'api',
    content: { name: 'base' },
  });
}

describe('DocumentSessionManager.acknowledgeSavedContent', () => {
  it('stays clean when the revision moved on an identical body', () => {
    const manager = new DocumentSessionManager();
    const session = ensureDemoSession(manager);
    const saved = { name: 'edited' };
    manager.updateWorkingContent('demo', saved, true);
    const revisionAtSave = manager.getSession('demo')!.revision;
    // A schema echo re-reports the same body, advancing the revision again.
    manager.updateWorkingContent('demo', { ...saved }, undefined);
    expect(manager.getSession('demo')!.revision).toBe(revisionAtSave + 1);
    const acknowledged = manager.acknowledgeSavedContent('demo', saved, revisionAtSave);
    expect(acknowledged?.dirty).toBe(false);
    expect(manager.getSession('demo')?.persistedContent).toEqual(saved);
  });
  it('keeps dirty when the working copy diverged while persisting', () => {
    const manager = new DocumentSessionManager();
    const session = ensureDemoSession(manager);
    const saved = { name: 'edited' };
    manager.updateWorkingContent('demo', saved, true);
    const revisionAtSave = manager.getSession('demo')!.revision;
    manager.updateWorkingContent('demo', { name: 'newer-edit' }, true);
    const acknowledged = manager.acknowledgeSavedContent('demo', saved, revisionAtSave);
    expect(acknowledged?.dirty).toBe(true);
    expect(manager.getSession('demo')?.persistedContent).toEqual(saved);
    expect(manager.getSession('demo')?.workingContent).toEqual({ name: 'newer-edit' });
    expect(session.dirty).toBe(true);
  });
});
