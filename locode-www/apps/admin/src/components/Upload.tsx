import { UploadOutlined } from '@ant-design/icons';
import { Button, Upload as AntUpload, message } from 'antd';
import { fileApi } from '@/api';
import type { SmartUploadProps } from './types';

export default function Upload({
  libraryId = 'locode',
  folderPath = 'static',
  text = '上传',
  ok,
  ...props
}: SmartUploadProps) {
  return (
    <AntUpload
      showUploadList={false}
      {...props}
      customRequest={async ({ file, onSuccess, onError }: any) => {
        try {
          const formData = new FormData();
          formData.append('file', file);
          const response = await fileApi.whole(formData, {
            libraryId,
            folderPath,
            fileName: file.name,
          });
          const payload = response?.data as
            | { code?: number; data?: Record<string, unknown>; message?: string }
            | undefined;
          if (payload?.code === 0) {
            message.success('上传成功');
            ok?.(payload.data ?? {});
            onSuccess?.(payload.data);
            return;
          }
          message.error(payload?.message || '上传失败');
          onError?.(new Error(payload?.message || '上传失败'));
        } catch (error) {
          message.error('上传失败');
          onError?.(error as Error);
        }
      }}
    >
      <Button icon={<UploadOutlined />}>{text}</Button>
    </AntUpload>
  );
}
