import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  Empty,
  Form,
  Input,
  Modal,
  Radio,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tag,
} from 'antd';
import type { FormInstance } from 'antd';
import { tenantModelPresets } from '@shenbi/schema';
import { invokeAdminHostAction } from '../admin-host';
import { adminText, useAdminLocale } from '../i18n';
import type { AdminCurrentTenantViewProps, AdminHostInvokeResult } from '../types';

export interface ModelSettingsProvider {
  id?: string;
  provider: string;
  baseUrl: string;
  apiFormat: 'openai' | 'anthropic';
  defaultModel?: string;
  models?: string[] | null;
  modelLabels?: Record<string, string>;
  defaultConfig: boolean;
  apiKeyConfigured: boolean;
}

type TenantModel = ModelSettingsProvider;

interface TenantModelForm extends Omit<TenantModel, 'models' | 'modelLabels' | 'apiKeyConfigured'> {
  apiKey?: string;
  clearKey?: boolean;
}

type DiscoveredModel = { id: string; name?: string };
type CustomModel = { id: string; name: string };
type DiscoveryResult = { models?: DiscoveredModel[]; truncated?: boolean; code?: string };
type ModelCheck = { ok: boolean; error?: string };
const discoveryMessages = {
  LLM_CONFIG_FORBIDDEN: 'tenantModelFetchDenied',
  LLM_UPSTREAM_NOT_ALLOWED: 'tenantModelFetchOrigin',
  LLM_BRIDGE_UNAVAILABLE: 'tenantModelFetchBridge',
  LLM_BRIDGE_NOT_CONFIGURED: 'tenantModelBridgeNotConfigured',
  LLM_DISCOVERY_KEY_ENDPOINT_CHANGED: 'tenantModelFetchNewKey',
  LLM_DISCOVERY_AUTH: 'tenantModelFetchAuth',
  LLM_DISCOVERY_TIMEOUT: 'tenantModelFetchTimeout',
  LLM_DISCOVERY_UNSUPPORTED: 'tenantModelFetchUnsupported',
  LLM_DISCOVERY_FORMAT: 'tenantModelFetchUnsupported',
  LLM_DISCOVERY_RATE_LIMIT: 'tenantModelFetchRateLimit',
  LLM_DISCOVERY_INVALID: 'tenantModelFetchInvalid',
  LLM_DISCOVERY_TOO_LARGE: 'tenantModelFetchTooLarge',
  LLM_DISCOVERY_UNREACHABLE: 'tenantModelFetchUnreachable',
  LLM_DISCOVERY_UNAVAILABLE: 'tenantModelFetchUnavailable',
} as const;
const testMessages = {
  ...discoveryMessages,
  LLM_DISCOVERY_AUTH: 'tenantModelTestAuth',
  LLM_MODEL_CHECK_UNAVAILABLE: 'tenantModelTestUnavailable',
  LLM_MODEL_CHECK_FORMAT: 'tenantModelTestFormat',
} as const;

function setModelForm(form: FormInstance<TenantModelForm>, model?: TenantModel, first = false) {
  form.resetFields();
  form.setFieldsValue({
    provider: model?.provider ?? '',
    baseUrl: model?.baseUrl ?? '',
    apiFormat: model?.apiFormat ?? 'openai',
    defaultModel: model?.defaultModel ?? '',
    defaultConfig: model?.defaultConfig ?? first,
  });
}

function savedModelIds(model?: TenantModel | null): string[] {
  return [...new Set([model?.defaultModel, ...(model?.models ?? [])])].filter((id): id is string =>
    Boolean(id),
  );
}

export type ModelSettingsAction =
  | 'listTenantModels'
  | 'saveTenantModel'
  | 'deleteTenantModel'
  | 'setTenantModelDefault'
  | 'discoverTenantModels'
  | 'testTenantModel';

export interface ModelSettingsAdapter {
  invoke(
    action: ModelSettingsAction,
    params?: Record<string, unknown>,
  ): Promise<AdminHostInvokeResult>;
}

export function AdminTenantModelSettingsView({
  pageModule,
  pluginContext,
  platform,
}: AdminCurrentTenantViewProps & { platform: boolean }) {
  useAdminLocale();
  const invoke = useCallback<ModelSettingsAdapter['invoke']>(
    (action, params) => invokeAdminHostAction(pluginContext, pageModule, action, params),
    [pageModule, pluginContext],
  );
  return <ModelSettingsForm invoke={invoke} scope={platform ? 'platform' : 'tenant'} />;
}

export function ModelSettingsForm({
  invoke,
  scope,
}: ModelSettingsAdapter & { scope: 'tenant' | 'platform' | 'personal' }) {
  const platform = scope === 'platform';
  const personal = scope === 'personal';
  const modelPageSize = personal ? 4 : 8;
  useAdminLocale();
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<TenantModelForm>();
  const [customForm] = Form.useForm<CustomModel>();
  const [models, setModels] = useState<TenantModel[]>([]);
  const [editing, setEditing] = useState<TenantModel | null>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [preset, setPreset] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [discovery, setDiscovery] = useState<{ models: DiscoveredModel[]; truncated: boolean }>();
  const [discoveryError, setDiscoveryError] = useState<string>();
  const [modelQuery, setModelQuery] = useState('');
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [customModels, setCustomModels] = useState<Map<string, string>>(new Map());
  const [customModelOpen, setCustomModelOpen] = useState(false);
  const discoveryGeneration = useRef(0);
  const modelCheckGeneration = useRef(0);
  const [testingModel, setTestingModel] = useState<string>();
  const [modelChecks, setModelChecks] = useState(new Map<string, ModelCheck>());
  const clearKey = Form.useWatch('clearKey', form);
  const modelRows = new Map<string, DiscoveredModel>();
  for (const id of savedModelIds(editing)) modelRows.set(id, { id });
  for (const [id, name] of customModels) modelRows.set(id, { id, name });
  for (const item of discovery?.models ?? []) {
    if (!customModels.has(item.id)) modelRows.set(item.id, item);
  }
  for (const id of selectedModels) {
    if (!modelRows.has(id)) modelRows.set(id, { id });
  }
  const query = modelQuery.trim().toLowerCase();
  const visibleModels = [...modelRows.values()].filter((item) =>
    `${item.id} ${item.name ?? ''}`.toLowerCase().includes(query),
  );

  function setModelChecked(id: string, checked: boolean) {
    if (checked && selectedModels.length >= 32 && !selectedModels.includes(id)) {
      void message.warning(adminText('tenantModelLimit'));
      return false;
    }
    setSelectedModels((previous) =>
      checked ? [...new Set([...previous, id])] : previous.filter((model) => model !== id),
    );
    const current = form.getFieldValue('defaultModel');
    if ((!current && checked) || (current === id && !checked)) {
      form.setFieldValue('defaultModel', checked ? id : '');
    }
    return true;
  }

  function addCustomModel(values: CustomModel) {
    const id = values.id.trim();
    if (!setModelChecked(id, true)) return;
    setCustomModels((previous) => new Map(previous).set(id, values.name.trim()));
    setModelQuery('');
    setCustomModelOpen(false);
  }

  useEffect(() => {
    let active = true;
    void invoke('listTenantModels')
      .then((result) => {
        if (!active) return;
        if (!result.ok) throw new Error(result.reason ?? adminText('tenantModelsLoadFailed'));
        const rows = Array.isArray(result.data) ? result.data : [];
        setModels(rows);
        if (personal && rows.length === 0) {
          setEditing(null);
          setModelForm(form, undefined, true);
        }
      })
      .catch((failure: unknown) => {
        if (active)
          setError(
            failure instanceof Error ? failure.message : adminText('tenantModelsLoadFailed'),
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      discoveryGeneration.current++;
      modelCheckGeneration.current++;
    };
  }, [form, invoke, personal]);

  function edit(model?: TenantModel) {
    resetDiscovery();
    setPreset(null);
    setEditing(model ?? null);
    setSelectedModels(savedModelIds(model));
    setCustomModels(new Map(Object.entries(model?.modelLabels ?? {})));
    setModelForm(form, model, models.length === 0);
  }

  function resetDiscovery() {
    discoveryGeneration.current++;
    modelCheckGeneration.current++;
    setFetching(false);
    setDiscovery(undefined);
    setDiscoveryError(undefined);
    setModelQuery('');
    setTestingModel(undefined);
    setModelChecks(new Map());
  }

  function applyPreset(id: string) {
    setPreset(id);
    const template = tenantModelPresets.find((item) => item.provider === id);
    resetDiscovery();
    setSelectedModels([]);
    setCustomModels(new Map());
    form.setFieldsValue({
      provider: template?.provider ?? '',
      baseUrl: template?.baseUrl ?? '',
      apiFormat: template?.apiFormat ?? 'openai',
      apiKey: '',
      defaultModel: '',
    });
  }

  async function modelRequestTarget() {
    const values = await form
      .validateFields(['provider', 'baseUrl', 'apiFormat'])
      .catch(() => undefined);
    if (!values) return;
    const apiKey = (form.getFieldValue('apiKey') as string | undefined)?.trim();
    const clear = form.getFieldValue('clearKey');
    const useSavedKey = !clear && !apiKey && editing?.apiKeyConfigured;
    return {
      provider: values.provider,
      baseUrl: values.baseUrl.trim(),
      apiFormat: values.apiFormat,
      credential: clear ? 'none' : apiKey ? 'draft' : useSavedKey ? 'stored' : 'none',
      ...(!clear && apiKey ? { apiKey } : {}),
    };
  }

  async function fetchModels() {
    const target = await modelRequestTarget();
    if (!target) return;
    const generation = ++discoveryGeneration.current;
    setDiscoveryError(undefined);
    setFetching(true);
    try {
      const result = await invoke('discoverTenantModels', target);
      if (generation !== discoveryGeneration.current) return;
      const data = result.data as DiscoveryResult | undefined;
      if (!result.ok || !Array.isArray(data?.models)) {
        const code = data?.code as keyof typeof discoveryMessages | undefined;
        const key = code && discoveryMessages[code];
        setDiscoveryError(
          key ? adminText(key) : (personal && result.reason) || adminText('tenantModelFetchFailed'),
        );
        return;
      }
      if (!data.models.length) {
        setDiscoveryError(adminText('tenantModelFetchEmpty'));
        return;
      }
      setDiscovery({ models: data.models, truncated: Boolean(data.truncated) });
      setModelQuery('');
    } catch {
      if (generation === discoveryGeneration.current)
        setDiscoveryError(adminText('tenantModelFetchFailed'));
    } finally {
      if (generation === discoveryGeneration.current) setFetching(false);
    }
  }

  async function checkModel(model: string) {
    const generation = ++modelCheckGeneration.current;
    setTestingModel(model);
    setModelChecks((previous) => {
      const next = new Map(previous);
      next.delete(model);
      return next;
    });
    function report(result: ModelCheck) {
      if (generation === modelCheckGeneration.current)
        setModelChecks((previous) => new Map(previous).set(model, result));
    }
    try {
      const target = await modelRequestTarget();
      if (!target || generation !== modelCheckGeneration.current) return;
      const result = await invoke('testTenantModel', {
        ...target,
        model,
      });
      const data = result.data as { ok?: boolean; code?: string; error?: string } | undefined;
      if (result.ok && data?.ok) {
        report({ ok: true });
      } else {
        const code = data?.code;
        const errorKey = testMessages[code as keyof typeof testMessages];
        report({
          ok: false,
          error:
            code === 'LLM_MODEL_CHECK_REJECTED' && /^\d{3}$/.test(data?.error ?? '')
              ? adminText('tenantModelTestRejected', { status: data?.error })
              : errorKey
                ? adminText(errorKey)
                : (personal && result.reason) || adminText('tenantModelTestFailed'),
        });
      }
    } catch {
      report({ ok: false, error: adminText('tenantModelTestFailed') });
    } finally {
      if (generation === modelCheckGeneration.current) setTestingModel(undefined);
    }
  }

  function modelCheckControl(model: string) {
    const result = modelChecks.get(model);
    return (
      <Space wrap size={8}>
        <Button
          size="small"
          disabled={Boolean(testingModel && testingModel !== model)}
          loading={testingModel === model}
          aria-label={adminText('tenantModelTestLabel', { model })}
          onClick={() => void checkModel(model)}
        >
          {adminText('tenantModelTest')}
        </Button>
        {result && (
          <span role="status">
            <Tag color={result.ok ? 'success' : 'error'}>
              {adminText(result.ok ? 'tenantModelTestSucceeded' : 'tenantModelTestFailedLabel')}
            </Tag>
            {result.error}
          </span>
        )}
      </Space>
    );
  }

  async function save(values: TenantModelForm) {
    const { apiKey, clearKey: clear, defaultConfig, ...model } = values;
    const provider = model.provider.trim();
    if (!editing && models.some((row) => row.provider.toLowerCase() === provider.toLowerCase())) {
      form.setFields([{ name: 'provider', errors: [adminText('tenantModelProviderExists')] }]);
      return;
    }
    const namedEntries = selectedModels.map((id) => {
      const name = modelRows.get(id)?.name;
      return name && name !== id ? { id, name } : id;
    });
    if (selectedModels.length > 32 || JSON.stringify(namedEntries).length > 4000) {
      void message.warning(adminText('tenantModelLimit'));
      return;
    }
    const labels = Object.fromEntries(
      namedEntries.flatMap((entry) => (typeof entry === 'string' ? [] : [[entry.id, entry.name]])),
    );
    setSaving(true);
    try {
      const result = await invoke('saveTenantModel', {
        ...model,
        provider,
        models: selectedModels,
        modelLabels: labels,
        ...(!editing ? { defaultConfig } : {}),
        credentialAction: clear ? 'CLEAR' : apiKey ? 'REPLACE' : 'KEEP',
        ...(!clear && apiKey ? { apiKey } : {}),
      });
      if (!result.ok || !result.data)
        throw new Error(result.reason ?? adminText('tenantModelSaveFailed'));
      const saved = result.data as TenantModel;
      setModels((previous) =>
        [
          ...previous
            .filter(({ provider }) => provider !== saved.provider)
            .map((row) => (saved.defaultConfig ? { ...row, defaultConfig: false } : row)),
          saved,
        ].sort((a, b) => a.provider.localeCompare(b.provider)),
      );
      setEditing(saved);
      resetDiscovery();
      setSelectedModels(savedModelIds(saved));
      setCustomModels(new Map(Object.entries(saved.modelLabels ?? {})));
      setModelForm(form, saved);
      void message.success(adminText('tenantModelSaved'));
    } catch (failure) {
      void message.error(
        failure instanceof Error ? failure.message : adminText('tenantModelSaveFailed'),
      );
    } finally {
      setSaving(false);
    }
  }

  async function updateDefault(row: TenantModel) {
    setSaving(true);
    try {
      const result = await invoke('setTenantModelDefault', {
        provider: row.provider,
        enabled: !row.defaultConfig,
      });
      if (!result.ok || !result.data)
        throw new Error(result.reason ?? adminText('tenantModelDefaultFailed'));
      const saved = result.data as TenantModel;
      setModels((previous) =>
        previous.map((model) =>
          model.provider === saved.provider
            ? saved
            : saved.defaultConfig
              ? { ...model, defaultConfig: false }
              : model,
        ),
      );
      setEditing(saved);
    } catch (failure) {
      void message.error(
        failure instanceof Error ? failure.message : adminText('tenantModelDefaultFailed'),
      );
    } finally {
      setSaving(false);
    }
  }

  function remove(model: TenantModel) {
    modal.confirm({
      title: adminText(
        personal
          ? 'personalModelDeleteConfirm'
          : platform
            ? 'platformModelDeleteConfirm'
            : 'tenantModelDeleteConfirm',
        {
          provider: model.provider,
        },
      ),
      okButtonProps: { danger: true },
      async onOk() {
        const result = await invoke('deleteTenantModel', {
          provider: model.provider,
        });
        if (!result.ok) {
          void message.error(result.reason ?? adminText('tenantModelDeleteFailed'));
          return;
        }
        setModels((previous) => previous.filter(({ provider }) => provider !== model.provider));
        resetDiscovery();
        setEditing(undefined);
        form.resetFields();
      },
    });
  }

  return (
    <section className={personal ? undefined : 'admin-page admin-management-page'}>
      <div
        className={personal ? undefined : 'admin-catalog-list'}
        style={personal ? undefined : { overflow: 'auto', padding: 24 }}
      >
        <Space
          direction="vertical"
          size={personal ? 8 : 16}
          style={{ width: '100%', maxWidth: 760 }}
        >
          {!personal && (
            <div className="admin-section-title">
              <Space wrap size={12}>
                <span>{adminText(platform ? 'platformModelSettings' : 'tenantModelSettings')}</span>
                {platform && (
                  <span className="text-sm font-normal text-text-muted">
                    {adminText('platformModelSettingsHint')}
                  </span>
                )}
              </Space>
            </div>
          )}
          {error && <Alert type="error" showIcon message={error} />}
          <Spin spinning={loading}>
            <Space wrap>
              {models.map((model) => (
                <Button
                  key={model.provider}
                  disabled={saving}
                  type={editing?.provider === model.provider ? 'primary' : 'default'}
                  onClick={() => edit(model)}
                >
                  {model.provider}
                  {model.defaultConfig && <Tag>{adminText('tenantModelDefault')}</Tag>}
                </Button>
              ))}
              <Button disabled={loading || saving || Boolean(error)} onClick={() => edit()}>
                {adminText(platform ? 'platformModelAdd' : 'tenantModelAdd')}
              </Button>
              {editing && (
                <Button disabled={saving} onClick={() => void updateDefault(editing)}>
                  {adminText(
                    editing.defaultConfig ? 'tenantModelUnsetDefault' : 'tenantModelMakeDefault',
                  )}
                </Button>
              )}
            </Space>
          </Spin>
          {!loading && !error && editing === undefined && models.length === 0 && (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={adminText(
                personal
                  ? 'personalModelEmpty'
                  : platform
                    ? 'platformModelEmpty'
                    : 'tenantModelEmpty',
              )}
            />
          )}
          <Card size="small" style={{ display: editing === undefined ? 'none' : undefined }}>
            <Form
              form={form}
              layout="vertical"
              disabled={saving}
              onFinish={save}
              onValuesChange={(changed) => {
                if (
                  personal &&
                  ['provider', 'baseUrl', 'apiFormat'].some((field) =>
                    Object.hasOwn(changed, field),
                  )
                ) {
                  form.setFieldValue('apiKey', '');
                }
                if (
                  ['provider', 'baseUrl', 'apiFormat', 'apiKey', 'clearKey'].some((field) =>
                    Object.hasOwn(changed, field),
                  )
                )
                  resetDiscovery();
              }}
            >
              {editing === null && (
                <Form.Item label={adminText('tenantModelPreset')}>
                  <Select
                    aria-label={adminText('tenantModelPreset')}
                    value={preset}
                    placeholder={adminText('tenantModelPresetHint')}
                    onChange={applyPreset}
                    options={[
                      ...tenantModelPresets.map((item) => ({
                        value: item.provider,
                        label: adminText(`tenantModelPreset.${item.provider}`, {
                          defaultValue: item.label,
                        }),
                      })),
                      { value: 'custom', label: adminText('tenantModelCustom') },
                    ]}
                  />
                </Form.Item>
              )}
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    label={adminText('tenantModelProvider')}
                    name="provider"
                    rules={[{ required: true, pattern: /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/ }]}
                  >
                    <Input maxLength={64} disabled={Boolean(editing)} placeholder="openai" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    label={adminText('tenantModelApiFormat')}
                    name="apiFormat"
                    rules={[{ required: true }]}
                  >
                    <Select
                      options={[
                        { value: 'openai', label: 'OpenAI' },
                        { value: 'anthropic', label: 'Anthropic' },
                      ]}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Row gutter={16}>
                <Col xs={24} sm={personal ? 12 : 24}>
                  <Form.Item
                    label={adminText('tenantModelBaseUrl')}
                    name="baseUrl"
                    rules={[{ required: true, type: 'url' }]}
                  >
                    <Input maxLength={512} placeholder="https://api.openai.com/v1" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={personal ? 12 : 24}>
                  <Form.Item
                    label="API Key"
                    name="apiKey"
                    extra={
                      editing?.apiKeyConfigured
                        ? adminText(personal ? 'personalModelDeviceKey' : 'tenantModelKeySaved')
                        : undefined
                    }
                  >
                    <Input.Password
                      autoComplete={personal ? 'off' : 'new-password'}
                      maxLength={personal ? 512 : 200}
                      disabled={Boolean(clearKey)}
                    />
                  </Form.Item>
                </Col>
              </Row>
              <Space direction="vertical" size={8} style={{ width: '100%' }}>
                <Space wrap>
                  <Button loading={fetching} onClick={() => void fetchModels()}>
                    {adminText('tenantModelFetch')}
                  </Button>
                  <Button
                    onClick={() => {
                      customForm.resetFields();
                      setCustomModelOpen(true);
                    }}
                  >
                    {adminText('tenantModelCustomAdd')}
                  </Button>
                  {modelRows.size > 0 && (
                    <Input
                      allowClear
                      value={modelQuery}
                      onChange={(event) => setModelQuery(event.target.value)}
                      onPressEnter={(event) => event.preventDefault()}
                      aria-label={adminText('tenantModelSearch')}
                      placeholder={adminText('tenantModelSearch')}
                    />
                  )}
                </Space>
                {discoveryError && <Alert type="warning" showIcon message={discoveryError} />}
                {discovery?.truncated && (
                  <Alert type="info" message={adminText('tenantModelFetchTruncated')} />
                )}
                {modelRows.size > 0 && (
                  <span className="ant-form-item-extra">{adminText('tenantModelTestHint')}</span>
                )}
              </Space>
              <Form.Item
                name="defaultModel"
                rules={[{ required: true, message: adminText('tenantModelDefaultRequired') }]}
                style={{ marginTop: 8 }}
              >
                <Radio.Group aria-label={adminText('tenantModelName')} style={{ width: '100%' }}>
                  <Table<DiscoveredModel>
                    rowKey="id"
                    size="small"
                    dataSource={visibleModels}
                    {...(personal ? { locale: { emptyText: adminText('none') } } : {})}
                    pagination={
                      modelRows.size > modelPageSize
                        ? { pageSize: modelPageSize, hideOnSinglePage: true }
                        : false
                    }
                    scroll={{ x: 540 }}
                    columns={[
                      {
                        title: adminText('tenantModelNames'),
                        key: 'model',
                        render: (_, model) => (
                          <>
                            <div style={{ overflowWrap: 'anywhere' }}>{model.name || model.id}</div>
                            {model.name && model.name !== model.id && (
                              <small style={{ overflowWrap: 'anywhere' }}>{model.id}</small>
                            )}
                          </>
                        ),
                      },
                      {
                        title: adminText('tenantModelName'),
                        key: 'default',
                        width: 100,
                        align: 'center',
                        render: (_, { id }) => (
                          <Radio
                            disabled={!selectedModels.includes(id)}
                            value={id}
                            aria-label={adminText('tenantModelDefaultLabel', { model: id })}
                          />
                        ),
                      },
                      {
                        title: adminText('tenantModelTest'),
                        key: 'test',
                        width: 180,
                        render: (_, { id }) => modelCheckControl(id),
                      },
                      {
                        title: adminText('tenantModelEnable'),
                        key: 'enabled',
                        width: 72,
                        align: 'center',
                        render: (_, { id }) => (
                          <Checkbox
                            checked={selectedModels.includes(id)}
                            onChange={(event) => setModelChecked(id, event.target.checked)}
                            aria-label={adminText('tenantModelEnableLabel', { model: id })}
                          />
                        ),
                      },
                    ]}
                  />
                </Radio.Group>
              </Form.Item>
              <Row gutter={16}>
                {!editing && (
                  <Col xs={24} sm={12}>
                    <Form.Item name="defaultConfig" valuePropName="checked">
                      <Checkbox>
                        {adminText(
                          personal
                            ? 'personalModelUseAsDefault'
                            : platform
                              ? 'platformModelUseAsDefault'
                              : 'tenantModelUseAsDefault',
                        )}
                      </Checkbox>
                    </Form.Item>
                  </Col>
                )}
                {editing?.apiKeyConfigured && (
                  <Col xs={24} sm={12}>
                    <Form.Item name="clearKey" valuePropName="checked">
                      <Checkbox>{adminText('tenantModelClearKey')}</Checkbox>
                    </Form.Item>
                  </Col>
                )}
              </Row>
              <Space>
                <Button type="primary" htmlType="submit" loading={saving}>
                  {adminText('tenantModelSave')}
                </Button>
                {editing && (
                  <Button danger onClick={() => remove(editing)}>
                    {adminText('tenantModelDelete')}
                  </Button>
                )}
              </Space>
            </Form>
          </Card>
          <Modal
            open={customModelOpen}
            title={adminText('tenantModelCustomAdd')}
            onCancel={() => setCustomModelOpen(false)}
            onOk={() => customForm.submit()}
            okText={adminText('tenantModelCustomConfirm')}
            forceRender
          >
            <Form form={customForm} layout="vertical" onFinish={addCustomModel}>
              <Form.Item
                label={adminText('tenantModelId')}
                name="id"
                rules={[{ required: true, whitespace: true, pattern: /^[^\p{Cc}]+$/u }]}
              >
                <Input maxLength={128} />
              </Form.Item>
              <Form.Item
                label={adminText('tenantModelDisplayName')}
                name="name"
                rules={[{ required: true, whitespace: true, pattern: /^[^\p{Cc}]+$/u }]}
              >
                <Input maxLength={160} />
              </Form.Item>
            </Form>
          </Modal>
        </Space>
      </div>
    </section>
  );
}
