import { ImportOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { versionApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { settingItems } from '../../form_items';
import type { ImportAppProps } from '../../types';

export default function ImportApp({ onOk }: ImportAppProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({ ...prev, zipFilePath: String(file.fileId ?? '') }));
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await versionApi.upload(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('导入成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '导入失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData({
      applicationId: appInfo.applicationId,
      appName: appInfo.appName,
      versionLabel: '',
      zipFilePath: '',
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="导入应用"
      width={750}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Button key="trigger" type="primary" className="edit" icon={<ImportOutlined />}>
        导入应用
      </Button>
      <Form
        ref={formRef}
        items={settingItems.importAppItems({
          applicationId: appInfo.applicationId,
          uploadOk,
        })}
        data={formData}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
