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
    let cancelled = false;
    Promise.all(
      ids.map(async (fileId) => {
        try {
          const fileInfo = await fetchFileInfo(fileId, { apiPrefix: resolvedApiPrefix });
          return createDoneUploadFile(fileInfo, fileId, resolvedApiPrefix);
        } catch {
          return createDoneUploadFile({ fileId, fileName: fileId }, fileId, resolvedApiPrefix);
        }
      }),
    ).then((nextList) => {
      if (!cancelled) {
        setFileList(nextList);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [resolvedApiPrefix, valueKey]);

  const handlePreview = useCallback<NonNullable<UploadProps['onPreview']>>(
    async (file) => {
      await onPreview?.(file);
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
    [listType, onPreview, resolvedApiPrefix],
  );

  const handleDownload = useCallback<NonNullable<UploadProps['onDownload']>>(
    (file) => {
      onDownload?.(file);
      const fileId = String(file.uid);
      const url = String(file.url || buildFileDownloadUrl(fileId, resolvedApiPrefix));
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    [onDownload, resolvedApiPrefix],
  );

  const handleRemove = useCallback<NonNullable<UploadProps['onRemove']>>(
    async (file) => {
      const customResult = await onRemove?.(file);
      if (customResult === false) {
        return false;
      }
      if (deleteOnRemove) {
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
    [deleteOnRemove, emitValue, fileList, onRemove, resolvedApiPrefix],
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
        const nextFile = createDoneUploadFile(
          fileInfo,
          fileInfo.fileId ?? actualFile.name,
          resolvedApiPrefix,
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
        message.error(error instanceof Error ? error.message : applicationsText('uploadFailed'));
        onError?.(error as Error);
      }
    },
    [
      chunkSize,
      emitValue,
      folderPath,
      resolvedApiPrefix,
      resolvedApplicationId,
      resolvedLibraryId,
      resolvedMaxCount,
      resolvedTopUnit,
      uploadMode,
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
    fileList,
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
      <Modal
        footer={null}
        open={preview.open}
        title={preview.title}
        width="auto"
        onCancel={() => setPreview((current) => ({ ...current, open: false }))}
      >
        <Image preview={false} src={preview.url} style={{ maxHeight: '80vh' }} />
      </Modal>
    </>
  );
}
