import { CopyOutlined } from '@ant-design/icons';
import { Button, Switch, Tooltip, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { appApi } from '@/api';
import { Form, type FormRef } from '@/components';
import { useStore } from '@/store';
import { settingInfoItems, settingSetupItems } from '../form_items';
import ExportApp from './operation/ExportApp';
import ImportApp from './operation/ImportApp';
import RemoveApp from './operation/RemoveApp';
import SetCode from './operation/SetCode';
import type { CodeSwitchProps } from '../types';

const defaultSetup = {
  logLevel: '0',
  loginPage: '',
  i18n: 'zh_CN',
  useCss: false,
  cssCode: '',
  useJs: false,
  jsCode: '',
  useRoute: false,
  routeCode: '',
};

function normalizeSetup(source: Record<string, unknown>) {
  const rawSetup = source.appSetUp ?? source.appSetup ?? source.setup ?? {};
  let parsedSetup: Record<string, unknown> = {};
  if (typeof rawSetup === 'string' && rawSetup) {
    try {
      parsedSetup = JSON.parse(rawSetup) as Record<string, unknown>;
    } catch {
      parsedSetup = {};
    }
  } else if (rawSetup && typeof rawSetup === 'object') {
    parsedSetup = rawSetup as Record<string, unknown>;
  }

  return {
    ...defaultSetup,
    ...parsedSetup,
    applicationId: source.applicationId,
    logLevel: source.logLevel ?? parsedSetup.logLevel ?? defaultSetup.logLevel,
    loginPage: source.loginPage ?? parsedSetup.loginPage ?? defaultSetup.loginPage,
    i18n: source.i18n ?? parsedSetup.i18n ?? defaultSetup.i18n,
    useCss: source.useCss ?? parsedSetup.useCss ?? defaultSetup.useCss,
    cssCode: source.cssCode ?? parsedSetup.cssCode ?? defaultSetup.cssCode,
    useJs: source.useJs ?? parsedSetup.useJs ?? defaultSetup.useJs,
    jsCode: source.jsCode ?? parsedSetup.jsCode ?? defaultSetup.jsCode,
    useRoute: source.useRoute ?? parsedSetup.useRoute ?? defaultSetup.useRoute,
    routeCode: source.routeCode ?? parsedSetup.routeCode ?? defaultSetup.routeCode,
  };
}

export default function InfoPanel() {
  const formRef = useRef<FormRef>(null);
  const { applicationId = '' } = useParams();
  const appInfo = useStore((state) => state.appInfo);
  const reloadApp = useStore((state) => state.reloadApp);
  const [baseData, setBaseData] = useState<Record<string, unknown>>({});
  const [setup, setSetup] = useState<Record<string, unknown>>(defaultSetup);
  const [loading, setLoading] = useState(false);

  const save = async (): Promise<void> => {
    await formRef.current?.validate();
    setLoading(true);
    const [baseResponse, setupResponse] = await Promise.all([
      appApi.set(baseData),
      appApi.config({ ...setup, applicationId: baseData.applicationId ?? applicationId }),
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
    setSetup(normalizeSetup(appInfo));
  }, [appInfo]);

  const uploadOk = (file: Record<string, unknown>): void => {
    setBaseData((prev) => ({ ...prev, logoFileId: String(file.fileId ?? '') }));
  };

  return (
    <>
      <div className="save">
        <Button className="blue" loading={loading} onClick={() => void save()}>
          保存
        </Button>
      </div>
      <div className="info_form">
        <Form
          ref={formRef}
          items={settingInfoItems(uploadOk)}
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
          items={settingSetupItems()}
          data={setup}
          disabled={loading}
          labelCol={{ span: 6 }}
          onChange={setSetup}
        >
          <CodeSwitch
            key="useCss"
            title="全局样式"
            language="css"
            value={String(setup.cssCode ?? '')}
            onOk={(value) => setSetup((prev) => ({ ...prev, cssCode: value }))}
          />
          <CodeSwitch
            key="useJs"
            title="JS脚本"
            language="typescript"
            value={String(setup.jsCode ?? '')}
            onOk={(value) => setSetup((prev) => ({ ...prev, jsCode: value }))}
          />
          <CodeSwitch
            key="useRoute"
            title="路由脚本"
            language="typescript"
            value={String(setup.routeCode ?? '')}
            onOk={(value) => setSetup((prev) => ({ ...prev, routeCode: value }))}
          />
        </Form>
      </div>
      <div className="operate">
        {/* <ExportApp />
        <ImportApp /> */}
        <RemoveApp />
      </div>
    </>
  );
}

function CodeSwitch({ checked, title, value, language, onChange, onOk }: CodeSwitchProps) {
  return (
    <div style={{ display: 'flex' }}>
      <Switch checked={!!checked} onChange={(nextChecked) => onChange?.(nextChecked)} />
      <Tooltip title={checked ? '编辑脚本' : '启用后可编辑'}>
        <span style={{ marginLeft: 10 }}>
          <SetCode
            use={!!checked}
            title={title}
            language={language}
            value={value ?? ''}
            onOk={onOk}
          />
        </span>
      </Tooltip>
    </div>
  );
}
