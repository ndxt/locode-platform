import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Image, Modal, Upload, message, type UploadFile, type UploadProps } from 'antd';
import {
  buildFileDownloadUrl,
  buildFilePreviewUrl,
  deleteFileInfo,
  fetchFileInfo,
  uploadLocodeFile,
  type FileUploadMode,
  type LocodeFileInfo,
} from './file-upload-api';
import { FileUploadRuntimeContext } from './file-upload-context';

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
  apiPrefix?: string,
): UploadFile {
  const fileId = fileInfo.fileId || fallbackId;
  return {
    uid: fileId,
    name: getFileName(fileInfo, fileId),
    status: 'done',
    url: buildFileDownloadUrl(fileId, apiPrefix),
    thumbUrl: buildFilePreviewUrl(fileId, apiPrefix),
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
  const resolvedApiPrefix = apiPrefix ?? runtimeContext.apiPrefix;
  const resolvedApplicationId = applicationId ?? runtimeContext.applicationId;
  const resolvedTopUnit = topUnit ?? runtimeContext.topUnit;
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
    Promise.all(
      ids.map(async (fileId) => {
        try {
          return await fetchFileInfo(fileId, { apiPrefix: resolvedApiPrefix });
        } catch {
          return { fileId, fileName: fileId };
        }
      }),
    ).then((fileInfos) => {
      if (!cancelled) {
        setFileList(
          fileInfos.map((info, index) =>
            createDoneUploadFile(info, ids[index]!, resolvedApiPrefix),
          ),
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [controlledAccess, displayNames, resolvedApiPrefix, uploadedNames, valueKey]);

  const handlePreview = useCallback<NonNullable<UploadProps['onPreview']>>(
    async (file) => {
      await onPreview?.(file);
      if (controlledAccess) return;
      const fileId = String(file.uid);
      if (listType === 'text') {
        const url = String(file.thumbUrl || buildFilePreviewUrl(fileId, resolvedApiPrefix));
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      const url = String(
        file.thumbUrl || file.url || buildFilePreviewUrl(fileId, resolvedApiPrefix),
      );
      setPreview({
        open: true,
        title: String(file.name ?? ''),
        url,
      });
    },
    [controlledAccess, listType, onPreview, resolvedApiPrefix],
  );

  const handleDownload = useCallback<NonNullable<UploadProps['onDownload']>>(
    (file) => {
      onDownload?.(file);
      if (controlledAccess) return;
      const fileId = String(file.uid);
      const url = String(file.url || buildFileDownloadUrl(fileId, resolvedApiPrefix));
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    [controlledAccess, onDownload, resolvedApiPrefix],
  );

  const handleRemove = useCallback<NonNullable<UploadProps['onRemove']>>(
    async (file) => {
      const customResult = await onRemove?.(file);
      if (customResult === false) {
        return false;
      }
      if (deleteOnRemove && !controlledAccess) {
        try {
          await deleteFileInfo(String(file.uid), { apiPrefix: resolvedApiPrefix });
        } catch (error) {
          message.error(
            error instanceof Error ? error.message : applicationsText('fileDeletionFailed'),
          );
          return false;
        }
      }
      const nextList = fileList.filter((item) => item.uid !== file.uid);
      setFileList(nextList);
      emitValue(nextList);
      return true;
    },
    [controlledAccess, deleteOnRemove, emitValue, fileList, onRemove, resolvedApiPrefix],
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
          applicationId: resolvedApplicationId,
          topUnit: resolvedTopUnit,
          libraryId: resolvedLibraryId,
          folderPath,
          uploadMode,
          chunkSize,
          onProgress,
        });
        const fileId = fileInfo.fileId ?? actualFile.name;
        const fileName = getFileName(fileInfo, actualFile.name);
        uploadedNames.set(fileId, fileName);
        const nextFile = controlledAccess
          ? createControlledUploadFile(fileId, fileName)
          : createDoneUploadFile(fileInfo, fileId, resolvedApiPrefix);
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
        message.error(error instanceof Error ? error.message : applicationsText('uploadFailed'));
        onError?.(error as Error);
      }
    },
    [
      chunkSize,
      controlledAccess,
      emitValue,
      folderPath,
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
          onCancel={() => setPreview((current) => ({ ...current, open: false }))}
        >
          <Image preview={false} src={preview.url} style={{ maxHeight: '80vh' }} />
        </Modal>
      )}
    </>
  );
}
