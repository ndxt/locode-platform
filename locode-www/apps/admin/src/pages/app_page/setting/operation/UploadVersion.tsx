import { Button, message } from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { versionApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { settingItems } from '../../form_items';
import type { UploadVersionProps } from '../../types';

export default function UploadVersion({ onOk }: UploadVersionProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({ ...prev, zipFilePath: String(file.fileId ?? '') }));
    onOk();
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const response = await versionApi.upload({ ...formData, ...values });
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk();
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({
      ...appInfo,
      versionLabel: `zip_${dayjs().format('YYYY-MM-DD HH:mm:ss')}`,
    });
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title="上传版本"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="orange" style={{ marginLeft: 5 }}>
        上传版本
      </Button>
      <Form
        ref={formRef}
        items={settingItems.uploadVersionItems({
          applicationId: appInfo.applicationId,
          uploadOk,
        })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
