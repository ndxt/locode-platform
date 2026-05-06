import { Button } from 'antd';
import { useRef, useState } from 'react';
import { type FormRef, Form, Modal } from '@/components';
import { appointTitle, setAppointItems } from '../form_items';
import type { SetAppointProps } from '../types';

export default function SetAppoint({ type, value = [], onOk }: SetAppointProps) {
  const formRef = useRef<FormRef>(null);
  const [formData, setFormData] = useState<Record<string, unknown>>({ value: [] });

  const afterOpen = (read: () => void): void => {
    setFormData({ value: [...value] });
    read();
  };

  const submit = async (): Promise<boolean> => {
    const values = (await formRef.current?.validate()) ?? {};
    const nextValue = Array.isArray(values.value) ? values.value.map(String).filter(Boolean) : [];
    onOk?.({ type, value: nextValue });
    return true;
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`指定（${appointTitle[type]}）权限表达式`}
      width={600}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Button key="trigger" className="blue">
        指定{appointTitle[type]}
      </Button>
      <Form
        ref={formRef}
        items={setAppointItems(type)}
        data={formData}
        labelCol={{ span: 2 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
