import { vditorText } from './i18n';
import { message } from 'antd';
import type { LocodeVditorUploadOptions, VditorUploadFile, VditorUploadResult } from './types';

const DEFAULT_FIELD_NAME = 'file';
const DEFAULT_LIBRARY_ID = 'locode';
const STATIC_FOLDER_PATH = 'static';
const LOCODE_PROJECT_FILE_COMMAND_IDS = {
  loadLibrary: 'locode.projectFiles.loadLibrary',
  upload: 'locode.projectFiles.upload',
} as const;
const IMAGE_FILE_EXTENSION_RE = /\.(?:apng|bmp|gif|ico|cur|jpe?g|jfif|pjp|pjpeg|png|svg|webp)$/i;

interface ParsedVditorUploadResponse {
  code?: number;
  msg?: string;
  data?: {
    errFiles?: string[];
    succMap?: Record<string, string>;
  };
}

type ImportMetaWithEnv = ImportMeta & {
  env?: {
    PROD?: boolean | undefined;
    VITE_LOCODE_API_PREFIX?: string | undefined;
  };
};

function resolveDefaultLocodeApiPrefix(): string {
  const env = (import.meta as ImportMetaWithEnv).env;
  const configuredPrefix = env?.VITE_LOCODE_API_PREFIX;
  if (configuredPrefix?.trim()) {
    return configuredPrefix.trim().replace(/\/$/, '');
  }
  return env?.PROD ? '/locode2/api' : '/apis/locode';
}

function resolveDefaultUploadAction(): string {
  return `${resolveDefaultLocodeApiPrefix()}/file/upload/whole`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
  }
  return '';
}

function pickOptionString(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return '';
}

function resolveUploadContext(options: LocodeVditorUploadOptions, library?: unknown) {
  const libraryRecord = isPlainRecord(library) ? library : {};
  const applicationId =
    pickOptionString(options.applicationId) ||
    pickOptionString(options.libraryId) ||
    pickString(libraryRecord, ['applicationId', 'libraryId']) ||
    pickOptionString(options.backend?.applicationId) ||
    DEFAULT_LIBRARY_ID;
  const libraryId =
    pickOptionString(options.libraryId) ||
    pickString(libraryRecord, ['libraryId', 'applicationId']) ||
    applicationId;
  const topUnit = pickOptionString(options.topUnit) || pickOptionString(options.backend?.topUnit);

  return {
    applicationId,
    libraryId,
    topUnit,
  };
}

function resolveFolderPath(options: LocodeVditorUploadOptions): string {
  return pickOptionString(options.folderPath) || STATIC_FOLDER_PATH;
}

function validateUploadFiles(files: File[], options: LocodeVditorUploadOptions): void {
  const allowedMimeTypes = options.allowedMimeTypes?.filter(Boolean) ?? [];
  for (const file of files) {
    if (options.maxFileSize && file.size > options.maxFileSize) {
      throw new Error(
        vditorText('upload.tooLarge', {
          name: file.name,
          size: Math.ceil(options.maxFileSize / 1024 / 1024),
        }),
      );
    }
    if (allowedMimeTypes.length > 0 && !allowedMimeTypes.includes(file.type)) {
      throw new Error(vditorText('upload.unsupportedType', { name: file.name }));
    }
  }
}

function collectUploadFiles(value: unknown): VditorUploadFile[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectUploadFiles(item));
  }
  if (!isPlainRecord(value)) {
    return [];
  }

  const directFileId = pickString(value, ['fileId', 'id']);
  const nested = [
    ...collectUploadFiles(value.files),
    ...collectUploadFiles(value.file),
    ...collectUploadFiles(value.rows),
    ...collectUploadFiles(value.data),
    ...collectUploadFiles(value.result),
  ];

  return directFileId || pickString(value, ['url', 'fileUrl', 'previewUrl'])
    ? [value as VditorUploadFile, ...nested]
    : nested;
}

function getUploadErrorMessage(raw: unknown): string {
  if (!isPlainRecord(raw)) {
    return '';
  }

  const messageText = pickString(raw, ['message', 'originMessage', 'reason', 'msg', 'error']);
  if (messageText) {
    return messageText;
  }

  return (
    getUploadErrorMessage(raw.data) ||
    getUploadErrorMessage(raw.result) ||
    getUploadErrorMessage(raw.file)
  );
}

function isErrorUploadResult(raw: VditorUploadResult): boolean {
  if (!isPlainRecord(raw)) {
    return false;
  }

  const code = raw.code;
  if (typeof code === 'number') {
    return code !== 0;
  }
  if (typeof code === 'string' && code.trim()) {
    return code.trim() !== '0';
  }

  return Boolean(getUploadErrorMessage(raw));
}

function notifyUploadError(
  errorMessage: string,
  options: LocodeVditorUploadOptions,
  raw?: VditorUploadResult,
): void {
  if (!errorMessage) {
    return;
  }

  options.onError?.(errorMessage, raw);
  void message.error(errorMessage);
}

function buildVditorUploadError(fileNames: string[], errorMessage: string): string {
  return JSON.stringify({
    msg: errorMessage,
    code: 1,
    data: {
      errFiles: fileNames,
      succMap: {},
    },
  });
}

function escapeMarkdownLabel(value: string): string {
  return value.replace(/([\\[\]])/g, '\\$1');
}

function buildUploadedMarkdown(response: ParsedVditorUploadResponse): string {
  const entries = Object.entries(response.data?.succMap ?? {});
  if (entries.length === 0) {
    return '';
  }

  return `${entries
    .map(([fileName, url]) => {
      const label = escapeMarkdownLabel(fileName);
      return IMAGE_FILE_EXTENSION_RE.test(fileName) ? `![${label}](${url})` : `[${label}](${url})`;
    })
    .join('\n')}\n`;
}

export function getVditorPreviewUrl(file: VditorUploadFile): string {
  const explicitUrl = pickString(file, ['previewUrl', 'fileUrl', 'url']);
  if (explicitUrl) {
    return explicitUrl;
  }

  const fileId = pickString(file, ['fileId', 'id']);
  return fileId
    ? `${resolveDefaultLocodeApiPrefix()}/file/download/preview/${encodeURIComponent(fileId)}`
    : '';
}

export function normalizeVditorUploadResponse(
  fileNames: string[],
  raw: VditorUploadResult,
  resolveUrl?: LocodeVditorUploadOptions['resolveUrl'],
): string {
  const rawErrorMessage = getUploadErrorMessage(raw);
  if (rawErrorMessage && isErrorUploadResult(raw)) {
    return buildVditorUploadError(fileNames, rawErrorMessage);
  }

  const uploadedFiles = collectUploadFiles(raw);
  const succMap = fileNames.reduce<Record<string, string>>((map, fileName, index) => {
    const uploadedFile = uploadedFiles[index] ?? uploadedFiles[0];
    const url = uploadedFile
      ? (resolveUrl?.(uploadedFile, raw) ?? getVditorPreviewUrl(uploadedFile))
      : '';

    if (url) {
      map[fileName] = url;
    }

    return map;
  }, {});

  const errorMessage = rawErrorMessage || vditorText('upload.missingUrl');

  return JSON.stringify({
    msg: Object.keys(succMap).length > 0 ? '' : errorMessage,
    code: Object.keys(succMap).length > 0 ? 0 : 1,
    data: {
      errFiles: Object.keys(succMap).length === fileNames.length ? [] : fileNames,
      succMap,
    },
  });
}

async function uploadOneFile(
  file: File,
  options: LocodeVditorUploadOptions,
): Promise<VditorUploadResult> {
  const formData = new FormData();
  formData.append(options.fieldName ?? DEFAULT_FIELD_NAME, file);

  const params = new URLSearchParams();
  const uploadContext = resolveUploadContext(options);
  const data = {
    ...options.extraData,
    ...uploadContext,
    folderPath: resolveFolderPath(options),
    fileName: file.name,
  };

  Object.entries(data).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      params.append(key, String(value));
    }
  });

  const headers = new Headers({ Accept: 'application/json', ...options.headers });
  const requestInit: RequestInit = {
    method: 'POST',
    body: formData,
    credentials: options.withCredentials === false ? 'same-origin' : 'include',
    headers,
  };
  const queryString = params.toString();

  const response = await fetch(
    `${options.action ?? resolveDefaultUploadAction()}${queryString ? `?${queryString}` : ''}`,
    requestInit,
  );

  const raw = (await response.json()) as VditorUploadResult;

  if (!response.ok) {
    const errorMessage =
      getUploadErrorMessage(raw) || vditorText('upload.failedStatus', { status: response.status });
    throw new Error(errorMessage);
  }

  return raw;
}

async function uploadWithProjectFileCommand(
  files: File[],
  options: LocodeVditorUploadOptions,
): Promise<VditorUploadResult | undefined> {
  const commandExecutor = options.commandExecutor;
  if (!commandExecutor) {
    return undefined;
  }

  const library = await commandExecutor(LOCODE_PROJECT_FILE_COMMAND_IDS.loadLibrary);
  const uploadContext = resolveUploadContext(options, library);

  const uploadedFiles = await Promise.all(
    files.map((file) =>
      commandExecutor(LOCODE_PROJECT_FILE_COMMAND_IDS.upload, {
        file,
        fileName: file.name,
        folderPath: resolveFolderPath(options),
        applicationId: uploadContext.applicationId,
        libraryId: uploadContext.libraryId,
        ...(uploadContext.topUnit ? { topUnit: uploadContext.topUnit } : {}),
      }),
    ),
  );

  return {
    files: uploadedFiles.filter(isPlainRecord),
  };
}

export function createLocodeVditorUpload(
  options: LocodeVditorUploadOptions = {},
  insertUploadedContent?: (markdown: string) => void,
) {
  return {
    accept:
      options.accept ??
      'image/*,.md,.markdown,.txt,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar',
    multiple: true,
    handler: async (files: File[]) => {
      const fileNames = files.map((file) => file.name);

      try {
        validateUploadFiles(files, options);
        const raw = options.uploadHandler
          ? await options.uploadHandler(files)
          : ((await uploadWithProjectFileCommand(files, options)) ?? {
              files: await Promise.all(files.map((file) => uploadOneFile(file, options))),
            });
        const uploadResponse = normalizeVditorUploadResponse(fileNames, raw, options.resolveUrl);
        const parsedResponse = JSON.parse(uploadResponse) as ParsedVditorUploadResponse;

        if (parsedResponse.code !== 0 && parsedResponse.msg) {
          notifyUploadError(parsedResponse.msg, options, raw);
          return null;
        }

        const markdown = buildUploadedMarkdown(parsedResponse);
        if (!markdown) {
          const errorMessage = vditorText('upload.missingUrl');
          notifyUploadError(errorMessage, options, raw);
          return null;
        }

        insertUploadedContent?.(markdown);
        return null;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : vditorText('upload.failed');
        notifyUploadError(errorMessage, options);
        return null;
      }
    },
  };
}
