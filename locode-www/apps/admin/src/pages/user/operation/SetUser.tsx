import { EditOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Input, message } from 'antd';
import { useRef, useState } from 'react';
import { userApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { getRandomString } from '@/utils';
import { addUserItems, setUserItems } from '../form_items';
import type { SetUserProps } from '../types';

export default function SetUser({ row, onOk }: SetUserProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({
    topUnit,
    userStatus: 'T',
  });

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = { ...formData, ...values, topUnit };
      const response = row ? await userApi.update(payload) : await userApi.create(payload);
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

  const afterOpen = async (read: () => void): Promise<void> => {
    if (row?.userCode) {
      const response = await userApi.get({ topUnit, userCode: row.userCode });
      const payload = response?.data as
        | { code?: number; data?: Record<string, unknown> }
        | undefined;
      setFormData(payload?.code === 0 && payload.data ? payload.data : row);
    } else {
      setFormData({ topUnit, userStatus: 'T', newPassword: getRandomString() });
    }
    read();
  };

  const handleClose = (): void => {
  setLoading(false);
  formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}用户`}
      after={afterOpen}
      close={handleClose}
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
        items={row ? setUserItems : addUserItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 8 }}
        onChange={setFormData}
      >
        {!row ? (
          <Input
            key="newPassword"
            suffix={
              <ReloadOutlined
                onClick={() => {
                  const password = getRandomString();
                  formRef.current?.form.setFieldValue('newPassword', password);
                  setFormData((prev) => ({ ...prev, newPassword: password }));
                }}
              />
            }
          />
        ) : null}
      </Form>
    </Modal>
  );
}
