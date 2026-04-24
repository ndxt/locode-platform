import { EditOutlined, PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import { Button, Input, Select, Space, message } from 'antd';
import { useRef, useState } from 'react';
import { serviceApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setDatabaseItems } from '../form_items';
import SetUrl from './SetUrl';
import type { DatabaseParam, DatabaseRow, SetDatabaseProps } from '../types';

export default function SetDatabase({ row, onOk }: SetDatabaseProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [formData, setFormData] = useState<DatabaseRow>({ topUnit, extProps: {} });
  const [params, setParams] = useState<DatabaseParam[]>([]);

  const getSubmitData = (): Record<string, unknown> => {
    const extProps: Record<string, string> = {};
    params.forEach((item) => {
      if (item.key) extProps[item.key] = item.value;
    });
    return { ...formData, topUnit, extProps };
  };

  const test = async (): Promise<void> => {
    await formRef.current?.validate();
    const response = await serviceApi.test(getSubmitData());
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '测试成功');
    }
  };

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = row
      ? await serviceApi.set(getSubmitData())
      : await serviceApi.add(getSubmitData());
    const payload = response?.data as
      | { code?: number; data?: DatabaseRow; message?: string }
      | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}资源库`}
      width={700}
      after={async (read) => {
        if (row?.serviceId) {
          const response = await serviceApi.get(String(row.serviceId));
          const payload = response?.data as { code?: number; data?: DatabaseRow } | undefined;
          const detail = payload?.code === 0 && payload.data ? payload.data : row;
          setFormData({ ...detail, topUnit });
          const extProps = (detail.extProps ?? {}) as Record<string, string>;
          setParams(Object.entries(extProps).map(([key, value]) => ({ key, value })));
        } else {
          setFormData({ topUnit, serviceType: 'D', extProps: {} });
          setParams([]);
        }
        read();
      }}
      close={() => formRef.current?.reset()}
      submit={submit}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        className="inline_form"
        items={setDatabaseItems}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      >
        <Space.Compact key="serviceUrl" className="database_modal__url">
          <Input
            value={String(formData.serviceUrl ?? '')}
            onChange={(event) =>
              setFormData((prev) => ({ ...prev, serviceUrl: event.target.value }))
            }
          />
          <SetUrl
            onOk={(url) => {
              setFormData((prev) => ({ ...prev, serviceUrl: url }));
              formRef.current?.form.setFieldValue('serviceUrl', url);
            }}
          />
        </Space.Compact>
      </Form>
      <div className="database_modal__title">
        扩展属性
        <PlusOutlined
          className="green"
          onClick={() => setParams((prev) => [...prev, { key: '', value: '' }])}
        />
      </div>
      {params.map((item, index) => (
        <div className="database_modal__params" key={`${item.key}-${index}`}>
          <Select
            size="small"
            value={item.key || undefined}
            options={[
              { value: 'driverClassName', label: 'driverClassName' },
              { value: 'schema', label: 'schema' },
              { value: 'soapNameSpace', label: 'soapNameSpace' },
            ]}
            onChange={(value) =>
              setParams((prev) =>
                prev.map((next, i) => (i === index ? { ...next, key: String(value ?? '') } : next)),
              )
            }
          />
          <Input
            size="small"
            value={item.value}
            onChange={(event) =>
              setParams((prev) =>
                prev.map((next, i) =>
                  i === index ? { ...next, value: event.target.value } : next,
                ),
              )
            }
          />
          <DeleteOutlined
            className="red"
            onClick={() => setParams((prev) => prev.filter((_, i) => i !== index))}
          />
        </div>
      ))}
      {formData.serviceType === 'D' ? (
        <Space className="database_modal__test">
          <Button className="orange" onClick={() => void test()}>
            链接测试
          </Button>
        </Space>
      ) : null}
    </Modal>
  );
}
