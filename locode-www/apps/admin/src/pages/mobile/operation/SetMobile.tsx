import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { mobileApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setMobileItems } from '../form_items';
import type { MobileData, SetMobileProps } from '../types';

export default function SetMobile({ applicationId, onOk }: SetMobileProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<MobileData>({
    applicationId,
    apkType: 'Android',
  });

  const submit = async (): Promise<boolean> => {
    try {
      await formRef.current?.validate();
      setLoading(true);
      const response = await mobileApi.add({ ...formData, applicationId });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('保存成功');
        onOk();
        return true;
      }
      message.error(payload?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({ ...prev, apkFileId: String(file.fileId ?? '') }));
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ applicationId, apkType: 'Android' });
    read();
  };

  const handleClose = (): void => {
  setFormData({ applicationId, apkType: 'Android' });
  formRef.current?.reset();
  };

  return (
    <Modal
      title="新建版本"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={setMobileItems(uploadOk)}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}



