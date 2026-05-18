import { Button, message } from 'antd';
import dayjs from 'dayjs';
import type { ConfigType } from 'dayjs';
import { useRef, useState } from 'react';
import { powerApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setUserRoleItems } from '../form_items';
import type { SetUserRoleProps } from '../types';

export default function SetUserRole({ user, onOk }: SetUserRoleProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({ topUnit });
  const disabledDate = (current: unknown): boolean =>
    !!current && dayjs(current as ConfigType).isBefore(dayjs().startOf('day'));

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const date = (values.date ?? formData.date ?? []) as ConfigType[];
      const [obtainDate, secedeDate] = date;
      const response = await powerApi.addUserRole({
        ...formData,
        ...values,
        topUnit,
        obtainDate: obtainDate ? dayjs(obtainDate).format('YYYY-MM-DD') : '',
        secedeDate: secedeDate ? dayjs(secedeDate).format('YYYY-MM-DD') : '',
      });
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

  const afterOpen = (read: () => void): void => {
    setFormData({ topUnit, userCode: user.userCode, userName: user.userName });
    read();
  };

  const handleClose = (): void => {
    setLoading(false);
    formRef.current?.reset();
  };

  return (
    <Modal
      title="新建用户角色"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={setUserRoleItems({ disabledDate })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
