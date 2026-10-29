import { isMarkdownDocType } from '@shenbi/editor-core';
import { createDisplayError } from '@shenbi/i18n/core';
import { i18n } from './i18n';
export const FILE_VERSION_COMMANDS = {
  commit: 'locode.fileVersion.commit',
  dismissCommit: 'locode.fileVersion.dismissCommit',
  history: 'locode.fileVersion.history',
  current: 'locode.fileVersion.current',
  preview: 'locode.fileVersion.preview',
  replace: 'locode.fileVersion.replace',
} as const;
export const FILE_VERSION_PANEL_ID = 'file-version';
export interface FileVersionDocument {
  fileId: string;
  docType: string;
  fileName: string;
  kind: string;
  sourceId: string;
  /** Latest Markdown text or native JSON including unsaved changes; flows are definitions only. */
  content: string;
  document: unknown;
}
export function fileVersionJson(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw createDisplayError(() =>
      i18n.t('fileVersion.chooseObjectJson', { ns: 'pluginAppSettings' }),
    );
  }
  return parsed as Record<string, unknown>;
}
/** Download prepared text without rewriting scripts, JSON strings or Markdown. */
export function downloadFileVersion(content: string, fileName: string, docType: string) {
  const markdown = isMarkdownDocType(docType);
  if (!markdown) fileVersionJson(content);
  const extension = markdown ? '.md' : '.json';
  const type = markdown ? 'text/markdown;charset=utf-8' : 'application/json;charset=utf-8';
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.endsWith(extension) ? fileName : `${fileName}${extension}`;
  window.document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
