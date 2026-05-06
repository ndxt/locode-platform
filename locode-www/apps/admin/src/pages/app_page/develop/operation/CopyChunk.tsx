import { CopyOutlined } from '@ant-design/icons';
import { Tooltip, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { ddeApi, flowDefineApi, pageApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { copyChunkItems } from '../../form_items';
import type { CopyChunkProps } from '../../types';

export default function CopyChunk({ type, row, onOk }: CopyChunkProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const mode = useMemo(() => {
    if (type === 'page') {
      return {
        items: { code: 'pageId', name: 'pageName', title: '页面' },
        get: pageApi.get,
        copy: pageApi.add,
      };
    }
    if (type === 'flow') {
      return {
        items: { code: 'flowCode', name: 'flowName', title: '流程' },
        get: flowDefineApi.get,
        copy: flowDefineApi.copy,
      };
    }
    return {
      items: { code: 'optApiId', name: 'optName', title: '接口' },
      get: ddeApi.get,
      copy: ddeApi.add,
    };
  }, [type]);

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values };
      delete payload[mode.items.code];
      const response = await mode.copy(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('复制成功');
        onOk();
        return true;
      }
      message.error(result?.message || '复制失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    const id = row[mode.items.code];
    if (id) {
      const response = await mode.get(String(id));
      const payload = response?.data as
        | { code?: number; data?: Record<string, unknown> }
        | undefined;
      if (payload?.code === 0 && payload.data) {
        setFormData({
          ...payload.data,
          [mode.items.name]: `${String(payload.data[mode.items.name] ?? '')}-副本`,
        });
      }
    }
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`复制${mode.items.title}`}
      width={450}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Tooltip key="trigger" title="复制">
        <CopyOutlined className="orange" />
      </Tooltip>
      <Form
        ref={formRef}
        items={copyChunkItems(mode.items)}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
