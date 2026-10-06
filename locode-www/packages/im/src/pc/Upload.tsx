import { imText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import { Button, Tooltip, Upload, type UploadProps } from 'antd';
import { Plus } from 'lucide-react';
import type { UploadButtonProps } from '../types';

export function UploadButton({ disabled, onFilesSelected, title }: UploadButtonProps) {
  useCurrentLocale();
  const isDisabled = Boolean(disabled);
  const beforeUpload = React.useCallback<NonNullable<UploadProps['beforeUpload']>>(
    (file) => {
      onFilesSelected([file]);
      return Upload.LIST_IGNORE;
    },
    [onFilesSelected],
  );

  return (
    <Tooltip title={title ?? imText('uploadAnImageOrFile')}>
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
          aria-label={title ?? imText('uploadAnImageOrFile')}
        />
      </Upload>
    </Tooltip>
  );
}
