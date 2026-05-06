import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ddeScopeApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { developDdeItems } from '../../form_items';
import type { SetDdeScopeProps } from '../../types';

export default function SetDdeScope({ row, onOk }: SetDdeScopeProps) {
  const formRef = useRef<FormRef>(null);
  const [searchParams] = useSearchParams();
  const appInfo = useStore((state) => state.appInfo);
  const moduleId = searchParams.get('moduleId') || '';
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values };
      const response = row ? await ddeScopeApi.set(payload) : await ddeScopeApi.add(payload);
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
    setFormData(row ? { ...row, moduleId } : { moduleId });
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新增'}数据范围`}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green" size="small">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={developDdeItems.setDdeScopeItems(appInfo)}
        data={formData}
        disabled={loading}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
