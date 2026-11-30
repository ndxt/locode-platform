import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Image, Modal, Upload, message, type UploadFile, type UploadProps } from 'antd';
import {
  deleteFileInfo,
  fetchFileContent,
  fetchFileInfo,
  uploadLocodeFile,
  type FileUploadMode,
  type LocodeFileInfo,
} from './file-upload-api';
import { FileUploadRuntimeContext } from './file-upload-context';
import { useRuntimeAccessGuard } from './access-feedback/RuntimeAccessBoundary';

export interface FileUploadDisplayInfo {
  fileId: string;
  fileName?: string | undefined;
}

export interface FileUploadProps extends Omit<
  UploadProps,
  'value' | 'onChange' | 'fileList' | 'customRequest'
> {
  value?: string | string[] | undefined;
  defaultValue?: string | string[] | undefined;
  onChange?: ((value: string | string[]) => void) | undefined;
  apiPrefix?: string | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  libraryId?: string | undefined;
  folderPath?: string | undefined;
  uploadMode?: FileUploadMode | undefined;
  buttonText?: ReactNode;
  chunkSize?: number | undefined;
  deleteOnRemove?: boolean | undefined;
  fileAccessMode?: 'native' | 'controlled' | undefined;
  fileInfos?: FileUploadDisplayInfo[] | undefined;
}

function toValueList(value: string | string[] | undefined): string[] {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  const normalized = String(value).trim();
  return normalized ? [normalized] : [];
}

function getFileName(fileInfo: LocodeFileInfo, fallback: string): string {
  return fileInfo.fileName || fileInfo.name || fallback;
}

function createDoneUploadFile(
  fileInfo: LocodeFileInfo,
  fallbackId: string,
  thumbUrl?: string,
): UploadFile {
  const fileId = fileInfo.fileId || fallbackId;
  return {
    uid: fileId,
    name: getFileName(fileInfo, fileId),
    status: 'done',
    ...(thumbUrl ? { thumbUrl } : {}),
    response: fileInfo,
  } as UploadFile;
}

function createControlledUploadFile(fileId: string, fileName?: string): UploadFile {
  const name = fileName || fileId;
  return { uid: fileId, name, status: 'done', response: { fileId, fileName: name } };
}

function isFileLike(value: unknown): value is File {
  return (
    typeof File !== 'undefined' &&
    value instanceof File &&
    typeof value.name === 'string' &&
    typeof value.slice === 'function'
  );
}

function isImageFile(fileName: string): boolean {
  return /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i.test(fileName);
}

function resolveShowUploadListConfig(
  showUploadList: FileUploadProps['showUploadList'],
): NonNullable<UploadProps['showUploadList']> {
  if (showUploadList === false) {
    return false;
  }
  if (showUploadList && typeof showUploadList === 'object') {
    return { showDownloadIcon: true, ...showUploadList };
  }
  return { showDownloadIcon: true };
}

export function FileUpload({
  value,
  defaultValue,
  onChange,
  apiPrefix,
  applicationId,
  topUnit,
  libraryId,
  folderPath = 'static',
  uploadMode = 'whole',
  buttonText = applicationsText('upload'),
  listType = 'text',
  maxCount,
  multiple = false,
  showUploadList = true,
  disabled = false,
  chunkSize,
  deleteOnRemove = false,
  fileAccessMode = 'native',
  fileInfos,
  children,
  onPreview,
  onDownload,
  onRemove,
  ...uploadProps
}: FileUploadProps) {
  useCurrentLocale();
  const runtimeContext = useContext(FileUploadRuntimeContext);
  const accessGuard = useRuntimeAccessGuard();
  const resolvedApiPrefix = apiPrefix ?? runtimeContext.apiPrefix;
  const resolvedApplicationId = applicationId ?? runtimeContext.applicationId;
  const resolvedTopUnit = runtimeContext.applicationId
    ? resolvedApplicationId === runtimeContext.applicationId
      ? runtimeContext.topUnit
      : undefined
    : (topUnit ?? runtimeContext.topUnit);
  const resolvedLibraryId = libraryId ?? resolvedApplicationId;
  const resolvedMaxCount = maxCount ?? (multiple ? undefined : 1);
  const controlledAccess = fileAccessMode === 'controlled';
  // File labels are display data only. Never copy URLs or access credentials from callers.
  const fileInfoKey = JSON.stringify(
    (Array.isArray(fileInfos) ? fileInfos : [])
      .filter((info) => info && typeof info.fileId === 'string')
      .map((info) => [info.fileId, typeof info.fileName === 'string' ? info.fileName : '']),
  );
  const displayNames = useMemo(
    () => new Map<string, string>(JSON.parse(fileInfoKey) as [string, string][]),
    [fileInfoKey],
  );
  const uploadedNames = useMemo(
    () => new Map<string, string>(),
    [resolvedApiPrefix, resolvedApplicationId, resolvedLibraryId, resolvedTopUnit],
  );
  const currentValue = value ?? defaultValue;
  const valueKey = useMemo(() => toValueList(currentValue).join('\u0001'), [currentValue]);
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [preview, setPreview] = useState<{ open: boolean; title: string; url: string }>({
    open: false,
    title: '',
    url: '',
  });
  const objectUrls = useRef(new Set<string>());
  const mounted = useRef(true);
  const releaseTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const createContentUrl = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    objectUrls.current.add(url);
    return url;
  }, []);
  const releaseContentUrl = useCallback((url: string) => {
    if (objectUrls.current.delete(url)) URL.revokeObjectURL(url);
  }, []);
  const releaseContentUrlLater = useCallback(
    (url: string) => {
      const timer = setTimeout(() => {
        releaseTimers.current.delete(timer);
        releaseContentUrl(url);
      }, 60_000);
      releaseTimers.current.add(timer);
    },
    [releaseContentUrl],
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      releaseTimers.current.forEach(clearTimeout);
      releaseTimers.current.clear();
      objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrls.current.clear();
    };
  }, []);

  const emitValue = useCallback(
    (nextList: UploadFile[]) => {
      const ids = nextList.map((file) => String(file.uid)).filter(Boolean);
      const shouldEmitArray = Array.isArray(currentValue) || multiple || resolvedMaxCount !== 1;
      onChange?.(shouldEmitArray ? ids : (ids[0] ?? ''));
    },
    [currentValue, multiple, onChange, resolvedMaxCount],
  );

  useEffect(() => {
    const ids = valueKey ? valueKey.split('\u0001').filter(Boolean) : [];
    if (ids.length === 0) {
      setFileList([]);
      return;
    }
    if (controlledAccess) {
      setFileList(
        ids.map((fileId) =>
          createControlledUploadFile(fileId, displayNames.get(fileId) || uploadedNames.get(fileId)),
        ),
      );
      return;
    }
    let cancelled = false;
    const thumbnailUrls: string[] = [];
    Promise.all(
      ids.map(async (fileId) => {
        try {
          const info = await fetchFileInfo(fileId, {
            apiPrefix: resolvedApiPrefix,
            fetcher: accessGuard.operationFetcher,
          });
          let thumbnailUrl: string | undefined;
          if (!cancelled && listType !== 'text' && isImageFile(getFileName(info, fileId))) {
            try {
              const content = await fetchFileContent(fileId, 'preview', {
                apiPrefix: resolvedApiPrefix,
                fetcher: accessGuard.operationFetcher,
              });
              if (!cancelled) {
                thumbnailUrl = createContentUrl(content.blob);
                thumbnailUrls.push(thumbnailUrl);
              }
            } catch (error) {
              if (!cancelled) accessGuard.reportError(error, 'operation');
            }
          }
          return { info, thumbnailUrl };
        } catch (error) {
          if (!cancelled) accessGuard.reportError(error, 'operation');
          return { info: { fileId, fileName: fileId }, thumbnailUrl: undefined };
        }
      }),
    ).then((fileInfos) => {
      if (!cancelled) {
        setFileList(
          fileInfos.map(({ info, thumbnailUrl }, index) =>
            createDoneUploadFile(info, ids[index]!, thumbnailUrl),
          ),
        );
      }
    });
    return () => {
      cancelled = true;
      thumbnailUrls.forEach(releaseContentUrl);
    };
  }, [
    accessGuard,
    controlledAccess,
    createContentUrl,
    displayNames,
    listType,
    releaseContentUrl,
    resolvedApiPrefix,
    uploadedNames,
    valueKey,
  ]);

  const handlePreview = useCallback<NonNullable<UploadProps['onPreview']>>(
    async (file) => {
      const opened =
        !controlledAccess && listType === 'text' ? window.open('about:blank', '_blank') : null;
      if (opened) opened.opener = null;
      try {
        await onPreview?.(file);
        if (controlledAccess) return;
        const content = await fetchFileContent(String(file.uid), 'preview', {
          apiPrefix: resolvedApiPrefix,
          fetcher: accessGuard.operationFetcher,
        });
        if (!mounted.current) {
          opened?.close();
          return;
        }
        const url = createContentUrl(content.blob);
        if (listType === 'text') {
          if (opened) opened.location.href = url;
          releaseContentUrlLater(url);
          return;
        }
        if (preview.url) releaseContentUrl(preview.url);
        setPreview({ open: true, title: String(file.name ?? ''), url });
      } catch (error) {
        opened?.close();
        if (!accessGuard.reportError(error, 'operation'))
          message.error(
            error instanceof Error ? error.message : applicationsText('theFileAPIRequestFailed'),
          );
      }
    },
    [
      accessGuard,
      controlledAccess,
      createContentUrl,
      listType,
      onPreview,
      preview.url,
      releaseContentUrl,
      releaseContentUrlLater,
      resolvedApiPrefix,
    ],
  );

  const handleDownload = useCallback<NonNullable<UploadProps['onDownload']>>(
    async (file) => {
      try {
        await onDownload?.(file);
        if (controlledAccess) return;
        const content = await fetchFileContent(String(file.uid), 'download', {
          apiPrefix: resolvedApiPrefix,
          fetcher: accessGuard.operationFetcher,
        });
        if (!mounted.current) return;
        const url = createContentUrl(content.blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = content.fileName || String(file.name ?? file.uid);
        link.click();
        releaseContentUrlLater(url);
      } catch (error) {
        if (!accessGuard.reportError(error, 'operation'))
          message.error(
            error instanceof Error ? error.message : applicationsText('theFileAPIRequestFailed'),
          );
      }
    },
    [
      accessGuard,
      controlledAccess,
      createContentUrl,
      onDownload,
      releaseContentUrlLater,
      resolvedApiPrefix,
    ],
  );

  const handleRemove = useCallback<NonNullable<UploadProps['onRemove']>>(
    async (file) => {
      try {
        const customResult = await onRemove?.(file);
        if (customResult === false) return false;
        if (deleteOnRemove && !controlledAccess) {
          await deleteFileInfo(String(file.uid), {
            apiPrefix: resolvedApiPrefix,
            fetcher: accessGuard.operationFetcher,
          });
        }
      } catch (error) {
        if (!accessGuard.reportError(error, 'operation'))
          message.error(
            error instanceof Error ? error.message : applicationsText('fileDeletionFailed'),
          );
        return false;
      }
      const nextList = fileList.filter((item) => item.uid !== file.uid);
      if (file.thumbUrl) releaseContentUrl(file.thumbUrl);
      setFileList(nextList);
      emitValue(nextList);
      return true;
    },
    [
      accessGuard,
      controlledAccess,
      deleteOnRemove,
      emitValue,
      fileList,
      onRemove,
      releaseContentUrl,
      resolvedApiPrefix,
    ],
  );

  const handleCustomRequest = useCallback<NonNullable<UploadProps['customRequest']>>(
    async ({ file, onError, onProgress, onSuccess }) => {
      const actualFile = isFileLike(file) ? file : undefined;
      if (!actualFile) {
        const error = new Error(applicationsText('theUploadFileCouldNotBeRead'));
        onError?.(error);
        return;
      }
      try {
        const fileInfo = await uploadLocodeFile(actualFile, {
          apiPrefix: resolvedApiPrefix,
          fetcher: accessGuard.operationFetcher,
          applicationId: resolvedApplicationId,
          topUnit: resolvedTopUnit,
          libraryId: resolvedLibraryId,
          folderPath,
          uploadMode,
          chunkSize,
          onProgress,
        });
        if (!mounted.current) return;
        const fileId = fileInfo.fileId ?? actualFile.name;
        const fileName = getFileName(fileInfo, actualFile.name);
        uploadedNames.set(fileId, fileName);
        const nextFile = controlledAccess
          ? createControlledUploadFile(fileId, fileName)
          : createDoneUploadFile(
              fileInfo,
              fileId,
              listType !== 'text' && isImageFile(fileName)
                ? createContentUrl(actualFile)
                : undefined,
            );
        setFileList((previous) => {
          const baseList =
            resolvedMaxCount === 1 ? [] : previous.filter((item) => item.uid !== nextFile.uid);
          const merged = [...baseList, nextFile];
          const nextList = resolvedMaxCount ? merged.slice(-resolvedMaxCount) : merged;
          emitValue(nextList);
          return nextList;
        });
        onSuccess?.(fileInfo);
        message.success(applicationsText('uploadSuccessful'));
      } catch (error) {
        if (!accessGuard.reportError(error, 'operation'))
          message.error(error instanceof Error ? error.message : applicationsText('uploadFailed'));
        onError?.(error as Error);
      }
    },
    [
      accessGuard,
      chunkSize,
      controlledAccess,
      createContentUrl,
      emitValue,
      folderPath,
      listType,
      resolvedApiPrefix,
      resolvedApplicationId,
      resolvedLibraryId,
      resolvedMaxCount,
      resolvedTopUnit,
      uploadMode,
      uploadedNames,
    ],
  );

  const defaultUploadButton =
    listType === 'text' ? (
      <Button disabled={disabled} icon={<UploadOutlined />}>
        {buttonText}
      </Button>
    ) : (
      <button
        className="locode-file-upload-picture-button"
        disabled={disabled}
        style={{
          border: 0,
          background: 'none',
          color: 'inherit',
          cursor: disabled ? 'not-allowed' : 'pointer',
        }}
        type="button"
      >
        <PlusOutlined />
        <span style={{ display: 'block', marginTop: 8 }}>{buttonText}</span>
      </button>
    );
  const canAddFile = !resolvedMaxCount || fileList.length < resolvedMaxCount;
  const resolvedShowUploadList = resolveShowUploadListConfig(showUploadList);
  const uploadControlProps: UploadProps = {
    ...uploadProps,
    disabled,
    // Strip native URLs even in the render immediately after changing access mode.
    fileList: controlledAccess
      ? fileList.map((file) => createControlledUploadFile(String(file.uid), file.name))
      : fileList,
    listType,
    multiple,
    showUploadList: resolvedShowUploadList,
    customRequest: handleCustomRequest,
    onPreview: handlePreview,
    onDownload: handleDownload,
    onRemove: handleRemove,
  };
  if (resolvedMaxCount !== undefined) {
    uploadControlProps.maxCount = resolvedMaxCount;
  }

  return (
    <>
      <Upload {...uploadControlProps}>
        {canAddFile ? (children ?? defaultUploadButton) : null}
      </Upload>
      {!controlledAccess && (
        <Modal
          footer={null}
          open={preview.open}
          title={preview.title}
          width="auto"
          onCancel={() => {
            if (preview.url) releaseContentUrl(preview.url);
            setPreview({ open: false, title: '', url: '' });
          }}
        >
          <Image preview={false} src={preview.url} style={{ maxHeight: '80vh' }} />
        </Modal>
      )}
    </>
  );
}
