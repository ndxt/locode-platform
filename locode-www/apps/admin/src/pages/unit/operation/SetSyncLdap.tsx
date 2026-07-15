import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { userDirectoryApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setSyncLdapItems } from '../form_items';
import type { SetSyncLdapProps } from '../types';

export default function SetSyncLdap({ topUnit, row, onOk }: SetSyncLdapProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const beforeOpen = (): boolean => {
    if (row) {
      const next = { ...row };
      if (next.extProps && typeof next.extProps === 'object') {
        next.extProps = JSON.stringify(next.extProps, null, 2);
      }
      setFormData(next);
    } else {
      setFormData({ topUnit, directoryType: 'LDAP', canLogin: true });
    }
    return true;
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload: Record<string, unknown> = { ...formData, ...values, topUnit };
      if (typeof payload.extProps === 'string' && payload.extProps.trim()) {
        try {
          payload.extProps = JSON.parse(payload.extProps);
        } catch {
          message.error('扩展参数必须为合法 JSON');
          return false;
        }
      }

      const response = row
        ? await userDirectoryApi.set(payload)
        : await userDirectoryApi.add(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk?.();
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleClose = async (): Promise<void> => {
    setLoading(false);
    formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}同步目录`}
      width={700}
      before={beforeOpen}
      submit={submit}
      close={handleClose}
    >
      {row ? (
        <span key="trigger" style={{ marginRight: 8 }}>
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        className="inline_form"
        items={setSyncLdapItems}
        data={formData}
        onChange={setFormData}
        disabled={loading}
        labelCol={{ span: 8 }}
      />
    </Modal>
  );
}
