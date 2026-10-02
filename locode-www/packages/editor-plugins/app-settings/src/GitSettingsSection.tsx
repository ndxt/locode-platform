import React from 'react';
import { Alert, App, Button, Form, Input, Select, Space, Spin, Switch, Tag } from 'antd';
import { GitBranch, RefreshCw, Save } from 'lucide-react';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { APP_SETTINGS_GIT_COMMAND_IDS } from './settings-workbench-commands';

type GitSettingsValues = {
  enabled: boolean;
  repositoryUrl: string;
  developmentBranch: string;
  releaseBranch: string;
  tagPrefix: string;
  authorName: string;
  authorEmail: string;
  credentialAction: 'KEEP' | 'REPLACE' | 'CLEAR';
  token: string;
};

type GitConfiguration = Omit<GitSettingsValues, 'credentialAction' | 'token'> & {
  configRevision: string;
  hasCredential: boolean;
  projectIdentity: string;
};

type ConnectionDiagnostics = {
  configRevision: string;
  repositoryUrl: string;
  readStatus: 'VERIFIED' | 'FAILED' | 'NOT_CONFIGURED';
  writeStatus: 'NOT_VERIFIED';
  branchCount: number;
  developmentBranchExists: boolean;
  releaseBranchExists: boolean;
  emptyRepository: boolean;
  diagnosticMessage: string;
};

const EMPTY_VALUES: GitSettingsValues = {
  enabled: false,
  repositoryUrl: '',
  developmentBranch: '',
  releaseBranch: '',
  tagPrefix: '',
  authorName: '',
  authorEmail: '',
  credentialAction: 'KEEP',
  token: '',
};

function readRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Git 配置响应无效，请重新读取');
  }
  return value as Record<string, unknown>;
}

function readString(record: Record<string, unknown>, key: string): string {
  if (typeof record[key] !== 'string') {
    throw new Error('Git 配置响应缺少必要字段，请重新读取');
  }
  return record[key];
}

function readRevision(record: Record<string, unknown>): string {
  const revision = readString(record, 'configRevision');
  if (!/^\d+$/.test(revision)) throw new Error('Git 配置修订无效，请重新读取');
  return revision;
}

function readConfiguration(value: unknown): GitConfiguration {
  const record = readRecord(value);
  if (
    record.configVersion !== 2 ||
    record.authType !== 'TOKEN' ||
    typeof record.enabled !== 'boolean' ||
    typeof record.hasCredential !== 'boolean'
  ) {
    throw new Error('Git 配置响应无效，请重新读取');
  }
  // Only public fields enter UI state. Credentials are never read into the form.
  return {
    configRevision: readRevision(record),
    projectIdentity: readString(record, 'projectIdentity'),
    enabled: record.enabled,
    hasCredential: record.hasCredential,
    repositoryUrl: readString(record, 'repositoryUrl'),
    developmentBranch: readString(record, 'developmentBranch'),
    releaseBranch: readString(record, 'releaseBranch'),
    tagPrefix: readString(record, 'tagPrefix'),
    authorName: readString(record, 'authorName'),
    authorEmail: readString(record, 'authorEmail'),
  };
}

function readDiagnostics(value: unknown, expected: GitConfiguration): ConnectionDiagnostics {
  const record = readRecord(value);
  if (
    !['VERIFIED', 'FAILED', 'NOT_CONFIGURED'].includes(String(record.readStatus)) ||
    record.writeStatus !== 'NOT_VERIFIED' ||
    readRevision(record) !== expected.configRevision ||
    readString(record, 'repositoryUrl') !== expected.repositoryUrl ||
    typeof record.branchCount !== 'number' ||
    !Number.isSafeInteger(record.branchCount) ||
    record.branchCount < 0 ||
    typeof record.developmentBranchExists !== 'boolean' ||
    typeof record.releaseBranchExists !== 'boolean' ||
    typeof record.emptyRepository !== 'boolean'
  ) {
    throw new Error('连接结果与当前配置不一致，请重新读取后检测');
  }
  return {
    configRevision: expected.configRevision,
    repositoryUrl: expected.repositoryUrl,
    readStatus: record.readStatus as ConnectionDiagnostics['readStatus'],
    writeStatus: 'NOT_VERIFIED',
    branchCount: record.branchCount,
    developmentBranchExists: record.developmentBranchExists,
    releaseBranchExists: record.releaseBranchExists,
    emptyRepository: record.emptyRepository,
    diagnosticMessage: typeof record.diagnosticMessage === 'string' ? record.diagnosticMessage : '',
  };
}

function validateRepositoryUrl(value: string, enabled: boolean): void {
  if (!value.trim() && !enabled) return;
  try {
    const url = new URL(value.trim());
    if (
      ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    ) {
      return;
    }
  } catch {
    // Show the same safe validation message for every unsupported URL.
  }
  throw new Error('请输入 HTTP/HTTPS clone URL，不包含凭据、查询参数或片段');
}

export function GitSettingsSection({
  applicationId,
  pluginContext,
}: {
  applicationId: string;
  pluginContext: PluginContext;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<GitSettingsValues>();
  const commands = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const [configuration, setConfiguration] = React.useState<GitConfiguration | null>(null);
  const [diagnostics, setDiagnostics] = React.useState<ConnectionDiagnostics | null>(null);
  const [loadError, setLoadError] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [dirty, setDirty] = React.useState(false);
  const active = React.useRef(true);
  const loadSequence = React.useRef(0);
  const enabled = Form.useWatch('enabled', form) ?? false;
  const credentialAction = Form.useWatch('credentialAction', form) ?? 'KEEP';
  const working = loading || saving || testing;

  const execute = React.useCallback(
    async (commandId: string, payload: Record<string, unknown>): Promise<unknown> => {
      if (!commands.canExecute()) throw new Error('宿主命令不可用');
      return await commands.execute(commandId, payload);
    },
    [commands],
  );

  const loadConfiguration = React.useCallback(async (): Promise<boolean> => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setLoadError('');
    setConfiguration(null);
    setDiagnostics(null);
    form.setFieldsValue(EMPTY_VALUES);
    try {
      const result = readConfiguration(
        await execute(APP_SETTINGS_GIT_COMMAND_IDS.readConfig, { applicationId }),
      );
      if (!active.current || sequence !== loadSequence.current) return false;
      setConfiguration(result);
      form.setFieldsValue({ ...result, credentialAction: 'KEEP', token: '' });
      setDirty(false);
      return true;
    } catch (error) {
      if (active.current && sequence === loadSequence.current) {
        setLoadError(error instanceof Error ? error.message : 'Git 配置读取失败');
      }
      return false;
    } finally {
      if (active.current && sequence === loadSequence.current) setLoading(false);
    }
  }, [applicationId, execute, form]);

  React.useEffect(() => {
    active.current = true;
    void loadConfiguration();
    return () => {
      active.current = false;
      loadSequence.current += 1;
      form.setFieldValue('token', '');
    };
  }, [form, loadConfiguration]);

  const saveConfiguration = async () => {
    if (!configuration || working) return;
    let attempted = false;
    try {
      const values = await form.validateFields();
      validateRepositoryUrl(values.repositoryUrl, values.enabled);
      const hasCredential =
        values.credentialAction === 'REPLACE' ||
        (values.credentialAction === 'KEEP' && configuration.hasCredential);
      if (values.enabled && !hasCredential) {
        throw new Error('启用 Git 需要 Token；删除凭据时请同时关闭 Git');
      }
      setSaving(true);
      setDiagnostics(null);
      attempted = true;
      await execute(APP_SETTINGS_GIT_COMMAND_IDS.saveConfig, {
        applicationId,
        expectedConfigRevision: configuration.configRevision,
        enabled: values.enabled,
        repositoryUrl: values.repositoryUrl.trim(),
        developmentBranch: values.developmentBranch.trim(),
        releaseBranch: values.releaseBranch.trim(),
        tagPrefix: values.tagPrefix.trim(),
        authorName: values.authorName.trim(),
        authorEmail: values.authorEmail.trim(),
        credentialAction: values.credentialAction,
        ...(values.credentialAction === 'REPLACE' ? { token: values.token.trim() } : {}),
      });
      if (!active.current) return;
      const reread = await loadConfiguration();
      if (!active.current) return;
      if (reread) void message.success('Git 配置已保存');
      else void message.warning('Git 配置已保存，重新读取失败，请重试读取');
    } catch (error) {
      if (active.current && error instanceof Error) void message.error(error.message);
    } finally {
      if (active.current) {
        if (attempted) form.setFieldValue('token', '');
        setSaving(false);
      }
    }
  };

  const testConnection = async () => {
    if (!configuration || dirty || working) return;
    setTesting(true);
    setDiagnostics(null);
    try {
      const result = readDiagnostics(
        await execute(APP_SETTINGS_GIT_COMMAND_IDS.testConnection, { applicationId }),
        configuration,
      );
      if (active.current) setDiagnostics(result);
    } catch (error) {
      if (active.current && error instanceof Error) void message.error(error.message);
    } finally {
      if (active.current) setTesting(false);
    }
  };

  return (
    <section className="settings-basic-section settings-git-section" aria-label="Git 配置">
      <div className="settings-basic-form__header">
        <h3 className="settings-section-title">
          <GitBranch size={18} />
          <span>Git 配置</span>
        </h3>
        <Button
          aria-label="重新读取 Git 配置"
          icon={<RefreshCw size={14} />}
          disabled={working}
          onClick={() => void loadConfiguration()}
        >
          重新读取
        </Button>
      </div>
      {loadError ? <Alert type="error" showIcon title={loadError} /> : null}
      {loading ? <Spin aria-label="读取 Git 配置" /> : null}
      {configuration ? (
        <Space wrap className="settings-git-status">
          <Tag color={configuration.enabled ? 'green' : 'default'}>
            {configuration.enabled ? 'Git 已启用' : 'Git 未启用'}
          </Tag>
          <Tag>{configuration.hasCredential ? 'Token 已配置' : 'Token 未配置'}</Tag>
          <span>HTTP/HTTPS · Token</span>
          <span>项目标识：{configuration.projectIdentity}</span>
        </Space>
      ) : null}
      <Form
        form={form}
        className="settings-git-form"
        autoComplete="off"
        initialValues={EMPTY_VALUES}
        disabled={working || !configuration}
        labelCol={{ span: 6 }}
        wrapperCol={{ flex: 'auto' }}
        onValuesChange={() => {
          setDirty(true);
          setDiagnostics(null);
        }}
      >
        <div className="settings-basic-fields settings-basic-fields--2-col">
          <Form.Item label="启用 Git" name="enabled" valuePropName="checked">
            <Switch aria-label="启用 Git" />
          </Form.Item>
          <Form.Item
            label="仓库地址"
            name="repositoryUrl"
            rules={[
              {
                validator: (_, value: string) => {
                  try {
                    validateRepositoryUrl(value ?? '', enabled);
                    return Promise.resolve();
                  } catch (error) {
                    return Promise.reject(error);
                  }
                },
              },
            ]}
          >
            <Input aria-label="Git 仓库地址" placeholder="从 Git 服务复制 HTTP/HTTPS clone URL" />
          </Form.Item>
          <Form.Item label="开发分支" name="developmentBranch">
            <Input aria-label="Git 开发分支" />
          </Form.Item>
          <Form.Item label="发布分支" name="releaseBranch">
            <Input aria-label="Git 发布分支" />
          </Form.Item>
          <Form.Item label="Tag 前缀" name="tagPrefix">
            <Input aria-label="Git Tag 前缀" />
          </Form.Item>
          <Form.Item label="提交者" name="authorName">
            <Input aria-label="Git 提交者" />
          </Form.Item>
          <Form.Item label="提交邮箱" name="authorEmail">
            <Input aria-label="Git 提交邮箱" />
          </Form.Item>
          <Form.Item label="凭据操作" name="credentialAction">
            <Select
              aria-label="Git 凭据操作"
              options={[
                { value: 'KEEP', label: '保留现有 Token' },
                { value: 'REPLACE', label: '设置/替换 Token' },
                { value: 'CLEAR', label: '删除 Token' },
              ]}
              onChange={() => form.setFieldValue('token', '')}
            />
          </Form.Item>
          <Form.Item
            label="新 Token"
            name="token"
            hidden={credentialAction !== 'REPLACE'}
            rules={[
              {
                validator: (_, value: string) =>
                  credentialAction !== 'REPLACE' || value?.trim()
                    ? Promise.resolve()
                    : Promise.reject(new Error('请输入新 Token')),
              },
            ]}
          >
            <Input.Password aria-label="Git 新 Token" autoComplete="new-password" />
          </Form.Item>
        </div>
        <Space wrap>
          <Button
            type="primary"
            aria-label="保存 Git 配置"
            icon={<Save size={14} />}
            loading={saving}
            onClick={() => void saveConfiguration()}
          >
            保存 Git 配置
          </Button>
          <Button
            aria-label="检测 Git 连接"
            loading={testing}
            disabled={
              working || dirty || !configuration?.repositoryUrl || !configuration.hasCredential
            }
            onClick={() => void testConnection()}
          >
            检测已保存连接
          </Button>
          {dirty ? <span>有未保存修改，请先保存 Git 配置。</span> : null}
        </Space>
      </Form>
      {diagnostics ? (
        <Alert
          className="settings-git-diagnostics"
          type={diagnostics.readStatus === 'VERIFIED' ? 'success' : 'warning'}
          showIcon
          title={
            diagnostics.readStatus === 'VERIFIED'
              ? '仓库可读取'
              : diagnostics.readStatus === 'FAILED'
                ? '仓库读取失败'
                : '仓库尚未配置'
          }
          description={
            <div>
              {diagnostics.diagnosticMessage ? <div>{diagnostics.diagnosticMessage}</div> : null}
              {diagnostics.readStatus === 'VERIFIED' ? (
                <div>
                  {diagnostics.emptyRepository
                    ? '空仓库'
                    : `已读取 ${diagnostics.branchCount} 个分支`}
                  ； 开发分支{diagnostics.developmentBranchExists ? '已存在' : '尚不存在'}；
                  发布分支{diagnostics.releaseBranchExists ? '已存在' : '尚不存在'}。
                </div>
              ) : null}
              <div>写权限未验证；首次受控保存时确认。</div>
            </div>
          }
        />
      ) : (
        <p className="settings-git-hint">连接检测只读取仓库，写权限将在首次受控保存时验证。</p>
      )}
    </section>
  );
}
