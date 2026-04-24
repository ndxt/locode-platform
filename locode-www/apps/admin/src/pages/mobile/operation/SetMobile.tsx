import { UploadOutlined } from '@ant-design/icons';
import { Button, Upload, message } from 'antd';
import { useRef, useState } from 'react';
import { fileApi, mobileApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setMobileItems } from '../form_items';
import type { MobileData, SetMobileProps } from '../types';

export default function SetMobile({ applicationId, onOk }: SetMobileProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<MobileData>({
    applicationId,
    apkType: 'Android',
  });

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await mobileApi.add({ ...formData, applicationId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  return (
    <Modal
      title="新建版本"
      width={400}
      after={(read) => {
        setFormData((prev) => ({ ...prev, applicationId, apkType: prev.apkType || 'Android' }));
        read();
      }}
      close={() => formRef.current?.reset()}
      submit={submit}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={setMobileItems}
        data={formData}
        disabled={!applicationId}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      >
        <Upload
          key="apkFileId"
          maxCount={1}
          customRequest={async ({ file, onSuccess, onError }: any) => {
            try {
              const uploadData = new FormData();
              uploadData.append('file', file);
              const response = await fileApi.whole(uploadData, {
                topUnit: 'system',
                applicationId: applicationId || 'locode',
                libraryId: 'locode',
                folderPath: 'static',
                fileName: file.name,
              });
              const payload = response?.data as
                | { code?: number; data?: { fileId?: string }; message?: string }
                | undefined;
              if (payload?.code === 0) {
                setFormData((prev) => ({ ...prev, apkFileId: String(payload.data?.fileId ?? '') }));
                onSuccess?.(payload.data);
                return;
              }
              message.error(payload?.message || '上传失败');
              onError?.(new Error(payload?.message || '上传失败'));
            } catch (error) {
              onError?.(error as Error);
              message.error('上传失败');
            }
          }}
        >
          <Button icon={<UploadOutlined />}>上传安装包</Button>
        </Upload>
      </Form>
    </Modal>
  );
}
