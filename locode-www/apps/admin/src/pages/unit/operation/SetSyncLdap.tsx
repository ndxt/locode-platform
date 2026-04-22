import { EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { ldapApi } from '@/api';
import { type FormRef, type ModalRef, Form, Modal } from '@/components';
import { setSyncLdapItems } from '../form_items';
import type { SetSyncLdapProps } from '../types';

export default function SetSyncLdap({ topUnit, row, onOk }: SetSyncLdapProps) {
  const modalRef = useRef<ModalRef>(null);
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const open = async (): Promise<void> => {
    if (row) {
      const next = { ...row };
      if (next.extProps && typeof next.extProps === 'object') {
        next.extProps = JSON.stringify(next.extProps, null, 2);
      }
      setFormData(next);
    } else {
      setFormData({ topUnit, directoryType: 'LDAP', canLogin: true });
    }
    await modalRef.current?.open();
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

      const response = row ? await ldapApi.set(payload) : await ldapApi.add(payload);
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

  return (
    <>
      {row ? (
        <span onClick={() => void open()} style={{ marginRight: 8 }}>
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button  icon={<PlusOutlined />} onClick={() => void open()}>
          新建
        </Button>
      )}

      <Modal
        ref={modalRef}
        title={`${row ? '修改' : '新建'}同步目录`}
        width={760}
        submit={submit}
        close={async () => {
          setLoading(false);
          formRef.current?.reset();
        }}
      >
        <Form ref={formRef} items={setSyncLdapItems} data={formData} onChange={setFormData} disabled={loading} />
      </Modal>
    </>
  );
}


