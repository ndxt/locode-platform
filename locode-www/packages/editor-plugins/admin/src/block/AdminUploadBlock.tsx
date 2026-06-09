import type { ReactNode } from 'react';

import { App, Upload, type UploadFile, type UploadProps } from 'antd';

type AdminUploadVariant = 'file' | 'image' | 'avatar';

interface AdminUploadVariantConfig {
  accept?: string | undefined;
  maxSizeMb: number;
  showUploadList: NonNullable<UploadProps['showUploadList']>;
  triggerLabel: string;
  uploadKind: 'image' | 'other';
  useCardStyle: boolean;
}

interface AdminUploadBlockProps {
  fileList: UploadFile[];
  uploading: boolean;
  onUpload: (file: File) => Promise<void>;
  onRemove?: (() => void) | undefined;
  variant?: AdminUploadVariant | undefined;
  accept?: string | undefined;
  triggerLabel?: string | undefined;
  children?: ReactNode;
  maxSizeMb?: number | undefined;
}

const DEFAULT_VARIANT: AdminUploadVariant = 'file';

const UPLOAD_VARIANT_CONFIG: Record<AdminUploadVariant, AdminUploadVariantConfig> = {
  file: {
    maxSizeMb: 120,
    showUploadList: { showPreviewIcon: false },
    triggerLabel: '上传',
    uploadKind: 'other',
    useCardStyle: true,
  },
  image: {
    accept: 'image/*',
    maxSizeMb: 120,
    showUploadList: { showPreviewIcon: false },
    triggerLabel: '上传',
    uploadKind: 'image',
    useCardStyle: true,
  },
  avatar: {
    accept: 'image/*',
    maxSizeMb: 2,
    showUploadList: false,
    triggerLabel: '上传',
    uploadKind: 'image',
    useCardStyle: false,
  },
};

export function AdminUploadBlock({
  fileList,
  uploading,
  onUpload,
  onRemove,
  variant = DEFAULT_VARIANT,
  accept,
  triggerLabel,
  children,
  maxSizeMb,
}: AdminUploadBlockProps) {
  const { message } = App.useApp();
  const variantConfig = UPLOAD_VARIANT_CONFIG[variant];
  const resolvedAccept = accept ?? variantConfig.accept;
  const resolvedTriggerLabel = triggerLabel ?? variantConfig.triggerLabel;
  const resolvedMaxSizeMb = maxSizeMb ?? variantConfig.maxSizeMb;
  const uploadProps = resolvedAccept ? { accept: resolvedAccept } : {};
  const listTypeProps = variantConfig.useCardStyle ? { listType: 'picture-card' as const } : {};

  const beforeUploadProps: Pick<UploadProps, 'beforeUpload'> = {
    beforeUpload: (file) => {
      if (variantConfig.uploadKind === 'image' && !file.type.startsWith('image/')) {
        void message.warning('只能上传图片文件');
        return Upload.LIST_IGNORE;
      }
      if (resolvedMaxSizeMb > 0 && file.size / 1024 / 1024 > resolvedMaxSizeMb) {
        void message.warning(`文件大小不能超过${resolvedMaxSizeMb}MB`);
        return Upload.LIST_IGNORE;
      }
      return true;
    },
  };

  return (
    <Upload
      {...uploadProps}
      {...beforeUploadProps}
      {...listTypeProps}
      disabled={uploading}
      maxCount={1}
      fileList={fileList}
      showUploadList={variantConfig.showUploadList}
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
        onRemove?.();
        return true;
      }}
    >
      {fileList.length === 0
        ? (children ?? <div className="admin-modal-form__upload-trigger">{resolvedTriggerLabel}</div>)
        : null}
    </Upload>
  );
}
