import React, { useEffect, useMemo, useState, type ReactNode } from 'react';
import * as antd from 'antd';
import { Plus, Trash2 } from 'lucide-react';
import type { BackendDatabaseType, DatabaseResourceCreateInput } from '../types';
import { DatabaseBrandIcon } from './DatabaseBrandIcon';
import {
  BACKEND_DATABASE_OPTIONS,
  buildDatabaseResourceServiceUrlPreview,
  createDatabaseResourceWizardValuesFromDetail,
  createDefaultConnectionParams,
  createInitialDatabaseResourceWizardValues,
  getDatabaseResourceWizardStepTwoFieldNames,
  getDatabaseTypeHint,
  getDefaultPort,
  isJdbcServiceUrlValid,
  isValidPort,
  parseDatabaseResourceServiceUrl,
  resolveDatabaseResourceServiceUrl,
  supportsStructuredConnection,
  toDatabaseResourceCreateInput,
  validateDatabaseResourceWizardStepOne,
  validateDatabaseResourceWizardStepTwo,
  type DatabaseResourceWizardFormValues,
} from './database-resource-wizard';
import type { DatabaseResourceDetail } from '../types';
import '../styles/er.css';

type DatabaseResourceModalInitialResource = Pick<
  DatabaseResourceDetail,
  'serviceName' | 'dbtype' | 'serviceDesc' | 'serviceUrl' | 'username' | 'password'
>;

export interface DatabaseResourceCreateModalProps {
  open: boolean;
  onCancel: () => void;
  mode?: 'create' | 'edit' | 'view';
  loading?: boolean;
  title?: string;
  submitLabel?: string;
  zIndex?: number;
  initialResource?: DatabaseResourceModalInitialResource;
  viewActions?: ReactNode;
  onTestConnection?: (input: DatabaseResourceCreateInput) => Promise<void>;
  onSubmit?: (input: DatabaseResourceCreateInput) => Promise<void>;
}

interface ConnectionStatusMessage {
  type: 'success' | 'error' | 'info';
  message: string;
}

function DatabaseTypeOptionLabel({
  dbtype,
  label,
}: {
  dbtype: BackendDatabaseType;
  label: string;
}) {
  return (
    <span className="database-resource-create-modal__type-option">
      <DatabaseBrandIcon
        className="database-resource-create-modal__type-logo"
        dbtype={dbtype}
        decorative
      />
      <span className="database-resource-create-modal__type-label">{label}</span>
    </span>
  );
}

function normalizeFormValues(
  values: DatabaseResourceWizardFormValues,
): DatabaseResourceWizardFormValues {
  return {
    ...createInitialDatabaseResourceWizardValues(),
    ...values,
  };
}

const VIEW_MODE_PASSWORD_MASK = '••••••••';

function createModalInitialValues(
  mode: DatabaseResourceCreateModalProps['mode'],
  initialResource: DatabaseResourceModalInitialResource | undefined,
): DatabaseResourceWizardFormValues {
  if (!initialResource) {
    return createInitialDatabaseResourceWizardValues();
  }

  const initialValues = createDatabaseResourceWizardValuesFromDetail(initialResource);
  if (mode !== 'view') {
    return initialValues;
  }

  return {
    ...initialValues,
    ...(initialResource.password ? { password: VIEW_MODE_PASSWORD_MASK } : { password: '' }),
  };
}

function hasChangedField(
  changedValues: Partial<DatabaseResourceWizardFormValues>,
  fieldName: keyof DatabaseResourceWizardFormValues,
): boolean {
  return Object.prototype.hasOwnProperty.call(changedValues, fieldName);
}

export function DatabaseResourceCreateModal({
  open,
  onCancel,
  mode = 'create',
  loading = false,
  title,
  submitLabel,
  zIndex,
  initialResource,
  viewActions,
  onTestConnection,
  onSubmit,
}: DatabaseResourceCreateModalProps) {
  const [form] = antd.Form.useForm<DatabaseResourceWizardFormValues>();
  const [wizardValues, setWizardValues] = useState<DatabaseResourceWizardFormValues>(
    createInitialDatabaseResourceWizardValues(),
  );
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatusMessage | undefined>(
    undefined,
  );
  const isViewMode = mode === 'view';
  const isFormReadOnly = isViewMode || loading;
  const isBusy = !isViewMode && (isTestingConnection || isSubmitting);
  // This package can type-check/run against antd 5, while the shell may run antd 6.
  const modalMaskProps = (antd.version?.startsWith('5.')
    ? { maskClosable: !isBusy }
    : { mask: { closable: !isBusy } }) as unknown as Pick<
    React.ComponentProps<typeof antd.Modal>,
    'mask' | 'maskClosable'
  >;

  useEffect(() => {
    const initialValues = createModalInitialValues(mode, initialResource);
    if (!open) {
      setWizardValues(initialValues);
      setConnectionStatus(undefined);
      setIsTestingConnection(false);
      setIsSubmitting(false);
      return;
    }

    form.resetFields();
    form.setFieldsValue(initialValues);
    setWizardValues(initialValues);
    setConnectionStatus(undefined);
  }, [form, initialResource, mode, open]);

  const selectedDatabaseType = wizardValues.dbtype ?? 'mysql';
  const structuredConnectionSupported = supportsStructuredConnection(selectedDatabaseType);
  const databaseTypeHint = useMemo(
    () => getDatabaseTypeHint(selectedDatabaseType),
    [selectedDatabaseType],
  );
  const resolvedServiceUrl = useMemo(
    () => resolveDatabaseResourceServiceUrl(wizardValues),
    [wizardValues],
  );
  const stepOneErrors = useMemo(
    () => validateDatabaseResourceWizardStepOne(wizardValues),
    [wizardValues],
  );
  const stepTwoErrors = useMemo(
    () => validateDatabaseResourceWizardStepTwo(wizardValues),
    [wizardValues],
  );
  const canRunConnectionActions =
    !isFormReadOnly && stepOneErrors.length === 0 && stepTwoErrors.length === 0;

  const syncProgrammaticValues = (
    updates: Partial<DatabaseResourceWizardFormValues>,
    options: { syncJdbcField?: boolean } = {},
  ) => {
    const currentValues = normalizeFormValues(form.getFieldsValue(true));
    let nextValues = normalizeFormValues({
      ...currentValues,
      ...updates,
    });
    const nextUpdates = { ...updates };

    if (options.syncJdbcField !== false && supportsStructuredConnection(nextValues.dbtype)) {
      const nextServiceUrlOverride = buildDatabaseResourceServiceUrlPreview(nextValues);
      nextUpdates.serviceUrlOverride = nextServiceUrlOverride;
      nextValues = {
        ...nextValues,
        serviceUrlOverride: nextServiceUrlOverride,
      };
    }

    form.setFieldsValue(nextUpdates);
    setWizardValues(nextValues);
    setConnectionStatus(undefined);
  };

  const handleValuesChange = (
    changedValues: Partial<DatabaseResourceWizardFormValues>,
    allValues: DatabaseResourceWizardFormValues,
  ) => {
    const previousDbType = wizardValues.dbtype;
    let nextValues = normalizeFormValues(allValues);
    let updates: Partial<DatabaseResourceWizardFormValues> = {};

    const dbTypeChanged = hasChangedField(changedValues, 'dbtype');
    const jdbcChanged = hasChangedField(changedValues, 'serviceUrlOverride');
    const structuredFieldsChanged =
      hasChangedField(changedValues, 'host') ||
      hasChangedField(changedValues, 'port') ||
      hasChangedField(changedValues, 'databaseName') ||
      hasChangedField(changedValues, 'oracleServiceName') ||
      hasChangedField(changedValues, 'connectionParams');

    if (dbTypeChanged) {
      const nextDbType = nextValues.dbtype;
      const nextDefaultPort = getDefaultPort(nextDbType);
      const previousDefaultPort = getDefaultPort(previousDbType);
      const currentPort = nextValues.port?.trim();

      if (nextDefaultPort && (!currentPort || currentPort === previousDefaultPort)) {
        updates.port = nextDefaultPort;
      }

      updates.connectionParams = createDefaultConnectionParams(nextDbType);

      if (!supportsStructuredConnection(nextDbType)) {
        updates.serviceUrlOverride = '';
      }

      nextValues = normalizeFormValues({
        ...nextValues,
        ...updates,
      });
    }

    if (jdbcChanged) {
      const parsedJdbcUrl = parseDatabaseResourceServiceUrl(nextValues.serviceUrlOverride);

      if (parsedJdbcUrl) {
        updates = {
          ...updates,
          dbtype: parsedJdbcUrl.dbtype,
          host: parsedJdbcUrl.host,
          port: parsedJdbcUrl.port,
          databaseName: parsedJdbcUrl.databaseName ?? '',
          oracleServiceName: parsedJdbcUrl.oracleServiceName ?? '',
          connectionParams: parsedJdbcUrl.connectionParams,
        };

        nextValues = normalizeFormValues({
          ...nextValues,
          ...updates,
        });
      }
    } else if (dbTypeChanged || structuredFieldsChanged) {
      if (supportsStructuredConnection(nextValues.dbtype)) {
        const nextServiceUrlOverride = buildDatabaseResourceServiceUrlPreview(nextValues);
        updates = {
          ...updates,
          serviceUrlOverride: nextServiceUrlOverride,
        };
        nextValues = normalizeFormValues({
          ...nextValues,
          serviceUrlOverride: nextServiceUrlOverride,
        });
      }
    }

    if (Object.keys(updates).length > 0) {
      form.setFieldsValue(updates);
    }

    setWizardValues(nextValues);
    setConnectionStatus(undefined);
  };

  const buildValidatedInput = async (): Promise<DatabaseResourceCreateInput | undefined> => {
    try {
      const fields = [
        'serviceName',
        'dbtype',
        ...getDatabaseResourceWizardStepTwoFieldNames(form.getFieldsValue(true)),
      ];
      await form.validateFields(fields);
      const nextValues = normalizeFormValues(form.getFieldsValue(true));
      setWizardValues(nextValues);
      return toDatabaseResourceCreateInput(nextValues);
    } catch {
      return undefined;
    }
  };

  const handleTest = async () => {
    if (!onTestConnection) {
      return;
    }

    const input = await buildValidatedInput();
    if (!input) {
      return;
    }

    setIsTestingConnection(true);
    setConnectionStatus(undefined);
    try {
      await onTestConnection(input);
      setConnectionStatus({
        type: 'success',
        message: '连接测试通过，可以继续创建并绑定。',
      });
    } catch (error) {
      setConnectionStatus({
        type: 'error',
        message:
          error instanceof Error && error.message
            ? error.message
            : '连接测试失败，请检查配置后重试。',
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleCreate = async () => {
    if (!onSubmit) {
      return;
    }

    const input = await buildValidatedInput();
    if (!input) {
      return;
    }

    setIsSubmitting(true);
    setConnectionStatus(undefined);
    try {
      await onSubmit(input);
    } catch (error) {
      setConnectionStatus({
        type: 'error',
        message:
          error instanceof Error && error.message
            ? error.message
            : mode === 'edit'
              ? '保存连接失败，请稍后重试。'
              : '创建并绑定失败，请稍后重试。',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const validateJdbcInput = async (_: unknown, value: string | undefined) => {
    const currentDbType = form.getFieldValue('dbtype') as BackendDatabaseType | undefined;
    const jdbcValue = value?.trim();

    if (!jdbcValue) {
      if (supportsStructuredConnection(currentDbType)) {
        return;
      }

      throw new Error('请输入 JDBC 连接地址');
    }

    if (!isJdbcServiceUrlValid(jdbcValue)) {
      throw new Error('请输入合法 JDBC 地址');
    }
  };

  const validateStructuredInput = async (
    value: string | undefined,
    message: string,
    validator?: (nextValue: string | undefined) => boolean,
  ) => {
    if (form.getFieldValue('serviceUrlOverride')?.trim()) {
      return;
    }

    const normalizedValue = value?.trim();
    const isValid = validator ? validator(normalizedValue) : Boolean(normalizedValue);
    if (!isValid) {
      throw new Error(message);
    }
  };

  return (
    <antd.Modal
      open={open}
      title={
        title ??
        (mode === 'edit' ? '编辑数据库连接' : mode === 'view' ? '资源信息' : '新建数据库连接')
      }
      width={760}
      destroyOnHidden
      forceRender
      {...(zIndex !== undefined ? { zIndex } : {})}
      {...modalMaskProps}
      keyboard={!isBusy}
      onCancel={() => {
        if (isBusy) {
          return;
        }
        onCancel();
      }}
      footer={
        <div
          className={`database-resource-create-modal__footer ${isViewMode ? 'database-resource-create-modal__footer--view' : ''}`}
        >
          {isViewMode ? (
            <div className="database-resource-create-modal__footer-actions">
              {viewActions}
              <antd.Button onClick={onCancel}>关闭</antd.Button>
            </div>
          ) : (
            <>
              <antd.Button onClick={onCancel} disabled={isBusy}>
                取消
              </antd.Button>
              <div className="database-resource-create-modal__footer-actions">
                <antd.Button
                  className="database-resource-create-modal__test-button"
                  onClick={() => void handleTest()}
                  disabled={!canRunConnectionActions || isSubmitting}
                  loading={isTestingConnection}
                >
                  测试连接
                </antd.Button>
                <antd.Button
                  type="primary"
                  onClick={() => void handleCreate()}
                  disabled={!canRunConnectionActions || isTestingConnection}
                  loading={isSubmitting}
                >
                  {submitLabel ?? (mode === 'edit' ? '保存变更' : '创建并绑定')}
                </antd.Button>
              </div>
            </>
          )}
        </div>
      }
    >
      <div className="database-resource-create-modal">
        <antd.Spin spinning={loading}>
          <antd.Form<DatabaseResourceWizardFormValues>
            form={form}
            layout="vertical"
            disabled={isFormReadOnly}
            initialValues={createInitialDatabaseResourceWizardValues()}
            onValuesChange={handleValuesChange}
          >
            <div className="database-resource-create-modal__body">
              <section className="database-resource-create-modal__section">
                <div className="database-resource-create-modal__section-header">
                  <div className="database-resource-create-modal__section-title">基础信息</div>
                </div>

                <div className="database-resource-create-modal__grid">
                  <antd.Form.Item
                    label="连接名称"
                    name="serviceName"
                    rules={[{ required: true, message: '请输入连接名称' }]}
                  >
                    <antd.Input placeholder="例如：本地 PostgreSQL" />
                  </antd.Form.Item>

                  <antd.Form.Item
                    label="数据库类型"
                    name="dbtype"
                    rules={[{ required: true, message: '请选择数据库类型' }]}
                  >
                    <antd.Select
                      options={BACKEND_DATABASE_OPTIONS.map((item) => ({
                        value: item.value,
                        label: <DatabaseTypeOptionLabel dbtype={item.value} label={item.label} />,
                      }))}
                      disabled={isFormReadOnly}
                    />
                  </antd.Form.Item>

                  <antd.Form.Item
                    label="备注"
                    name="serviceDesc"
                    className="database-resource-create-modal__grid-span-2"
                  >
                    <antd.Input.TextArea
                      autoSize={{ minRows: 1, maxRows: 2 }}
                      placeholder="可选，用于区分用途或环境"
                    />
                  </antd.Form.Item>
                </div>
              </section>

              <section className="database-resource-create-modal__section">
                <div className="database-resource-create-modal__section-header">
                  <div className="database-resource-create-modal__section-title">连接信息</div>
                </div>

                <div className="database-resource-create-modal__jdbc">
                  <div className="database-resource-create-modal__jdbc-header">
                    <div className="database-resource-create-modal__preview-label">JDBC 连接</div>
                    <div className="database-resource-create-modal__jdbc-help">
                      可直接粘贴完整 URL。示例：{databaseTypeHint.example}
                    </div>
                  </div>

                  <antd.Form.Item
                    name="serviceUrlOverride"
                    className="database-resource-create-modal__jdbc-input"
                    rules={[{ validator: validateJdbcInput }]}
                  >
                    <antd.Input placeholder={databaseTypeHint.example} />
                  </antd.Form.Item>
                </div>

                {structuredConnectionSupported ? (
                  <div className="database-resource-create-modal__assist">
                    <div className="database-resource-create-modal__assist-header">
                      <div className="database-resource-create-modal__preview-label">连接配置</div>
                      <div className="database-resource-create-modal__assist-help">
                        修改这里会同步更新上面的 JDBC 地址。
                      </div>
                    </div>

                    <div className="database-resource-create-modal__grid">
                      <antd.Form.Item
                        label="主机"
                        name="host"
                        rules={[
                          {
                            validator: (_, value) =>
                              validateStructuredInput(value, '请输入主机地址'),
                          },
                        ]}
                      >
                        <antd.Input placeholder="127.0.0.1" />
                      </antd.Form.Item>

                      <antd.Form.Item
                        label="端口"
                        name="port"
                        rules={[
                          {
                            validator: (_, value) =>
                              validateStructuredInput(
                                value,
                                '请输入 1-65535 之间的端口',
                                isValidPort,
                              ),
                          },
                        ]}
                      >
                        <antd.Input placeholder={getDefaultPort(selectedDatabaseType)} />
                      </antd.Form.Item>

                      {selectedDatabaseType === 'oracle' ? (
                        <antd.Form.Item
                          label="服务名"
                          name="oracleServiceName"
                          className="database-resource-create-modal__grid-span-2"
                          rules={[
                            {
                              validator: (_, value) =>
                                validateStructuredInput(value, '请输入服务名'),
                            },
                          ]}
                        >
                          <antd.Input placeholder="例如：ORCLPDB1" />
                        </antd.Form.Item>
                      ) : (
                        <antd.Form.Item
                          label="数据库名"
                          name="databaseName"
                          className="database-resource-create-modal__grid-span-2"
                          rules={[
                            {
                              validator: (_, value) =>
                                validateStructuredInput(value, '请输入数据库名'),
                            },
                          ]}
                        >
                          <antd.Input placeholder="例如：demo" />
                        </antd.Form.Item>
                      )}

                      <antd.Form.Item
                        label="用户名"
                        name="username"
                        rules={[{ required: true, message: '请输入用户名' }]}
                      >
                        <antd.Input placeholder="数据库账号" />
                      </antd.Form.Item>

                      <antd.Form.Item
                        label="密码"
                        name="password"
                        rules={[{ required: true, message: '请输入密码' }]}
                      >
                        <antd.Input.Password placeholder="数据库密码" />
                      </antd.Form.Item>
                    </div>
                  </div>
                ) : (
                  <div className="database-resource-create-modal__grid">
                    <antd.Form.Item
                      label="用户名"
                      name="username"
                      rules={[{ required: true, message: '请输入用户名' }]}
                    >
                      <antd.Input placeholder="数据库账号" />
                    </antd.Form.Item>

                    <antd.Form.Item
                      label="密码"
                      name="password"
                      rules={[{ required: true, message: '请输入密码' }]}
                    >
                      <antd.Input.Password placeholder="数据库密码" />
                    </antd.Form.Item>
                  </div>
                )}

                {structuredConnectionSupported ? (
                  <div className="database-resource-create-modal__params">
                    <div className="database-resource-create-modal__params-header">
                      <div>
                        <div className="database-resource-create-modal__preview-label">
                          连接参数
                        </div>
                        <div className="database-resource-create-modal__params-help">
                          参数会自动拼进 JDBC 地址，支持新增、删除和修改。
                        </div>
                      </div>
                      {!isViewMode ? (
                        <antd.Button
                          type="text"
                          className="database-resource-create-modal__params-add"
                          icon={<Plus size={14} />}
                          onClick={() => {
                            const currentParams = form.getFieldValue('connectionParams');
                            const nextParams = [
                              ...(Array.isArray(currentParams) ? currentParams : []),
                              { key: '', value: '' },
                            ];
                            syncProgrammaticValues({
                              connectionParams: nextParams,
                            });
                          }}
                        >
                          添加参数
                        </antd.Button>
                      ) : null}
                    </div>

                    <antd.Form.List name="connectionParams">
                      {(fields) => (
                        <div className="database-resource-create-modal__params-list">
                          {fields.length === 0 ? (
                            <div className="database-resource-create-modal__params-empty">
                              当前没有附加连接参数。
                            </div>
                          ) : null}

                          {fields.map((field) => (
                            <div
                              key={field.key}
                              className="database-resource-create-modal__params-row"
                            >
                              <antd.Form.Item
                                label={undefined}
                                name={[field.name, 'key']}
                                className="database-resource-create-modal__params-key"
                              >
                                <antd.Input placeholder="参数名" />
                              </antd.Form.Item>
                              <antd.Form.Item
                                label={undefined}
                                name={[field.name, 'value']}
                                className="database-resource-create-modal__params-value"
                              >
                                <antd.Input placeholder="参数值" />
                              </antd.Form.Item>
                              {!isViewMode ? (
                                <button
                                  type="button"
                                  className="database-resource-create-modal__params-remove"
                                  onClick={() => {
                                    const nextParams =
                                      (
                                        form.getFieldValue('connectionParams') as
                                          | Array<{ key?: string; value?: string }>
                                          | undefined
                                      )?.filter((_, index) => index !== field.name) ?? [];

                                    syncProgrammaticValues({
                                      connectionParams: nextParams,
                                    });
                                  }}
                                  aria-label="删除参数"
                                >
                                  <Trash2 size={14} />
                                </button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      )}
                    </antd.Form.List>
                  </div>
                ) : null}

                {structuredConnectionSupported && !resolvedServiceUrl ? (
                  <div className="database-resource-create-modal__jdbc-placeholder">
                    补全连接配置后会自动生成 JDBC 地址，也可以直接粘贴完整 URL。
                  </div>
                ) : null}
              </section>

              {!isViewMode && connectionStatus ? (
                <antd.Alert
                  showIcon
                  type={connectionStatus.type}
                  message={connectionStatus.message}
                />
              ) : null}
            </div>
          </antd.Form>
        </antd.Spin>
      </div>
    </antd.Modal>
  );
}
