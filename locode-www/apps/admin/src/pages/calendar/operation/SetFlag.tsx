import { Button, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { calendarApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setFlagItems } from '../form_items';
import type { CalendarFlag, SetFlagProps } from '../types';

export default function SetFlag({ current, options, onOk }: SetFlagProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const [formData, setFormData] = useState<CalendarFlag>({});

  const items = useMemo(() => setFlagItems(options), [options]);

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const response = await calendarApi.add(formData);
    const payload = response?.data as { code?: number; message?: string } | undefined;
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
      title="新增记录"
      width={400}
      after={(read) => {
        setFormData({
          topUnit,
          dayType: [6, 0].includes(current.day()) ? 'D' : 'C',
          workDate: current.format('YYYY-MM-DD'),
        });
        read();
      }}
      close={() => formRef.current?.reset()}
      submit={submit}
    >
      <Button key="trigger" type="link" size="small">
        标记
      </Button>
      <Form
        ref={formRef}
        items={items}
        data={formData}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
