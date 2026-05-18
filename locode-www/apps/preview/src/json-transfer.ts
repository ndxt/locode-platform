import type { DocumentSessionManager, FileType } from '@shenbi/editor-core';
import {
  WorkspaceHostImportValidationError,
  type WorkspaceHostJsonImportHandlers,
} from '@shenbi/editor-ui';
import { normalizeDatabaseDocument } from '@shenbi/editor-plugin-database-er';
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
  return trimmed.replace(/\.(page|api|flow|db|dict|menu)\.json$/i, '').replace(/\.json$/i, '');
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

type PreviewTranslator = (...args: any[]) => string;

type ExportFileTab =
  | {
      fileId: string;
      fileType: FileType;
      fileName?: string | undefined;
    }
  | undefined;

type SessionReader = Pick<DocumentSessionManager, 'getSession'>;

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

  if (!activeFileTab || activeFileTab.fileType === 'page') {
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

  return {
    content: workingContent,
    fileNameBase: sanitizeFileNameBase(
      resolveDocumentName(workingContent, activeFileTab.fileName) ?? 'schema',
    ),
  };
}
