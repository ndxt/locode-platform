import { describe, expect, it } from 'vitest';
import type { DocumentSession, DocType } from '@shenbi/editor-core';
import {
  resolvePreviewMarkdownDownloadPayload,
  resolvePreviewFileToolbarVisibility,
} from './file-toolbar';

function createDocumentSession(
  docType: DocType,
  workingContent: DocumentSession['workingContent'],
): Readonly<DocumentSession> {
  return {
    fileId: `${docType}-1`,
    docType,
    owner: docType === 'page' ? 'page-editor' : 'renderer',
    persistedContent: workingContent,
    workingContent,
    dirty: false,
    revision: 0,
    savedRevision: 0,
  };
}

describe('file-toolbar', () => {
  it('keeps Figma import independent of single-file JSON transfer', () => {
    expect(resolvePreviewFileToolbarVisibility({ appMode: 'shell' })).toEqual({
      save: true,
      importFigma: true,
      downloadMarkdown: false,
      history: true,
    });
  });

  it('keeps runtime workbench actions in their owning view', () => {
    expect(
      resolvePreviewFileToolbarVisibility({
        appMode: 'shell',
        activeTab: {
          kind: 'workbench',
          fileId: 'instance',
          fileName: 'Instance',
          viewId: 'workflow.instance',
          isDirty: false,
        },
      }),
    ).toEqual({ save: false, importFigma: false, downloadMarkdown: false, history: false });
  });

  it('keeps save and history visible for markdown tabs without JSON transfer actions', () => {
    expect(
      resolvePreviewFileToolbarVisibility({
        appMode: 'shell',
        activeTab: {
          kind: 'file',
          fileId: 'readme',
          fileName: 'README.md',
          filePath: '/workspace/README.md',
          docType: 'requirement',
          isDirty: false,
        },
      }),
    ).toEqual({
      save: true,
      importFigma: false,
      downloadMarkdown: true,
      history: true,
    });
  });

  it('resolves markdown downloads from current working source content', () => {
    expect(
      resolvePreviewMarkdownDownloadPayload({
        activeFileTab: {
          fileId: 'readme',
          docType: 'requirement',
          fileName: 'PLAN',
        },
        sessions: {
          getSession: () => createDocumentSession('requirement', '# Updated\n\nDraft content'),
        },
      }),
    ).toEqual({
      content: '# Updated\n\nDraft content',
      fileName: 'PLAN.md',
    });
  });

  it('keeps markdown download file names with an existing md extension', () => {
    expect(
      resolvePreviewMarkdownDownloadPayload({
        activeFileTab: {
          fileId: 'readme',
          docType: 'requirement',
          filePath: '/workspace/docs/README.md',
        },
        sessions: {
          getSession: () => createDocumentSession('requirement', '# README'),
        },
      }),
    ).toEqual({
      content: '# README',
      fileName: 'README.md',
    });
  });
});
