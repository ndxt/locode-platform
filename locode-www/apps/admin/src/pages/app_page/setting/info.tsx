import { CopyOutlined } from '@ant-design/icons';
import { Button, Switch, Tooltip, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { appApi } from '@/api';
import { Form, type FormRef } from '@/components';
import { useStore } from '@/store';
import { settingInfoItems } from '../form_items';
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

type SetupState = typeof defaultSetup;
type BaseDataState = Record<string, unknown>;

const baseFieldKeys = ['applicationId', 'logoFileId', 'appName', 'applicationDesc', 'topUnit'] as const;
const setupFieldKeys = Object.keys(defaultSetup) as Array<keyof SetupState>;

function parseObjectField(value: unknown): Record<string, unknown> {
  if (typeof value === 'string' && value) {
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (value && typeof value === 'object') {
    return value as Record<string, unknown>;
  }
  return {};
}

function normalizeBaseData(source: Record<string, unknown>): BaseDataState {
  const rawBaseData = parseObjectField(source.appSetUp ?? source.appSetup);
  return {
    applicationId: source.applicationId ?? rawBaseData.applicationId ?? '',
    logoFileId: source.logoFileId ?? rawBaseData.logoFileId ?? '',
    appName: source.appName ?? rawBaseData.appName ?? '',
    applicationDesc: source.applicationDesc ?? rawBaseData.applicationDesc ?? '',
    topUnit: source.topUnit ?? rawBaseData.topUnit ?? '',
  };
}

function normalizeSetup(source: Record<string, unknown>): SetupState {
  const parsedSetup = parseObjectField(source.gitConfig ?? source.appSetUp ?? source.appSetup ?? source.setup);
  return {
    ...defaultSetup,
    logLevel: String(parsedSetup.logLevel ?? defaultSetup.logLevel),
    loginPage: String(parsedSetup.loginPage ?? defaultSetup.loginPage),
    i18n: String(parsedSetup.i18n ?? defaultSetup.i18n),
    useCss: Boolean(parsedSetup.useCss ?? defaultSetup.useCss),
    cssCode: String(parsedSetup.cssCode ?? defaultSetup.cssCode),
    useJs: Boolean(parsedSetup.useJs ?? defaultSetup.useJs),
    jsCode: String(parsedSetup.jsCode ?? defaultSetup.jsCode),
    useRoute: Boolean(parsedSetup.useRoute ?? defaultSetup.useRoute),
    routeCode: String(parsedSetup.routeCode ?? defaultSetup.routeCode),
  };
}

export default function InfoPanel() {
  const formRef = useRef<FormRef>(null);
  const { applicationId = '' } = useParams();
  const appInfo = useStore((state) => state.appInfo);
  const reloadApp = useStore((state) => state.reloadApp);
  const [baseData, setBaseData] = useState<BaseDataState>({});
  const [setup, setSetup] = useState<SetupState>(defaultSetup);
  const [loading, setLoading] = useState(false);

  const formData: Record<string, unknown> = { ...baseData, ...setup };

  const save = async (): Promise<void> => {
    await formRef.current?.validate();
    setLoading(true);
    const payload = {
      ...baseData,
      applicationId: baseData.applicationId ?? applicationId,
      appSetUp: baseData,
      gitConfig: setup,
    };
    const response = await appApi.set(payload);
    const result = response?.data as { code?: number; message?: string } | undefined;
    if (result?.code === 0) {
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
    setBaseData(normalizeBaseData(appInfo));
    setSetup(normalizeSetup(appInfo));
  }, [appInfo]);

  const uploadOk = (file: Record<string, unknown>): void => {
    setBaseData((prev) => ({ ...prev, logoFileId: String(file.fileId ?? '') }));
  };

  const handleFormChange = (nextData: Record<string, unknown>): void => {
    const nextBaseData = baseFieldKeys.reduce<BaseDataState>((accumulator, key) => {
      if (key in nextData) {
        accumulator[key] = nextData[key];
      }
      return accumulator;
    }, {});
    const nextSetup = setupFieldKeys.reduce<Partial<SetupState>>((accumulator, key) => {
      if (key in nextData) {
        accumulator[key] = nextData[key] as never;
      }
      return accumulator;
    }, {});
    setBaseData(nextBaseData);
    setSetup((prev) => ({ ...prev, ...nextSetup }));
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
          className="inline_form"
          items={settingInfoItems(uploadOk, String(baseData.applicationId ?? applicationId))}
          data={formData}
          disabled={loading}
          labelCol={{ span: 6 }}
          onChange={handleFormChange}
        >
          <div key="applicationId" className="copy">
            {String(baseData.applicationId ?? applicationId)}
            <CopyOutlined className="blue" style={{ marginLeft: 10 }} onClick={copyId} />
          </div>
          <CodeSwitch
            key="useCss"
            title="全局样式"
            language="css"
            checked={setup.useCss}
            value={setup.cssCode}
            onChange={(value) => setSetup((prev) => ({ ...prev, useCss: value }))}
            onOk={(value) => setSetup((prev) => ({ ...prev, cssCode: value }))}
          />
          <CodeSwitch
            key="useJs"
            title="JS脚本"
            language="typescript"
            checked={setup.useJs}
            value={setup.jsCode}
            onChange={(value) => setSetup((prev) => ({ ...prev, useJs: value }))}
            onOk={(value) => setSetup((prev) => ({ ...prev, jsCode: value }))}
          />
          <CodeSwitch
            key="useRoute"
            title="路由脚本"
            language="typescript"
            checked={setup.useRoute}
            value={setup.routeCode}
            onChange={(value) => setSetup((prev) => ({ ...prev, useRoute: value }))}
            onOk={(value) => setSetup((prev) => ({ ...prev, routeCode: value }))}
          />
        </Form>
      </div>
      <div className="operate">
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



