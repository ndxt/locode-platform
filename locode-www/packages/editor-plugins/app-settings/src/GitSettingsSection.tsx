import { useLocaleFormErrors } from '@shenbi/i18n';
import { useDisplayMessageState } from '@shenbi/i18n';
import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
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
    throw createDisplayError(() => i18n.t('git.invalidResponse', { ns: 'pluginAppSettings' }));
  }
  return value as Record<string, unknown>;
}
function readString(record: Record<string, unknown>, key: string): string {
  if (typeof record[key] !== 'string') {
    throw createDisplayError(() =>
      i18n.t('git.requiredFieldsMissing', { ns: 'pluginAppSettings' }),
    );
  }
  return record[key];
}
function readRevision(record: Record<string, unknown>): string {
  const revision = readString(record, 'configRevision');
  if (!/^\d+$/.test(revision))
    throw createDisplayError(() => i18n.t('git.invalidRevision', { ns: 'pluginAppSettings' }));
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
    throw createDisplayError(() => i18n.t('git.invalidResponse', { ns: 'pluginAppSettings' }));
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
    throw createDisplayError(() =>
      i18n.t('git.staleConnectionResult', { ns: 'pluginAppSettings' }),
    );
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
  throw createDisplayError(() => i18n.t('git.invalidCloneUrl', { ns: 'pluginAppSettings' }));
}
export function GitSettingsSection({
  applicationId,
  pluginContext,
}: {
  applicationId: string;
  pluginContext: PluginContext;
}) {
  useCurrentLocale();
  const { message } = App.useApp();
  const [form] = Form.useForm<GitSettingsValues>();
  useLocaleFormErrors(form);
  const commands = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const [configuration, setConfiguration] = React.useState<GitConfiguration | null>(null);
  const [diagnostics, setDiagnostics] = React.useState<ConnectionDiagnostics | null>(null);
  const [loadError, setLoadError] = useDisplayMessageState();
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
      if (!commands.canExecute())
        throw createDisplayError(() =>
          i18n.t('feedback.hostCommandUnavailable', { ns: 'pluginAppSettings' }),
        );
      return await commands.execute(commandId, payload);
    },
    [commands],
  );
  const loadConfiguration = React.useCallback(async (): Promise<boolean> => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setLoadError(() => '');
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
        setLoadError(() =>
          error instanceof Error
            ? error.message
            : i18n.t('git.readFailed', { ns: 'pluginAppSettings' }),
        );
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
        throw createDisplayError(() => i18n.t('git.tokenRequired', { ns: 'pluginAppSettings' }));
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
      if (reread) void message.success(i18n.t('git.saved', { ns: 'pluginAppSettings' }));
      else void message.warning(i18n.t('git.savedReloadFailed', { ns: 'pluginAppSettings' }));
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
    <section
      className="settings-basic-section settings-git-section"
      aria-label={i18n.t('git.configuration', { ns: 'pluginAppSettings' })}
    >
      <div className="settings-basic-form__header">
        <h3 className="settings-section-title">
          <GitBranch size={18} />
          <span>{i18n.t('git.configuration', { ns: 'pluginAppSettings' })}</span>
        </h3>
        <Button
          aria-label={i18n.t('git.readConfiguration', { ns: 'pluginAppSettings' })}
          icon={<RefreshCw size={14} />}
          disabled={working}
          onClick={() => void loadConfiguration()}
        >
          {i18n.t('git.readAgain', { ns: 'pluginAppSettings' })}
        </Button>
      </div>
      {loadError ? <Alert type="error" showIcon title={loadError} /> : null}
      {loading ? (
        <Spin aria-label={i18n.t('git.readingConfiguration', { ns: 'pluginAppSettings' })} />
      ) : null}
      {configuration ? (
        <Space wrap className="settings-git-status">
          <Tag color={configuration.enabled ? 'green' : 'default'}>
            {configuration.enabled
              ? i18n.t('git.enabled', { ns: 'pluginAppSettings' })
              : i18n.t('git.disabled', { ns: 'pluginAppSettings' })}
          </Tag>
          <Tag>
            {configuration.hasCredential
              ? i18n.t('git.tokenConfigured', { ns: 'pluginAppSettings' })
              : i18n.t('git.tokenMissing', { ns: 'pluginAppSettings' })}
          </Tag>
          <span>HTTP/HTTPS · Token</span>
          <span>
            {i18n.t('git.projectIdentityPrefix', { ns: 'pluginAppSettings' })}
            {configuration.projectIdentity}
          </span>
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
          <Form.Item
            label={i18n.t('git.enable', { ns: 'pluginAppSettings' })}
            name="enabled"
            valuePropName="checked"
          >
            <Switch aria-label={i18n.t('git.enable', { ns: 'pluginAppSettings' })} />
          </Form.Item>
          <Form.Item
            label={i18n.t('git.repositoryUrl', { ns: 'pluginAppSettings' })}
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
            <Input
              aria-label={i18n.t('git.repositoryUrlInput', { ns: 'pluginAppSettings' })}
              placeholder={i18n.t('git.cloneUrlPlaceholder', { ns: 'pluginAppSettings' })}
            />
          </Form.Item>
          <Form.Item
            label={i18n.t('git.developmentBranch', { ns: 'pluginAppSettings' })}
            name="developmentBranch"
          >
            <Input aria-label={i18n.t('git.developmentBranchInput', { ns: 'pluginAppSettings' })} />
          </Form.Item>
          <Form.Item
            label={i18n.t('git.releaseBranch', { ns: 'pluginAppSettings' })}
            name="releaseBranch"
          >
            <Input aria-label={i18n.t('git.releaseBranchInput', { ns: 'pluginAppSettings' })} />
          </Form.Item>
          <Form.Item label={i18n.t('git.tagPrefix', { ns: 'pluginAppSettings' })} name="tagPrefix">
            <Input aria-label={i18n.t('git.tagPrefixInput', { ns: 'pluginAppSettings' })} />
          </Form.Item>
          <Form.Item label={i18n.t('git.author', { ns: 'pluginAppSettings' })} name="authorName">
            <Input aria-label={i18n.t('git.authorInput', { ns: 'pluginAppSettings' })} />
          </Form.Item>
          <Form.Item
            label={i18n.t('git.authorEmail', { ns: 'pluginAppSettings' })}
            name="authorEmail"
          >
            <Input aria-label={i18n.t('git.authorEmailInput', { ns: 'pluginAppSettings' })} />
          </Form.Item>
          <Form.Item
            label={i18n.t('git.credentialAction', { ns: 'pluginAppSettings' })}
            name="credentialAction"
          >
            <Select
              aria-label={i18n.t('git.credentialActionInput', { ns: 'pluginAppSettings' })}
              options={[
                {
                  value: 'KEEP',
                  get label() {
                    return i18n.t('git.keepToken', { ns: 'pluginAppSettings' });
                  },
                },
                {
                  value: 'REPLACE',
                  get label() {
                    return i18n.t('git.replaceToken', { ns: 'pluginAppSettings' });
                  },
                },
                {
                  value: 'CLEAR',
                  get label() {
                    return i18n.t('git.deleteToken', { ns: 'pluginAppSettings' });
                  },
                },
              ]}
              onChange={() => form.setFieldValue('token', '')}
            />
          </Form.Item>
          <Form.Item
            label={i18n.t('git.newToken', { ns: 'pluginAppSettings' })}
            name="token"
            hidden={credentialAction !== 'REPLACE'}
            rules={[
              {
                validator: (_, value: string) =>
                  credentialAction !== 'REPLACE' || value?.trim()
                    ? Promise.resolve()
                    : Promise.reject(
                        createDisplayError(() =>
                          i18n.t('git.enterToken', { ns: 'pluginAppSettings' }),
                        ),
                      ),
              },
            ]}
          >
            <Input.Password
              aria-label={i18n.t('git.newTokenInput', { ns: 'pluginAppSettings' })}
              autoComplete="new-password"
            />
          </Form.Item>
        </div>
        <div className="settings-section-actions">
          {dirty ? <span>{i18n.t('git.unsavedHint', { ns: 'pluginAppSettings' })}</span> : null}
          <Button
            aria-label={i18n.t('git.testConnection', { ns: 'pluginAppSettings' })}
            loading={testing}
            disabled={
              working || dirty || !configuration?.repositoryUrl || !configuration.hasCredential
            }
            onClick={() => void testConnection()}
          >
            {i18n.t('git.testSavedConnection', { ns: 'pluginAppSettings' })}
          </Button>
          <Button
            type="primary"
            aria-label={i18n.t('git.saveConfiguration', { ns: 'pluginAppSettings' })}
            icon={<Save size={14} />}
            loading={saving}
            onClick={() => void saveConfiguration()}
          >
            {i18n.t('git.saveConfiguration', { ns: 'pluginAppSettings' })}
          </Button>
        </div>
      </Form>
      {diagnostics ? (
        <Alert
          className="settings-git-diagnostics"
          type={diagnostics.readStatus === 'VERIFIED' ? 'success' : 'warning'}
          showIcon
          title={
            diagnostics.readStatus === 'VERIFIED'
              ? i18n.t('git.repositoryReadable', { ns: 'pluginAppSettings' })
              : diagnostics.readStatus === 'FAILED'
                ? i18n.t('git.repositoryReadFailed', { ns: 'pluginAppSettings' })
                : i18n.t('git.repositoryNotConfigured', { ns: 'pluginAppSettings' })
          }
          description={
            <div>
              {diagnostics.diagnosticMessage ? <div>{diagnostics.diagnosticMessage}</div> : null}
              {diagnostics.readStatus === 'VERIFIED' ? (
                <div>
                  {i18n.t('git.repositorySummary', {
                    ns: 'pluginAppSettings',
                    repository: diagnostics.emptyRepository
                      ? i18n.t('git.emptyRepository', { ns: 'pluginAppSettings' })
                      : i18n.t('git.branchesRead', {
                          ns: 'pluginAppSettings',
                          count: diagnostics.branchCount,
                        }),
                    development: diagnostics.developmentBranchExists
                      ? i18n.t('git.branchExists', { ns: 'pluginAppSettings' })
                      : i18n.t('git.branchMissing', { ns: 'pluginAppSettings' }),
                    release: diagnostics.releaseBranchExists
                      ? i18n.t('git.branchExists', { ns: 'pluginAppSettings' })
                      : i18n.t('git.branchMissing', { ns: 'pluginAppSettings' }),
                  })}
                </div>
              ) : null}
              <div>{i18n.t('git.writePermissionUnverified', { ns: 'pluginAppSettings' })}</div>
            </div>
          }
        />
      ) : (
        <p className="settings-git-hint">
          {i18n.t('git.connectionReadOnlyHelp', { ns: 'pluginAppSettings' })}
        </p>
      )}
    </section>
  );
}
