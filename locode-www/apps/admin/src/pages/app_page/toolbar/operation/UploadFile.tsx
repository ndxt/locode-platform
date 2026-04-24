import { CloudUploadOutlined } from '@ant-design/icons';
import { Button, Upload, message } from 'antd';
import { useRef, useState } from 'react';
import { fileApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { toolbarItems } from '../../form_items';
import type { UploadFileProps } from '../../types';

export default function UploadFile({ path = [], onOk }: UploadFileProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  return (
    <Modal
      title="上传文件"
      footer={false}
      after={(read) => {
        const parent = path[path.length - 1] ?? {};
        setFormData({
          libraryId: appInfo.applicationId,
          appName: appInfo.appName,
          parentFolder: parent.folderName,
          folderId: parent.folderId,
          path: path.map((item) => item.folderName).join(' / '),
        });
        read();
      }}
      close={() => formRef.current?.reset()}
    >
      <CloudUploadOutlined key="trigger" className="orange" />
      <Form
        ref={formRef}
        items={toolbarItems.uploadFileItems}
        data={formData}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      >
        <Upload.Dragger
          key="fileId"
          multiple
          showUploadList={false}
          customRequest={async ({ file, onSuccess, onError }: any) => {
            try {
              const fileData = new FormData();
              fileData.append('file', file);
              const response = await fileApi.whole(fileData, {
                topUnit: 'system',
                applicationId: appInfo.applicationId,
                libraryId: appInfo.applicationId,
                folderPath: formData.parentFolder,
                fileName: file.name,
              });
              const payload = response?.data as
                | { code?: number; data?: { fileId?: string }; message?: string }
                | undefined;
              if (payload?.code === 0) {
                message.success('上传成功');
                setFormData((prev) => ({ ...prev, fileId: payload.data?.fileId }));
                onOk?.();
                onSuccess?.(payload.data);
              } else {
                message.error(payload?.message || '上传失败');
                onError?.(new Error(payload?.message || '上传失败'));
              }
            } catch (error) {
              message.error('上传失败');
              onError?.(error as Error);
            }
          }}
        >
          <Button icon={<CloudUploadOutlined />}>上传文件</Button>
        </Upload.Dragger>
      </Form>
    </Modal>
  );
}
