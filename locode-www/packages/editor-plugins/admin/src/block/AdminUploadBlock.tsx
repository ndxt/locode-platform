import type { ReactNode } from 'react';

import { Upload, type UploadFile, type UploadProps } from 'antd';

interface AdminUploadBlockProps {
  fileList: UploadFile[];
  uploading: boolean;
  onUpload: (file: File) => Promise<void>;
  onRemove: () => void;
  notifyWarning?: (message: string) => void | undefined;
  accept?: string | undefined;
  triggerLabel?: string | undefined;
  children?: ReactNode;
  showUploadList?: UploadProps['showUploadList'] | undefined;
  useCardStyle?: boolean | undefined;
  uploadKind?: 'image' | 'other' | undefined;
  maxSizeMb?: number | undefined;
}

const DEFAULT_TRIGGER_LABEL = '上传';
const DEFAULT_MAX_SIZE_MB = 120;

export function AdminUploadBlock({
  fileList,
  uploading,
  onUpload,
  onRemove,
  notifyWarning,
  accept,
  triggerLabel = DEFAULT_TRIGGER_LABEL,
  children,
  showUploadList,
  useCardStyle = true,
  uploadKind = 'other',
  maxSizeMb = DEFAULT_MAX_SIZE_MB,
}: AdminUploadBlockProps) {
  const uploadProps = accept ? { accept } : {};
  const listTypeProps = useCardStyle ? { listType: 'picture-card' as const } : {};
  const showUploadListProps =
    showUploadList !== undefined
      ? { showUploadList }
      : { showUploadList: { showPreviewIcon: false } };
  const beforeUploadProps: Pick<UploadProps, 'beforeUpload'> = {
    beforeUpload: (file) => {
      if (uploadKind === 'image' && !file.type.startsWith('image/')) {
        notifyWarning?.('只能上传图片文件');
        return Upload.LIST_IGNORE;
      }
      if (maxSizeMb > 0 && file.size / 1024 / 1024 > maxSizeMb) {
        notifyWarning?.(`文件大小不能超过${maxSizeMb}MB`);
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
      {...showUploadListProps}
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
        onRemove();
        return true;
      }}
    >
      {fileList.length === 0
        ? children ?? <div className="admin-modal-form__upload-trigger">{triggerLabel}</div>
        : null}
    </Upload>
  );
}
