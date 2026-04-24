import { Button, Form as AntForm, message, Select } from 'antd';
import { useMemo, useState } from 'react';
import { appApi, dictApi, serviceApi } from '@/api';
import { Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import type { PullDispenseProps, ResourceOption } from '../types';

function readList(response: unknown): Array<Record<string, unknown>> {
  const payload = (response as { data?: { data?: unknown } })?.data;
  const data = payload?.data;
  if (Array.isArray(data)) return data as Array<Record<string, unknown>>;
  if (Array.isArray((data as any)?.objList)) return (data as any).objList;
  return [];
}

export default function PullDispense({
  app,
  resourceType,
  disabledData = [],
  onOk,
}: PullDispenseProps) {
  const [form] = AntForm.useForm();
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<ResourceOption[]>([]);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');

  const title = resourceType === '1' ? '引入资源' : '引入字典';

  const disabledSet = useMemo(() => new Set(disabledData.map(String)), [disabledData]);

  const afterOpen = async (read: () => void): Promise<void> => {
    setLoading(true);
    try {
      const response =
        resourceType === '1'
          ? await serviceApi.list({ topUnit, pageSize: -1 })
          : await dictApi.list({ topUnit, pageSize: -1 });
      const rows = readList(response);
      setOptions(
        rows
          .map((row) => {
            const value = String(
              resourceType === '1' ? (row.serviceId ?? '') : (row.catalogCode ?? ''),
            );
            const label = String(
              resourceType === '1' ? (row.serviceName ?? value) : (row.catalogName ?? value),
            );
            return { value, label, disabled: disabledSet.has(value) };
          })
          .filter((item) => item.value),
      );
    } finally {
      setLoading(false);
      read();
    }
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = await form.validateFields();
      const response = await appApi.addDispense({
        topUnit,
        applicationId: app.applicationId,
        resourceId: values.resourceId,
        resourceType,
        associationType: 'W',
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('引入成功');
        onOk?.();
        return true;
      }
      message.error(payload?.message || '引入失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={title}
      width={420}
      after={afterOpen}
      submit={submit}
      close={() => {
        setLoading(false);
        form.resetFields();
      }}
    >
      <Button key="trigger" className="orange" size="small">
        引入
      </Button>
      <AntForm
        form={form}
        layout="vertical"
        disabled={loading}
        initialValues={{ appName: app.appName }}
      >
        <AntForm.Item label="名称" name="appName">
          <span>{String(app.appName ?? '')}</span>
        </AntForm.Item>
        <AntForm.Item
          label={resourceType === '1' ? '资源' : '字典'}
          name="resourceId"
          rules={[{ required: true }]}
        >
          <Select showSearch optionFilterProp="label" options={options} loading={loading} />
        </AntForm.Item>
      </AntForm>
    </Modal>
  );
}
