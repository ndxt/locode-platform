import { message } from 'antd';
import { useRef, useState } from 'react';
import { dictApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setUrlItems } from '../form_items';
import type { SetUrlProps } from '../types';

function readResourceType(value: unknown): string {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return String((value as Record<string, unknown>).resourceType ?? '');
  }
  return String(value ?? '');
}

export default function SetUrl({ onOk }: SetUrlProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [urlInfo, setUrlInfo] = useState<Record<string, string>>({});

  const changeType = async (value: unknown): Promise<void> => {
    const catalogCode = readResourceType(value);
    if (!catalogCode) {
      setUrlInfo({});
      setFormData((prev) => ({ ...prev, port: undefined }));
      return;
    }

    setLoading(true);
    try {
      const response = await dictApi.getDetail({ catalogCode });
      const payload = response?.data as
        | { code?: number; data?: Array<{ dataCode?: string; dataValue?: string }> }
        | undefined;
      if (payload?.code === 0) {
        const nextInfo = (payload.data ?? []).reduce<Record<string, string>>((map, item) => {
          if (item.dataCode) map[item.dataCode] = String(item.dataValue ?? '');
          return map;
        }, {});
        setUrlInfo(nextInfo);
        setFormData((prev) => ({ ...prev, port: nextInfo.defaultPort }));
      }
    } finally {
      setLoading(false);
    }
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const pattern = urlInfo.pattern || '%s:%s/%s';
    const url = pattern
      .replace(/%s/, String(formData.address ?? ''))
      .replace(/%s/, String(formData.port ?? ''))
      .replace(/%s/, String(formData.name ?? ''));
    if (!url) {
      message.error('URL生成失败');
      return false;
    }
    onOk?.(url);
    return true;
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal title="配置URL" width={400} submit={submit} close={handleClose}>
      <span key="trigger" className="blue">
        配置URL
      </span>
      <Form
        ref={formRef}
        items={setUrlItems((value) => void changeType(value))}
        data={formData}
        disabled={loading}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
