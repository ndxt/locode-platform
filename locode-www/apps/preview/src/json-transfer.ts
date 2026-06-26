import {
  isPageSchemaFileType,
  type DocumentSessionManager,
  type FileType,
  type TabState,
} from '@shenbi/editor-core';
import {
  WorkspaceHostImportValidationError,
  type WorkspaceHostJsonImportHandlers,
} from '@shenbi/editor-ui';
import { normalizeDatabaseDocument } from '@shenbi/editor-plugin-database-er';
import {
  buildFlowExportFileName,
  buildFlowJsonExportPayload,
  getFlowInspectorState,
  type FlowDocumentSchema,
} from '@shenbi/editor-plugin-workflow';
import type { PageSchema } from '@shenbi/schema';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function stripJsonExtension(fileName?: string): string | undefined {
  if (typeof fileName !== 'string') {
    return undefined;
  }
  const trimmed = fileName.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  return trimmed
    .replace(/\.(page|mobile|api|flow|db|dict|menu)\.json$/i, '')
    .replace(/\.json$/i, '');
}

function sanitizeFileNameBase(value?: string): string {
  return (
    (value ?? 'schema')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-') || 'schema'
  );
}

function resolveDocumentName(content: unknown, fallbackFileName?: string): string | undefined {
  if (isRecord(content) && typeof content.name === 'string' && content.name.trim().length > 0) {
    return content.name.trim();
  }
  return stripJsonExtension(fallbackFileName);
}

type PreviewTranslator = (key: string) => string;

type PreviewJsonTransferVisibility = {
  save: boolean;
  importJSON: boolean;
  exportJSON: boolean;
  downloadMarkdown: boolean;
  history: boolean;
};

type ExportFileTab =
  | {
      fileId: string;
      fileType: FileType;
      fileName?: string | undefined;
      filePath?: string | undefined;
    }
  | undefined;

type SessionReader = Pick<DocumentSessionManager, 'getSession'>;

function getBaseName(value?: string): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.split(/[\\/]+/).pop() || undefined;
}

function sanitizeMarkdownFileName(fileName?: string): string {
  const normalized =
    (fileName ?? 'markdown.md')
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .split('')
      .map((char) => (char.charCodeAt(0) < 32 ? '-' : char))
      .join('')
      .replace(/\s+/g, '-') || 'markdown.md';
  return /\.md$/i.test(normalized) ? normalized : `${normalized}.md`;
}

export function resolvePreviewJsonTransferVisibility(args: {
  appMode: string;
  activeTab?: TabState | undefined;
}): PreviewJsonTransferVisibility {
  const { appMode, activeTab } = args;
  if (appMode !== 'shell') {
    return {
      save: false,
      importJSON: false,
      exportJSON: false,
      downloadMarkdown: false,
      history: false,
    };
  }
  if (activeTab?.kind === 'file' && activeTab.fileType === 'md') {
    return {
      save: true,
      importJSON: false,
      exportJSON: false,
      downloadMarkdown: true,
      history: true,
    };
  }
  if (!activeTab || activeTab.kind === 'file') {
    return {
      save: true,
      importJSON: true,
      exportJSON: true,
      downloadMarkdown: false,
      history: true,
    };
  }
  if (activeTab.viewId === 'workflow.instance') {
    return {
      save: false,
      importJSON: false,
      exportJSON: true,
      downloadMarkdown: false,
      history: false,
    };
  }
  return {
    save: false,
    importJSON: false,
    exportJSON: false,
    downloadMarkdown: false,
    history: false,
  };
}

export function createPreviewJsonImportHandlers(
  previewT: PreviewTranslator,
): WorkspaceHostJsonImportHandlers {
  return {
    api: ({ parsedContent }) => {
      if (
        !isRecord(parsedContent) ||
        parsedContent.type !== 'api-gateway' ||
        !Array.isArray(parsedContent.nodes) ||
        !Array.isArray(parsedContent.edges)
      ) {
        throw new WorkspaceHostImportValidationError(previewT('import.invalidJSON'));
      }
      return parsedContent;
    },
    db: ({ parsedContent }) => {
      if (
        !isRecord(parsedContent) ||
        !Array.isArray(parsedContent.nodes) ||
        !Array.isArray(parsedContent.edges)
      ) {
        throw new WorkspaceHostImportValidationError(previewT('import.invalidDbDocument'));
      }
      return normalizeDatabaseDocument(parsedContent);
    },
  };
}

export function resolvePreviewJsonExportPayload(args: {
  activeFileTab?: ExportFileTab;
  activeSchema: PageSchema;
  shellSchemaName?: string | undefined;
  sessions?: SessionReader | undefined;
}): { content: PageSchema | Record<string, unknown>; fileNameBase: string } | undefined {
  const { activeFileTab, activeSchema, shellSchemaName, sessions } = args;

  if (!activeFileTab || isPageSchemaFileType(activeFileTab.fileType)) {
    const fileNameBase = sanitizeFileNameBase(
      resolveDocumentName(activeSchema, activeFileTab?.fileName) ??
        shellSchemaName ??
        activeSchema.name ??
        'schema',
    );
    return {
      content: activeSchema,
      fileNameBase,
    };
  }

  const workingContent = sessions?.getSession(activeFileTab.fileId)?.workingContent;
  if (!isRecord(workingContent)) {
    return undefined;
  }

  if (activeFileTab.fileType === 'flow') {
    const flowState = getFlowInspectorState();
    const flowDocument = isRecord(flowState.document) ? flowState.document : workingContent;
    return {
      content: buildFlowJsonExportPayload({
        kind: 'definition',
        document: flowDocument as unknown as FlowDocumentSchema,
        nodes: flowState.runtimeNodes ?? [],
        edges: flowState.runtimeEdges ?? [],
      }) as unknown as Record<string, unknown>,
      fileNameBase: buildFlowExportFileName({
        kind: 'definition',
        document: flowDocument as unknown as FlowDocumentSchema,
      }),
    };
  }

  return {
    content: workingContent,
    fileNameBase: sanitizeFileNameBase(
      resolveDocumentName(workingContent, activeFileTab.fileName) ?? 'schema',
    ),
  };
}

export function resolvePreviewMarkdownDownloadPayload(args: {
  activeFileTab?: ExportFileTab;
  sessions?: SessionReader | undefined;
}): { content: string; fileName: string } | undefined {
  const { activeFileTab, sessions } = args;
  if (!activeFileTab || activeFileTab.fileType !== 'md') {
    return undefined;
  }
  const workingContent = sessions?.getSession(activeFileTab.fileId)?.workingContent;
  if (typeof workingContent !== 'string') {
    return undefined;
  }
  const fileName = sanitizeMarkdownFileName(
    getBaseName(activeFileTab.fileName) ?? getBaseName(activeFileTab.filePath),
  );
  return {
    content: workingContent,
    fileName,
  };
}
