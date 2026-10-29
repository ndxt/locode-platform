import type { DocumentSessionManager, DocType, TabState } from '@shenbi/editor-core';

type FileTab =
  | {
      fileId: string;
      docType: DocType;
      fileName?: string | undefined;
      filePath?: string | undefined;
    }
  | undefined;

function getBaseName(value?: string): string | undefined {
  return (
    value
      ?.trim()
      .split(/[\\/]+/)
      .pop() || undefined
  );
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

export function resolvePreviewFileToolbarVisibility(args: {
  appMode: string;
  activeTab?: TabState | undefined;
}): {
  save: boolean;
  importFigma: boolean;
  downloadMarkdown: boolean;
  history: boolean;
} {
  const isFile = args.appMode === 'shell' && (!args.activeTab || args.activeTab.kind === 'file');
  const isMarkdown =
    isFile &&
    args.activeTab?.kind === 'file' &&
    (args.activeTab.docType === 'requirement' || args.activeTab.docType === 'plan');
  return {
    save: isFile,
    importFigma: isFile && !isMarkdown,
    downloadMarkdown: isMarkdown,
    history: isFile,
  };
}

export function resolvePreviewMarkdownDownloadPayload(args: {
  activeFileTab?: FileTab;
  sessions?: Pick<DocumentSessionManager, 'getSession'> | undefined;
}): { content: string; fileName: string } | undefined {
  const { activeFileTab, sessions } = args;
  if (
    !activeFileTab ||
    (activeFileTab.docType !== 'requirement' && activeFileTab.docType !== 'plan')
  )
    return undefined;
  const workingContent = sessions?.getSession(activeFileTab.fileId)?.workingContent;
  if (typeof workingContent !== 'string') return undefined;
  return {
    content: workingContent,
    fileName: sanitizeMarkdownFileName(
      getBaseName(activeFileTab.fileName) ?? getBaseName(activeFileTab.filePath),
    ),
  };
}
