import type { LocodeVditorUploadOptions, VditorUploadFile, VditorUploadResult } from './types';

const DEFAULT_UPLOAD_ACTION = '/apis/locode/file/upload/whole';
const DEFAULT_FIELD_NAME = 'file';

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

function collectUploadFiles(value: unknown): VditorUploadFile[] {
  if (Array.isArray(value)) {
    return value.filter(isPlainRecord) as VditorUploadFile[];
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

export function getVditorPreviewUrl(file: VditorUploadFile): string {
  const explicitUrl = pickString(file, ['previewUrl', 'fileUrl', 'url']);
  if (explicitUrl) {
    return explicitUrl;
  }

  const fileId = pickString(file, ['fileId', 'id']);
  return fileId ? `/apis/locode/file/download/preview/${encodeURIComponent(fileId)}` : '';
}

export function normalizeVditorUploadResponse(
  fileNames: string[],
  raw: VditorUploadResult,
  resolveUrl?: LocodeVditorUploadOptions['resolveUrl'],
): string {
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

  return JSON.stringify({
    msg: Object.keys(succMap).length > 0 ? '' : '上传失败，后台未返回文件地址。',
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
  const data = {
    ...options.extraData,
    topUnit: options.topUnit,
    applicationId: options.applicationId,
    libraryId: options.libraryId ?? options.applicationId,
    folderPath: options.folderPath,
    fileName: file.name,
  };

  Object.entries(data).forEach(([key, value]) => {
    if (value !== undefined && value !== '') {
      params.append(key, String(value));
    }
  });

  const requestInit: RequestInit = {
    method: 'POST',
    body: formData,
    credentials: options.withCredentials === false ? 'same-origin' : 'include',
    ...(options.headers ? { headers: options.headers } : {}),
  };

  const response = await fetch(
    `${options.action ?? DEFAULT_UPLOAD_ACTION}?${params.toString()}`,
    requestInit,
  );

  if (!response.ok) {
    throw new Error(`上传失败：${response.status}`);
  }

  return (await response.json()) as VditorUploadResult;
}

export function createLocodeVditorUpload(options: LocodeVditorUploadOptions = {}) {
  return {
    accept: 'image/*,.md,.markdown,.txt,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar',
    multiple: true,
    handler: async (files: File[]) => {
      const raw = options.uploadHandler
        ? await options.uploadHandler(files)
        : {
            files: await Promise.all(files.map((file) => uploadOneFile(file, options))),
          };

      return normalizeVditorUploadResponse(
        files.map((file) => file.name),
        raw,
        options.resolveUrl,
      );
    },
  };
}
