import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { appApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { pullDispenseItems } from '../form_items';
import type { AppApiPayload, PullDispenseFormData, PullDispenseProps } from '../types';

function readPayload<T>(response: unknown): AppApiPayload<T> {
  return (((response as { data?: AppApiPayload<T> })?.data ?? response) as AppApiPayload<T>) ?? {};
}

export default function PullDispense({
  app,
  resourceType,
  disabledData = [],
  onOk,
}: PullDispenseProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<PullDispenseFormData>({});
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');

  const afterOpen = async (read: () => void): Promise<void> => {
    setFormData({
      applicationId: app.applicationId,
      appName: app.appName,
      resourceType,
    });
    read();
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const response = await appApi.addDispense({
        topUnit,
        applicationId: app.applicationId,
        resourceId: values.resourceId,
        resourceType,
        associationType: 'W',
      });
      const { code, message: msg } = readPayload(response);
      if (code === 0) {
        message.success('引入成功');
        onOk?.();
        return true;
      }
      message.error(msg || '引入失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleClose = (): void => {
  setLoading(false);
  setFormData({});
  formRef.current?.reset();
  };

  return (
    <Modal
      title="引入"
      width={400}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Button key="trigger" className="orange">
        引入
      </Button>
      <Form
        ref={formRef}
        items={pullDispenseItems({ resourceType, disabledOption: disabledData })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}


