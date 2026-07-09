import React from 'react';
import { Button, Tooltip, Upload, type UploadProps } from 'antd';
import { Plus } from 'lucide-react';

export interface UploadButtonProps {
  disabled?: boolean | undefined;
  onFilesSelected: (files: File[]) => void;
  title?: string | undefined;
}

export function UploadButton({ disabled, onFilesSelected, title }: UploadButtonProps) {
  const isDisabled = Boolean(disabled);
  const beforeUpload = React.useCallback<NonNullable<UploadProps['beforeUpload']>>(
    (file) => {
      onFilesSelected([file]);
      return Upload.LIST_IGNORE;
    },
    [onFilesSelected],
  );

  return (
    <Tooltip title={title ?? '上传图片或文件'}>
      <Upload
        multiple
        disabled={isDisabled}
        showUploadList={false}
        beforeUpload={beforeUpload}
        className="chat-panel__upload"
      >
        <Button
          className="chat-panel__file-button"
          disabled={isDisabled}
          icon={<Plus size={18} />}
        />
      </Upload>
    </Tooltip>
  );
}
