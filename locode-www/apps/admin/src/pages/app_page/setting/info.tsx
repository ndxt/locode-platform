import { CopyOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { appApi } from '@/api';
import { Form } from '@/components';
import { useStore } from '@/store';
import { settingInfoItems, settingSetupItems } from '../form_items';
import ExportApp from './operation/ExportApp';
import ImportApp from './operation/ImportApp';
import RemoveApp from './operation/RemoveApp';

export default function InfoPanel() {
  const { applicationId = '' } = useParams();
  const appInfo = useStore((state) => state.appInfo);
  const reloadApp = useStore((state) => state.reloadApp);
  const [baseData, setBaseData] = useState<Record<string, unknown>>({});
  const [setup, setSetup] = useState<Record<string, unknown>>({
    logLevel: '0',
    loginPage: '',
    i18n: 'zh_CN',
  });
  const [loading, setLoading] = useState(false);

  const save = async (): Promise<void> => {
    setLoading(true);
    const [baseResponse, setupResponse] = await Promise.all([
      appApi.set(baseData),
      appApi.config({ ...setup, applicationId }),
    ]);
    const basePayload = baseResponse?.data as { code?: number; message?: string } | undefined;
    const setupPayload = setupResponse?.data as { code?: number; message?: string } | undefined;
    if (basePayload?.code === 0 && setupPayload?.code === 0) {
      message.success('保存成功');
      await reloadApp(applicationId);
    }
    setLoading(false);
  };

  const copyId = (): void => {
    void navigator.clipboard?.writeText(String(baseData.applicationId ?? applicationId));
    message.success('已复制');
  };

  useEffect(() => {
    setBaseData({ ...appInfo });
  }, [appInfo]);

  return (
    <>
      <div className="save">
        <Button className="blue" loading={loading} onClick={() => void save()}>
          保存
        </Button>
      </div>
      <div className="info_form">
        <Form
          items={settingInfoItems}
          data={baseData}
          disabled={loading}
          labelCol={{ span: 3 }}
          onChange={setBaseData}
        >
          <div key="applicationId" className="copy">
            {String(baseData.applicationId ?? applicationId)}
            <CopyOutlined className="blue" style={{ marginLeft: 10 }} onClick={copyId} />
          </div>
        </Form>
        <Form
          items={settingSetupItems}
          data={setup}
          disabled={loading}
          labelCol={{ span: 6 }}
          onChange={setSetup}
        />
      </div>
      <div className="operate">
        <ExportApp />
        <ImportApp />
        <RemoveApp />
      </div>
    </>
  );
}
