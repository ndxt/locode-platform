import { useEffect, useState } from 'react';
import {
  Alert,
  App as AntdApp,
  Button,
  ConfigProvider,
  Form,
  Input,
  Modal,
  Space,
  Spin,
} from 'antd';
import { i18n, useTranslation } from '@shenbi/i18n';
import {
  ModelSettingsForm,
  type ModelSettingsAdapter,
  type ModelSettingsProvider,
} from '@shenbi/editor-plugin-admin';
import {
  readLocodeAccessToken,
  resolveAgentApiPath,
  type PersonalModelConnection,
  type PersonalModelIntegration,
} from '@local/claude-code-agent-locode-bridge';
import { PersonalModelVault, type PersonalProvider } from './vault';

type Target = Pick<PersonalProvider, 'provider' | 'baseUrl' | 'apiFormat'>;
type VaultStatus = Awaited<ReturnType<PersonalModelVault['load']>>;

function displayError(failure: unknown) {
  const code = failure instanceof Error ? failure.message : '';
  const key = `personalModels.errors.${code}`;
  return i18n.exists(key, { ns: 'agentChat' })
    ? i18n.t(key, { ns: 'agentChat' })
    : i18n.t('personalModels.errors.generic', { ns: 'agentChat' });
}

function normalizeTarget(input: Record<string, unknown>): Target {
  const { provider, baseUrl, apiFormat } = input;
  const url = typeof baseUrl === 'string' ? URL.parse(baseUrl.trim()) : null;
  if (
    typeof provider !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(provider.trim()) ||
    !url ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    url.pathname.includes('%') ||
    url.pathname.includes('//') ||
    (apiFormat !== 'openai' && apiFormat !== 'anthropic')
  )
    throw new Error('PROVIDER_DENIED');
  return { provider: provider.trim(), baseUrl: url.href.replace(/\/+$/, ''), apiFormat };
}

function sameTarget(left: Target, right: Target) {
  return (
    left.provider === right.provider &&
    left.baseUrl === right.baseUrl &&
    left.apiFormat === right.apiFormat
  );
}

function publicProvider({ apiKey, ...row }: PersonalProvider): ModelSettingsProvider {
  return { ...row, apiKeyConfigured: Boolean(apiKey) };
}

class BrowserPersonalModels implements PersonalModelConnection {
  private readonly vault: PersonalModelVault;
  private readonly listeners = new Set<() => void>();
  private catalog: ReturnType<PersonalModelConnection['snapshot']> = [];
  private lifetime = new AbortController();

  constructor(
    private readonly userCode: string,
    private readonly applicationId: string,
  ) {
    this.vault = new PersonalModelVault(userCode);
  }

  private endpoint(operation: 'discover' | 'test' | 'stream') {
    return `${resolveAgentApiPath(`/api/agent/model/personal/${operation}`)}?applicationId=${encodeURIComponent(this.applicationId)}`;
  }

  private async request(
    operation: 'discover' | 'test' | 'stream',
    body: object,
    signal?: AbortSignal | null,
  ) {
    const token = readLocodeAccessToken();
    return fetch(this.endpoint(operation), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) },
      body: JSON.stringify({ userCode: this.userCode, ...body }),
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, this.lifetime.signal]) : this.lifetime.signal,
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) void this.status().catch(() => {});
    return () => {
      this.listeners.delete(listener);
    };
  };

  snapshot = () => this.catalog;

  private refresh() {
    let rows: PersonalProvider[] = [];
    try {
      rows = this.vault.rows();
    } catch {
      /* Locked vault has an empty catalog. */
    }
    this.catalog = rows
      .filter((row) => row.apiKey && row.defaultModel)
      .map((row) => ({
        provider: `personal/${row.id}`,
        label: row.provider,
        source: 'PERSONAL',
        apiFormat: row.apiFormat,
        defaultModel: row.defaultModel!,
        models: row.models ?? [row.defaultModel!],
        ...(row.modelLabels ? { modelLabels: row.modelLabels } : {}),
      }));
    for (const listener of this.listeners) listener();
  }

  status = async () => {
    const status = await this.vault.load();
    if (status === 'ready') this.refresh();
    return status;
  };

  unlockLegacy = async (passphrase: string) => {
    const status = await this.vault.load(passphrase);
    this.refresh();
    return status;
  };

  lock = () => {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.vault.lock();
    this.refresh();
  };

  private readKey(value: unknown) {
    const apiKey = typeof value === 'string' ? value.trim() : '';
    if (!/^[\x21-\x7E]{1,512}$/.test(apiKey)) throw new Error('KEY_INVALID');
    return apiKey;
  }

  private async settingsRows() {
    return (await this.vault.load()) === 'new' ? [] : this.vault.rows();
  }

  transport(provider: string, model: string): ReturnType<PersonalModelConnection['transport']> {
    let rows: PersonalProvider[];
    try {
      rows = this.vault.rows();
    } catch {
      return undefined;
    }
    const row = rows.find((item) => `personal/${item.id}` === provider);
    if (!row?.apiKey || !row.models?.includes(model)) return undefined;
    const { id, provider: name, baseUrl, apiFormat } = row;
    const target = { provider: name, baseUrl, apiFormat };
    return {
      baseUrl,
      endpoint: this.endpoint('stream'),
      apiFormat,
      provider: name,
      model,
      fetch: async (_input, options) => {
        const saved = this.vault.rows().find((item) => item.id === id);
        const { request } = JSON.parse(String(options?.body)) as { request: { model?: string } };
        if (
          !saved?.apiKey ||
          !sameTarget(saved, target) ||
          !saved.models?.includes(request.model ?? model)
        )
          throw new Error('VAULT_LOCKED');
        return this.request(
          'stream',
          {
            connection: {
              provider: saved.provider,
              baseUrl: saved.baseUrl,
              apiFormat: saved.apiFormat,
              apiKey: saved.apiKey,
            },
            request: { ...request, model: request.model ?? model },
          },
          options?.signal,
        );
      },
    };
  }

  invoke: ModelSettingsAdapter['invoke'] = async (action, input = {}) => {
    try {
      if (action === 'listTenantModels') {
        const rows = await this.settingsRows();
        return { ok: true, data: rows.map(publicProvider) };
      }
      if (action === 'discoverTenantModels' || action === 'testTenantModel') {
        const target = normalizeTarget(input);
        let key: string | undefined;
        if (input.credential === 'draft') key = this.readKey(input.apiKey);
        if (input.credential === 'stored') {
          const saved = this.vault.rows().find((row) => row.provider === target.provider);
          if (!saved || !sameTarget(saved, target))
            throw new Error('LLM_DISCOVERY_KEY_ENDPOINT_CHANGED');
          key = saved.apiKey;
        }
        const response = await this.request(
          action === 'discoverTenantModels' ? 'discover' : 'test',
          {
            connection: { ...target, apiKey: key },
            model: input.model,
          },
          AbortSignal.timeout(30_000),
        );
        const data = await response.json().catch(() => undefined);
        return { ok: response.ok, data };
      }

      const data = await this.vault.update((providers) => {
        const existing = providers.find((row) => row.provider === input.provider);
        const other = providers.filter((row) => row !== existing);
        if (action === 'deleteTenantModel') return { rows: other, result: undefined };
        if (action === 'setTenantModelDefault') {
          if (!existing) throw new Error('VAULT_CHANGED');
          const saved = { ...existing, defaultConfig: input.enabled === true };
          return {
            rows: [
              ...other.map((row) => (saved.defaultConfig ? { ...row, defaultConfig: false } : row)),
              saved,
            ],
            result: publicProvider(saved),
          };
        }
        const target = normalizeTarget(input);
        if (other.some((row) => row.provider.toLowerCase() === target.provider.toLowerCase()))
          throw new Error('PROVIDER_DENIED');
        const { models, modelLabels, defaultModel } = input as {
          models: string[];
          modelLabels: Record<string, string>;
          defaultModel: string;
        };
        if (!Array.isArray(models) || !models.includes(defaultModel))
          throw new Error('PROVIDER_DENIED');
        if (input.credentialAction === 'KEEP' && existing?.apiKey && !sameTarget(existing, target))
          throw new Error('NEW_KEY_REQUIRED');
        const saved: PersonalProvider = {
          ...target,
          id: existing?.id ?? crypto.randomUUID(),
          models,
          modelLabels,
          defaultModel,
          defaultConfig: existing?.defaultConfig ?? input.defaultConfig === true,
          apiKey:
            input.credentialAction === 'REPLACE'
              ? this.readKey(input.apiKey)
              : input.credentialAction === 'CLEAR'
                ? undefined
                : existing?.apiKey,
        };
        return {
          rows: [
            ...other.map((row) => (saved.defaultConfig ? { ...row, defaultConfig: false } : row)),
            saved,
          ],
          result: publicProvider(saved),
        };
      });
      this.refresh();
      return { ok: true, data };
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : '';
      return {
        ok: false,
        reason: displayError(failure),
        data: code.startsWith('LLM_') ? { code } : undefined,
      };
    }
  };
}

function PersonalModelDialog({
  connection,
  close,
}: {
  connection: BrowserPersonalModels;
  close(): void;
}) {
  const { t } = useTranslation('agentChat');
  const [status, setStatus] = useState<VaultStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    void connection.status().then(
      (state) => {
        if (active) setStatus(state);
      },
      (failure) => {
        if (active) setError(displayError(failure));
      },
    );
    return () => {
      active = false;
    };
  }, [connection]);

  async function unlockLegacy(passphrase: string) {
    setBusy(true);
    setError(undefined);
    try {
      setStatus(await connection.unlockLegacy(passphrase));
    } catch (failure) {
      setError(displayError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      centered
      title={t('personalModels.title')}
      width="min(820px, calc(100vw - 32px))"
      onCancel={close}
      footer={null}
    >
      <Space direction="vertical" style={{ width: '100%' }} size={10}>
        <p style={{ margin: 0 }}>{t('personalModels.hint')}</p>
        {error && <Alert type="warning" showIcon message={error} />}
        {!status && !error && <Spin />}
        {status === 'legacy' && (
          <Form<{ passphrase: string }>
            layout="vertical"
            onFinish={({ passphrase }) => void unlockLegacy(passphrase)}
          >
            <p>{t('personalModels.legacyHint')}</p>
            <Form.Item
              label={t('personalModels.passphrase')}
              name="passphrase"
              rules={[{ required: true, message: t('personalModels.passphraseRequired') }]}
            >
              <Input.Password autoComplete="current-password" maxLength={256} autoFocus />
            </Form.Item>
            <Button type="primary" htmlType="submit" loading={busy}>
              {t('personalModels.unlock')}
            </Button>
          </Form>
        )}
        {(status === 'new' || status === 'ready') && (
          <AntdApp>
            <ConfigProvider
              theme={{
                components: { Form: { itemMarginBottom: 12, verticalLabelPadding: '0 0 4px' } },
              }}
            >
              <ModelSettingsForm scope="personal" invoke={connection.invoke} />
            </ConfigProvider>
          </AntdApp>
        )}
      </Space>
    </Modal>
  );
}

export const personalModelsIntegration = {
  connect: (userCode: string, applicationId: string) =>
    new BrowserPersonalModels(userCode, applicationId),
  renderSettings: (connection: PersonalModelConnection, close: () => void) => (
    <PersonalModelDialog connection={connection as BrowserPersonalModels} close={close} />
  ),
} satisfies PersonalModelIntegration;
