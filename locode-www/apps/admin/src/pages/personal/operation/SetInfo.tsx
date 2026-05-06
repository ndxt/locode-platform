import { Button, message } from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { personalApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { setInfoItems } from '../form_items';
import type { PersonalRow, PersonalUserProps } from '../types';

export default function SetInfo({ userInfo, onOk }: PersonalUserProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<PersonalRow>({});

  const disabledDate = (current: unknown): boolean =>
    !!current && dayjs(current as string | number | Date).isAfter(dayjs().endOf('day'));

  const submit = async (): Promise<boolean> => {
    try {
      const values = (await formRef.current?.validate()) ?? {};
      const nextData = { ...formData, ...values };
      setLoading(true);

      const response = await personalApi.updateSelf({
        userCode: userInfo.userCode,
        userName: nextData.userName,
        userSex: nextData.userSex,
        userDesc: nextData.userDesc,
        avatarImage: userInfo.avatarImage,
        userBirthday: nextData.userBirthday
          ? dayjs(nextData.userBirthday as string | number | Date).format('YYYY-MM-DD')
          : undefined,
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('保存成功');
        onOk?.();
        return true;
      }
      message.error(payload?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({
      ...userInfo,
      userBirthday: userInfo.userBirthday
        ? dayjs(userInfo.userBirthday as string | number | Date)
        : undefined,
    });
    read();
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      title="修改基本信息"
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="icon" size="small" style={{ marginLeft: 30 }}>
        修改基本信息
      </Button>
      <Form
        ref={formRef}
        className="inline_form"
        items={setInfoItems({ disabledDate })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      />
    </Modal>
  );
}

