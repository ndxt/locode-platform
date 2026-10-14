import { applicationsText } from '../i18n';
import {
  getAccessToken,
  resolveLocodeApiPrefix,
  setAccessToken,
} from '../../../locode-shell/src/locode/client';

export type FileUploadMode = 'whole' | 'resumable';

export interface LocodeFileInfo {
  fileId?: string | undefined;
  fileName?: string | undefined;
  name?: string | undefined;
  fileMd5?: string | undefined;
  fileSize?: number | string | undefined;
  size?: number | string | undefined;
  fileType?: string | undefined;
  [key: string]: unknown;
}

export interface FileUploadRuntimeOptions {
  apiPrefix?: string | undefined;
  fetcher?: typeof fetch | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  libraryId?: string | undefined;
  folderPath?: string | undefined;
  uploadMode?: FileUploadMode | undefined;
  chunkSize?: number | undefined;
  onProgress?: ((event: { percent: number }) => void) | undefined;
}

export interface FileUploadMeta {
  fileName: string;
  name: string;
  fileSize: number;
  size: number;
  folderPath: string;
  libraryId?: string | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  fileCatalog?: string | undefined;
  fileMd5?: string | undefined;
}

export interface FileUploadDependencies {
  computeFileMd5?: ((file: File, chunkSize?: number) => Promise<string>) | undefined;
}

export interface LocodeFileContent {
  blob: Blob;
  fileName?: string | undefined;
}

const DEFAULT_FOLDER_PATH = 'static';
const DEFAULT_CHUNK_SIZE = 10 * 1024 * 1024;
const RUNTIME_FILE_CATALOG = 'C';

function normalizeApiPrefix(apiPrefix?: string): string {
  return (apiPrefix ?? resolveLocodeApiPrefix()).replace(/\/+$/, '');
}

function resolveFileApiPath(path: string, apiPrefix?: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${normalizeApiPrefix(apiPrefix)}${normalizedPath}`;
}

function appendQuery(path: string, query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    params.set(key, String(value));
  }
  const queryString = params.toString();
  if (!queryString) {
    return path;
  }
  return `${path}${path.includes('?') ? '&' : '?'}${queryString}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractErrorMessage(payload: unknown): string {
  if (!isRecord(payload)) {
    return applicationsText('theFileAPIRequestFailed');
  }
  if (typeof payload.message === 'string' && payload.message.trim()) {
    return payload.message.trim();
  }
  const data = isRecord(payload.data) ? payload.data : undefined;
  if (typeof data?.originMessage === 'string' && data.originMessage.trim()) {
    return data.originMessage.trim();
  }
  return applicationsText('theFileAPIRequestFailed');
}

function normalizeResponseCode(code: unknown): number | undefined {
  if (typeof code === 'number' && Number.isFinite(code)) {
    return code;
  }
  if (typeof code === 'string' && code.trim()) {
    const parsed = Number(code);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function createFileApiError(
  message: string,
  payload: unknown,
  status?: number,
): Error & { status?: number; code?: unknown; payload: unknown } {
  const error = new Error(message) as Error & {
    status?: number;
    code?: unknown;
    payload: unknown;
  };
  if (status !== undefined) error.status = status;
  error.code = isRecord(payload) ? payload.code : undefined;
  error.payload = payload;
  return error;
}

function unwrapResponse<T>(payload: unknown): T {
  if (isRecord(payload) && Object.prototype.hasOwnProperty.call(payload, 'code')) {
    const code = normalizeResponseCode(payload.code);
    if (code !== 0) {
      throw createFileApiError(extractErrorMessage(payload), payload, code);
    }
    return payload.data as T;
  }
  return payload as T;
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const nextToken = response.headers.get('x-auth-token');
  if (nextToken) {
    setAccessToken(nextToken);
  }

  const text = await response.text();
  let payload: unknown = undefined;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }
  if (!response.ok) {
    throw createFileApiError(
      isRecord(payload)
        ? extractErrorMessage(payload)
        : applicationsText('requestFailedStatus', { value0: response.status }),
      payload,
      response.status,
    );
  }
  return unwrapResponse<T>(payload);
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  options: Pick<FileUploadRuntimeOptions, 'apiPrefix' | 'fetcher'> = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const token = getAccessToken();
  if (token) {
    headers.set('x-auth-token', token);
  }

  const response = await (options.fetcher ?? fetch)(resolveFileApiPath(path, options.apiPrefix), {
    credentials: 'include',
    ...init,
    headers,
  });
  return readJsonResponse<T>(response);
}

async function computeMd5WithSpark(file: File, chunkSize = DEFAULT_CHUNK_SIZE): Promise<string> {
  const module = await import('spark-md5');
  const SparkMD5 = module.default ?? module;
  const spark = new SparkMD5.ArrayBuffer();
  for (let start = 0; start < file.size; start += chunkSize) {
    const end = Math.min(start + chunkSize, file.size);
    spark.append(await file.slice(start, end).arrayBuffer());
  }
  return spark.end();
}

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function normalizeUploadedFile(payload: unknown, fallback: FileUploadMeta): LocodeFileInfo {
  const record = isRecord(payload) ? payload : {};
  const fileId = typeof record.fileId === 'string' && record.fileId ? record.fileId : undefined;
  if (!fileId) {
    throw new Error(applicationsText('theUploadAPIDidNotReturnFileId'));
  }
  return {
    ...record,
    fileId,
    fileName:
      typeof record.fileName === 'string' && record.fileName ? record.fileName : fallback.fileName,
    fileSize: toNumber(record.fileSize) ?? fallback.fileSize,
  };
}

export function buildFilePreviewUrl(fileId: string, apiPrefix?: string): string {
  if (!fileId) {
    return '';
  }
  return resolveFileApiPath(`/file/download/preview/${encodeURIComponent(fileId)}`, apiPrefix);
}

export function buildFileDownloadUrl(fileId: string, apiPrefix?: string): string {
  if (!fileId) {
    return '';
  }
  return resolveFileApiPath(`/file/download/file/${encodeURIComponent(fileId)}`, apiPrefix);
}

export function createFileUploadMeta(
  file: File,
  options: FileUploadRuntimeOptions,
): FileUploadMeta {
  const applicationId = options.applicationId?.trim();
  const libraryId = options.libraryId?.trim() || applicationId;
  const topUnit = options.topUnit?.trim();
  return {
    fileName: file.name,
    name: file.name,
    fileSize: file.size,
    size: file.size,
    folderPath: options.folderPath?.trim() || DEFAULT_FOLDER_PATH,
    fileCatalog: RUNTIME_FILE_CATALOG,
    ...(libraryId ? { libraryId } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(topUnit ? { topUnit } : {}),
  };
}

export async function fetchFileInfo(
  fileId: string,
  options: Pick<FileUploadRuntimeOptions, 'apiPrefix' | 'fetcher'> = {},
): Promise<LocodeFileInfo> {
  return requestJson<LocodeFileInfo>(
    `/file/info/file/${encodeURIComponent(fileId)}`,
    { method: 'GET' },
    options,
  );
}

export async function deleteFileInfo(
  fileId: string,
  options: Pick<FileUploadRuntimeOptions, 'apiPrefix' | 'fetcher'> = {},
): Promise<void> {
  await requestJson<void>(
    `/file/info/file/${encodeURIComponent(fileId)}`,
    { method: 'DELETE' },
    options,
  );
}

export async function fetchFileContent(
  fileId: string,
  mode: 'preview' | 'download',
  options: Pick<FileUploadRuntimeOptions, 'apiPrefix' | 'fetcher'> = {},
): Promise<LocodeFileContent> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) headers.set('x-auth-token', token);
  const path =
    mode === 'preview'
      ? buildFilePreviewUrl(fileId, options.apiPrefix)
      : buildFileDownloadUrl(fileId, options.apiPrefix);
  const response = await (options.fetcher ?? fetch)(path, { credentials: 'include', headers });
  if (!response.ok) {
    await readJsonResponse<unknown>(response);
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const encodedName = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const plainName = /filename\s*=\s*(?:"([^"]*)"|([^;]*))/i.exec(disposition);
  let fileName = plainName?.[1] ?? plainName?.[2]?.trim();
  if (encodedName) {
    try {
      fileName = decodeURIComponent(encodedName.trim());
    } catch {
      // A malformed encoded filename does not prevent the file content from downloading.
    }
  }
  const basename = fileName?.split(/[\\/]/).pop();
  fileName = basename
    ? Array.from(basename, (character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127 ? '_' : character;
      }).join('')
    : undefined;
  return { blob: await response.blob(), ...(fileName ? { fileName } : {}) };
}

async function uploadWholeFile(
  file: File,
  options: FileUploadRuntimeOptions,
): Promise<LocodeFileInfo> {
  const meta = createFileUploadMeta(file, options);
  const formData = new FormData();
  formData.append('file', file);

  const payload = await requestJson<unknown>(
    appendQuery('/file/upload/whole', meta),
    {
      method: 'POST',
      body: formData,
    },
    options,
  );
  options.onProgress?.({ percent: 100 });
  return normalizeUploadedFile(payload, meta);
}

async function uploadSecondPassFile(
  file: File,
  meta: FileUploadMeta,
  fileMd5: string,
  options: FileUploadRuntimeOptions,
): Promise<LocodeFileInfo> {
  const payload = await requestJson<unknown>(
    appendQuery('/file/upload/secondpass', {
      ...meta,
      fileMd5,
      token: fileMd5,
      size: file.size,
      fileSize: file.size,
    }),
    { method: 'POST' },
    options,
  );
  options.onProgress?.({ percent: 100 });
  return normalizeUploadedFile(payload, { ...meta, fileMd5 });
}

async function uploadRangeFile(
  file: File,
  options: FileUploadRuntimeOptions,
  dependencies: FileUploadDependencies,
): Promise<LocodeFileInfo> {
  const chunkSize =
    options.chunkSize && options.chunkSize > 0 ? options.chunkSize : DEFAULT_CHUNK_SIZE;
  const computeFileMd5 = dependencies.computeFileMd5 ?? computeMd5WithSpark;
  const fileMd5 = await computeFileMd5(file, chunkSize);
  const meta = { ...createFileUploadMeta(file, options), fileMd5 };
  const rangeInfo = await requestJson<Record<string, unknown>>(
    appendQuery('/file/upload/range', {
      fileMd5,
      token: fileMd5,
      size: file.size,
      fileSize: file.size,
    }),
    { method: 'GET' },
    options,
  );

  if (rangeInfo.signal === 'secondpass') {
    return uploadSecondPassFile(file, meta, fileMd5, options);
  }

  let start = toNumber(rangeInfo.start) ?? 0;
  let lastPayload: unknown = rangeInfo;
  while (start < file.size) {
    const endExclusive = Math.min(start + chunkSize, file.size);
    const headers = new Headers({
      'Content-Range': `bytes ${start}-${endExclusive - 1}/${file.size}`,
    });
    const token = getAccessToken();
    if (token) {
      headers.set('x-auth-token', token);
    }
    headers.set('Accept', 'application/json');
    const response = await (options.fetcher ?? fetch)(
      resolveFileApiPath(
        appendQuery('/file/upload/range', {
          ...meta,
          token: fileMd5,
          size: file.size,
          fileSize: file.size,
        }),
        options.apiPrefix,
      ),
      {
        method: 'POST',
        credentials: 'include',
        headers,
        body: file.slice(start, endExclusive),
      },
    );
    lastPayload = await readJsonResponse<unknown>(response);
    options.onProgress?.({ percent: Math.round((endExclusive / file.size) * 100) });
    if (isRecord(lastPayload) && typeof lastPayload.fileId === 'string' && lastPayload.fileId) {
      return normalizeUploadedFile(lastPayload, meta);
    }
    const nextStart = isRecord(lastPayload) ? toNumber(lastPayload.start) : undefined;
    start = nextStart && nextStart > start ? nextStart : endExclusive;
  }

  return normalizeUploadedFile(lastPayload, meta);
}

export async function uploadLocodeFile(
  file: File,
  options: FileUploadRuntimeOptions,
  dependencies: FileUploadDependencies = {},
): Promise<LocodeFileInfo> {
  if (options.uploadMode === 'resumable') {
    return uploadRangeFile(file, options, dependencies);
  }
  return uploadWholeFile(file, options);
}
