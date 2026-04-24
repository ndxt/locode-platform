import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { type FormRef, Form, Modal } from '@/components';
import type { PersonalModalProps, PersonalRow } from '../types';

export default function PersonalModal({
  title,
  text = '修改',
  width = 500,
  items,
  api,
  initialData,
  onOk,
}: PersonalModalProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<PersonalRow>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await api(formData);
    const payload = (response as { data?: { code?: number; message?: string } })?.data;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  return (
    <Modal
      title={title}
      width={width}
      after={(read) => {
        setFormData(initialData());
        read();
      }}
      close={() => formRef.current?.reset()}
      submit={submit}
    >
      <Button key="trigger" type="link" size="small">
        {text}
      </Button>
      <Form
        ref={formRef}
        items={items}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
