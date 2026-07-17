import { ExclamationCircleOutlined } from '@ant-design/icons';
import { Alert, Button, message } from 'antd';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { appApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { settingItems } from '../../form_items';

export default function RemoveApp() {
  const formRef = useRef<FormRef>(null);
  const navigate = useNavigate();
  const appInfo = useStore((state) => state.appInfo);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      await formRef.current?.validate();
      const response = await appApi.remove(
        String(appInfo.applicationId ?? ''),
        String(formData.appName ?? ''),
      );
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success('删除成功');
        navigate('/application');
        return true;
      }
      message.error(result?.message || '删除失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ appNameConf: appInfo.appName });
    read();
  };

  const handleClose = (): void => {
    setLoading(false);
    formRef.current?.reset();
  };

  return (
    <Modal title="删除应用" width={400} after={afterOpen} close={handleClose} submit={submit}>
      <Button key="trigger" danger>
        删除应用
      </Button>
      <Alert
        showIcon
        title="删除当前应用"
        description="一旦删除应用成功，就无法挽回，请确认是否进行删除操作。"
        type="error"
        icon={<ExclamationCircleOutlined />}
        style={{ marginBottom: 20 }}
      />
      <Form
        ref={formRef}
        items={settingItems.removeAppItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
