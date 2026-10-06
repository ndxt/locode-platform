import { erText, useErLocale, ErDisplayError, erMessage } from '../i18n';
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
  useErLocale();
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
  useErLocale();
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
        get message() {
          return erText('ui.connectionTestPassedYouCanCreateAndBindTheResource');
        },
      });
    } catch (error) {
      setConnectionStatus({
        type: 'error',
        get message() {
          return error instanceof Error && error.message
            ? error.message
            : erText('ui.connectionTestFailedCheckTheConfigurationAndRetry');
        },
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
        get message() {
          return error instanceof Error && error.message
            ? error.message
            : mode === 'edit'
              ? erText('ui.failedToSaveTheConnectionPleaseRetryLater')
              : erText('ui.failedToCreateAndBindTheResourcePleaseRetryLater');
        },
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

      throw new ErDisplayError(erMessage('ui.enterAJDBCConnectionURL'));
    }

    if (!isJdbcServiceUrlValid(jdbcValue)) {
      throw new ErDisplayError(erMessage('ui.enterAValidJDBCURL'));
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
        (mode === 'edit'
          ? erText('ui.editDatabaseConnection')
          : mode === 'view'
            ? erText('ui.resourceInformation')
            : erText('ui.newDatabaseConnection'))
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
              <antd.Button onClick={onCancel}>{erText('ui.close')}</antd.Button>
            </div>
          ) : (
            <>
              <antd.Button onClick={onCancel} disabled={isBusy}>
                {erText('ui.cancel')}
              </antd.Button>
              <div className="database-resource-create-modal__footer-actions">
                <antd.Button
                  className="database-resource-create-modal__test-button"
                  onClick={() => void handleTest()}
                  disabled={!canRunConnectionActions || isSubmitting}
                  loading={isTestingConnection}
                >
                  {erText('ui.testConnection')}
                </antd.Button>
                <antd.Button
                  type="primary"
                  onClick={() => void handleCreate()}
                  disabled={!canRunConnectionActions || isTestingConnection}
                  loading={isSubmitting}
                >
                  {submitLabel ??
                    (mode === 'edit' ? erText('ui.saveChanges2') : erText('ui.createAndBind'))}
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
                  <div className="database-resource-create-modal__section-title">
                    {erText('ui.basicInformation')}
                  </div>
                </div>

                <div className="database-resource-create-modal__grid">
                  <antd.Form.Item
                    label={erText('ui.connectionName')}
                    name="serviceName"
                    rules={[
                      {
                        required: true,
                        get message() {
                          return erText('ui.enterAConnectionName');
                        },
                      },
                    ]}
                  >
                    <antd.Input placeholder={erText('ui.exampleLocalPostgreSQL')} />
                  </antd.Form.Item>

                  <antd.Form.Item
                    label={erText('ui.databaseType')}
                    name="dbtype"
                    rules={[
                      {
                        required: true,
                        get message() {
                          return erText('ui.selectADatabaseType');
                        },
                      },
                    ]}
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
                    label={erText('ui.notes')}
                    name="serviceDesc"
                    className="database-resource-create-modal__grid-span-2"
                  >
                    <antd.Input.TextArea
                      autoSize={{ minRows: 1, maxRows: 2 }}
                      placeholder={erText('ui.optionalDistinguishPurposesOrEnvironments')}
                    />
                  </antd.Form.Item>
                </div>
              </section>

              <section className="database-resource-create-modal__section">
                <div className="database-resource-create-modal__section-header">
                  <div className="database-resource-create-modal__section-title">
                    {erText('ui.connectionInformation')}
                  </div>
                </div>

                <div className="database-resource-create-modal__jdbc">
                  <div className="database-resource-create-modal__jdbc-header">
                    <div className="database-resource-create-modal__preview-label">
                      {erText('ui.jdbcConnection')}
                    </div>
                    <div className="database-resource-create-modal__jdbc-help">
                      {erText('ui.pasteACompleteURLExample')}
                      {databaseTypeHint.example}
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
                      <div className="database-resource-create-modal__preview-label">
                        {erText('ui.connectionConfiguration')}
                      </div>
                      <div className="database-resource-create-modal__assist-help">
                        {erText('ui.changesHereUpdateTheJDBCURLAbove')}
                      </div>
                    </div>

                    <div className="database-resource-create-modal__grid">
                      <antd.Form.Item
                        label={erText('ui.host')}
                        name="host"
                        rules={[
                          {
                            validator: (_, value) =>
                              validateStructuredInput(value, erText('ui.enterAHostAddress')),
                          },
                        ]}
                      >
                        <antd.Input placeholder="127.0.0.1" />
                      </antd.Form.Item>

                      <antd.Form.Item
                        label={erText('ui.port')}
                        name="port"
                        rules={[
                          {
                            validator: (_, value) =>
                              validateStructuredInput(
                                value,
                                erText('ui.enterAPortBetween1And65535'),
                                isValidPort,
                              ),
                          },
                        ]}
                      >
                        <antd.Input placeholder={getDefaultPort(selectedDatabaseType)} />
                      </antd.Form.Item>

                      {selectedDatabaseType === 'oracle' ? (
                        <antd.Form.Item
                          label={erText('ui.serviceName')}
                          name="oracleServiceName"
                          className="database-resource-create-modal__grid-span-2"
                          rules={[
                            {
                              validator: (_, value) =>
                                validateStructuredInput(value, erText('ui.enterAServiceName')),
                            },
                          ]}
                        >
                          <antd.Input placeholder={erText('ui.exampleORCLPDB1')} />
                        </antd.Form.Item>
                      ) : (
                        <antd.Form.Item
                          label={erText('ui.databaseName')}
                          name="databaseName"
                          className="database-resource-create-modal__grid-span-2"
                          rules={[
                            {
                              validator: (_, value) =>
                                validateStructuredInput(value, erText('ui.enterADatabaseName')),
                            },
                          ]}
                        >
                          <antd.Input placeholder={erText('ui.exampleDemo')} />
                        </antd.Form.Item>
                      )}

                      <antd.Form.Item
                        label={erText('ui.username')}
                        name="username"
                        rules={[
                          {
                            required: true,
                            get message() {
                              return erText('ui.enterAUsername');
                            },
                          },
                        ]}
                      >
                        <antd.Input placeholder={erText('ui.databaseAccount')} />
                      </antd.Form.Item>

                      <antd.Form.Item
                        label={erText('ui.password')}
                        name="password"
                        rules={[
                          {
                            required: true,
                            get message() {
                              return erText('ui.enterAPassword');
                            },
                          },
                        ]}
                      >
                        <antd.Input.Password placeholder={erText('ui.databasePassword')} />
                      </antd.Form.Item>
                    </div>
                  </div>
                ) : (
                  <div className="database-resource-create-modal__grid">
                    <antd.Form.Item
                      label={erText('ui.username')}
                      name="username"
                      rules={[
                        {
                          required: true,
                          get message() {
                            return erText('ui.enterAUsername');
                          },
                        },
                      ]}
                    >
                      <antd.Input placeholder={erText('ui.databaseAccount')} />
                    </antd.Form.Item>

                    <antd.Form.Item
                      label={erText('ui.password')}
                      name="password"
                      rules={[
                        {
                          required: true,
                          get message() {
                            return erText('ui.enterAPassword');
                          },
                        },
                      ]}
                    >
                      <antd.Input.Password placeholder={erText('ui.databasePassword')} />
                    </antd.Form.Item>
                  </div>
                )}

                {structuredConnectionSupported ? (
                  <div className="database-resource-create-modal__params">
                    <div className="database-resource-create-modal__params-header">
                      <div>
                        <div className="database-resource-create-modal__preview-label">
                          {erText('ui.connectionParameters')}
                        </div>
                        <div className="database-resource-create-modal__params-help">
                          {erText('ui.parametersAreAddedToTheJDBCURLAutomaticallyYouCanAddRemove')}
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
                          {erText('ui.addParameter')}
                        </antd.Button>
                      ) : null}
                    </div>

                    <antd.Form.List name="connectionParams">
                      {(fields) => (
                        <div className="database-resource-create-modal__params-list">
                          {fields.length === 0 ? (
                            <div className="database-resource-create-modal__params-empty">
                              {erText('ui.noAdditionalConnectionParameters')}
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
                                <antd.Input placeholder={erText('ui.parameterName')} />
                              </antd.Form.Item>
                              <antd.Form.Item
                                label={undefined}
                                name={[field.name, 'value']}
                                className="database-resource-create-modal__params-value"
                              >
                                <antd.Input placeholder={erText('ui.parameterValue')} />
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
                                  aria-label={erText('ui.removeParameter')}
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
                    {erText('ui.completeTheConnectionConfigurationToGenerateAJDBCURLOrPasteA')}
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
