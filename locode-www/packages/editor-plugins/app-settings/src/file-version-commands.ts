export const FILE_VERSION_COMMANDS = {
  history: 'locode.fileVersion.history',
  current: 'locode.fileVersion.current',
  preview: 'locode.fileVersion.preview',
  replace: 'locode.fileVersion.replace',
} as const;

export const FILE_VERSION_PANEL_ID = 'file-version';

export interface FileVersionDocument {
  fileId: string;
  fileType: string;
  fileName: string;
  kind: string;
  sourceId: string;
  /** Native PrettyFormat JSON including unsaved changes; flows contain definitions only. */
  content: string;
  document: unknown;
}

export function fileVersionJson(value: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(value);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('请选择包含单个对象的 JSON 文件');
  }
  return parsed as Record<string, unknown>;
}

/** Download the host's prepared JSON text without serializing it again. */
export function downloadFileVersionJson(content: string, fileName: string) {
  fileVersionJson(content);
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json;charset=utf-8' }));
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
  window.document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
