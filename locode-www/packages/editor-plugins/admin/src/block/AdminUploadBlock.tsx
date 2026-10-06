import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import { useEffect, useState, type ReactNode } from 'react';

import { App, Image, Upload, type UploadFile, type UploadProps } from 'antd';
import type { AdminUploadBlockProps, AdminUploadVariant, AdminUploadVariantConfig } from '../types';

const DEFAULT_VARIANT: AdminUploadVariant = 'file';

async function readFileAsDataUrl(file: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? createDisplayError(() => adminText('failedToReadTheFile')));
    reader.readAsDataURL(file);
  });
}

const UPLOAD_VARIANT_CONFIG: Record<AdminUploadVariant, AdminUploadVariantConfig> = {
  file: {
    fileType: 'application/octet-stream',
    maxSizeMb: 120,
    showUploadList: { showPreviewIcon: false },
    get triggerLabel() {
      return adminText('upload');
    },
    uploadKind: 'other',
    useCardStyle: true,
  },
  image: {
    accept: 'image/*',
    fileType: 'image/*',
    maxSizeMb: 120,
    showUploadList: { showPreviewIcon: true },
    get triggerLabel() {
      return adminText('upload');
    },
    uploadKind: 'image',
    useCardStyle: true,
  },
  avatar: {
    accept: 'image/*',
    fileType: 'image/*',
    maxSizeMb: 2,
    showUploadList: false,
    get triggerLabel() {
      return adminText('upload');
    },
    uploadKind: 'image',
    useCardStyle: false,
  },
};

export function AdminUploadBlock({
  fileList,
  uploading,
  onUpload,
  onRemove,
  defaultFile,
  variant = DEFAULT_VARIANT,
  accept,
  triggerLabel,
  children,
  maxSizeMb,
}: AdminUploadBlockProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [defaultFileHidden, setDefaultFileHidden] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewSource, setPreviewSource] = useState('');
  const variantConfig = UPLOAD_VARIANT_CONFIG[variant];
  const resolvedAccept = accept ?? variantConfig.accept;
  const resolvedTriggerLabel = triggerLabel ?? variantConfig.triggerLabel;
  const resolvedMaxSizeMb = maxSizeMb ?? variantConfig.maxSizeMb;
  const defaultFileKey = defaultFile
    ? `${defaultFile.uid}:${defaultFile.name}:${defaultFile.url ?? ''}:${defaultFile.thumbUrl ?? ''}`
    : '';
  const resolvedFileList = (
    fileList.length > 0 ? fileList : defaultFile && !defaultFileHidden ? [defaultFile] : []
  ).map((file) => ({
    ...file,
    ...(file.type ? {} : variantConfig.fileType ? { type: variantConfig.fileType } : {}),
  }));
  const uploadProps = resolvedAccept ? { accept: resolvedAccept } : {};
  const listTypeProps = variantConfig.useCardStyle ? { listType: 'picture-card' as const } : {};

  useEffect(() => {
    setDefaultFileHidden(false);
  }, [defaultFileKey]);

  const beforeUploadProps: Pick<UploadProps, 'beforeUpload'> = {
    beforeUpload: (file) => {
      if (variantConfig.uploadKind === 'image' && !file.type.startsWith('image/')) {
        void message.warning(adminText('onlyImageFilesCanBeUploaded'));
        return Upload.LIST_IGNORE;
      }
      if (resolvedMaxSizeMb > 0 && file.size / 1024 / 1024 > resolvedMaxSizeMb) {
        void message.warning(adminText('fileSizeLimit', { maxSizeMb: resolvedMaxSizeMb }));
        return Upload.LIST_IGNORE;
      }
      return true;
    },
  };

  const handlePreview: UploadProps['onPreview'] = async (file) => {
    try {
      const previewUrl =
        (typeof file.url === 'string' && file.url) ||
        (typeof file.thumbUrl === 'string' && file.thumbUrl) ||
        (file.originFileObj instanceof Blob ? await readFileAsDataUrl(file.originFileObj) : '');
      if (!previewUrl) {
        void message.warning(adminText('thisImageCannotBePreviewed'));
        return;
      }
      setPreviewSource(previewUrl);
      setPreviewOpen(true);
    } catch (error) {
      void message.warning(
        error instanceof Error ? error.message : adminText('thisImageCannotBePreviewed'),
      );
    }
  };

  return (
    <>
      <Upload
        {...uploadProps}
        {...beforeUploadProps}
        {...listTypeProps}
        disabled={uploading}
        maxCount={1}
        fileList={resolvedFileList}
        showUploadList={variantConfig.showUploadList}
        {...(variantConfig.uploadKind === 'image' ? { isImageUrl: () => true } : {})}
        {...(variantConfig.uploadKind === 'image' ? { onPreview: handlePreview } : {})}
        customRequest={({ file, onError, onSuccess }) => {
          void onUpload(file as File)
            .then(() => {
              onSuccess?.({});
            })
            .catch((error) => {
              onError?.(error as Error);
            });
        }}
        onRemove={() => {
          if (defaultFile) {
            setDefaultFileHidden(true);
          }
          onRemove?.();
          return true;
        }}
      >
        {resolvedFileList.length === 0
          ? (children ?? (
              <div className="admin-modal-form__upload-trigger">{resolvedTriggerLabel}</div>
            ))
          : null}
      </Upload>
      {previewSource ? (
        <Image
          width={0}
          height={0}
          style={{ display: 'none' }}
          src={previewSource}
          preview={{
            visible: previewOpen,
            onVisibleChange: (visible) => {
              setPreviewOpen(visible);
              if (!visible) {
                setPreviewSource('');
              }
            },
          }}
        />
      ) : null}
    </>
  );
}
