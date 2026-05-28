import { Button, message } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { appApi, mobileApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setMobileItems } from '../form_items';
import type { MobileData, SetMobileProps } from '../types';

const defaultForm = (): MobileData => ({
  apkType: 'Android',
  publishDate: dayjs() as unknown as string,
});

export default function SetMobile({ onOk }: SetMobileProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [appOptions, setAppOptions] = useState<Array<Record<string, unknown>>>([]);
  const [formData, setFormData] = useState<MobileData>(defaultForm());

  useEffect(() => {
    const loadApps = async (): Promise<void> => {
      const response = await appApi.list({ topUnit });
      const payload = response?.data as
        | { code?: number; data?: unknown }
        | undefined;
      if (payload?.code === 0) {
        const body = payload.data;
        const list = Array.isArray(body)
          ? body
          : Array.isArray((body as Record<string, unknown>)?.objList)
            ? ((body as Record<string, unknown>).objList as Array<Record<string, unknown>>)
            : [];
        setAppOptions(
          list.map((item: Record<string, unknown>) => ({
            value: item.applicationId,
            label: item.appName,
          })),
        );
      }
    };
    void loadApps();
  }, []);

  const submit = async (): Promise<boolean> => {
    try {
      await formRef.current?.validate();
      setLoading(true);
      const publishDate = dayjs.isDayjs(formData.publishDate)
        ? (formData.publishDate as dayjs.Dayjs).format('YYYY-MM-DD')
        : formData.publishDate;
      const response = await mobileApi.add({ ...formData, topUnit, publishDate });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('保存成功');
        onOk();
        return true;
      }
      message.error(payload?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const uploadOk = (file: Record<string, unknown>): void => {
    setFormData((prev) => ({
      ...prev,
      apkFileId: String(file.fileId ?? ''),
      apkFileName: String(file.fileName ?? ''),
      apkFileSize: Number(file.fileSize ?? 0),
    }));
  };

  const afterOpen = (read: () => void): void => {
    setFormData(defaultForm());
    read();
  };

  const handleClose = (): void => {
    setFormData(defaultForm());
    formRef.current?.reset();
  };

  return (
    <Modal
      title="新建版本"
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
        items={setMobileItems(appOptions, uploadOk, formData)}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
