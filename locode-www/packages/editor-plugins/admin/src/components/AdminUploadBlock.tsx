import { Upload, type UploadFile, type UploadProps } from 'antd';

interface AdminUploadBlockProps {
  fileList: UploadFile[];
  uploading: boolean;
  onUpload: (file: File) => Promise<void>;
  onRemove: () => void;
  beforeUpload?: UploadProps['beforeUpload'];
  accept?: string | undefined;
  triggerLabel?: string | undefined;
}

const DEFAULT_TRIGGER_LABEL = '上传';

export function AdminUploadBlock({
  fileList,
  uploading,
  onUpload,
  onRemove,
  beforeUpload,
  accept,
  triggerLabel = DEFAULT_TRIGGER_LABEL,
}: AdminUploadBlockProps) {
  const uploadProps = accept ? { accept } : {};
  const beforeUploadProps = beforeUpload ? { beforeUpload } : {};

  return (
    <Upload
      {...uploadProps}
      {...beforeUploadProps}
      disabled={uploading}
      listType="picture-card"
      maxCount={1}
      fileList={fileList}
      showUploadList={{ showPreviewIcon: false }}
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
      {fileList.length === 0 ? <div className="admin-modal-form__upload-trigger">{triggerLabel}</div> : null}
    </Upload>
  );
}
