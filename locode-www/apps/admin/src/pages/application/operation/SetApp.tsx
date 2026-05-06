import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { appApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setAppItems } from '../form_items';
import type { SetAppFormData, SetAppProps, UploadOkPayload } from '../types';

export default function SetApp({ onOk }: SetAppProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<SetAppFormData>({});

  const afterOpen = (read: () => void): void => {
    setFormData({ topUnit });
    read();
  };

  const uploadOk = ({ fileId }: UploadOkPayload): void => {
    setFormData((prev) => ({ ...prev, logoFileId: fileId }));
    formRef.current?.form.setFieldValue('logoFileId', fileId);
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const response = await appApi.add({ ...formData, ...values, topUnit });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('保存成功');
        onOk?.();
        return true;
      }
      message.error(payload?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title="新建应用"
      width={400}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={setAppItems(uploadOk)}
        data={formData}
        onChange={setFormData}
        disabled={loading}
        labelCol={{ span: 6 }}
      />
    </Modal>
  );
}
