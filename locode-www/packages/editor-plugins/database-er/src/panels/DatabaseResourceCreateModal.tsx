import React, { useEffect, useMemo, useState } from 'react';
import * as antd from 'antd';
import type { DatabaseResourceCreateInput } from '../types';
import {
  BACKEND_DATABASE_OPTIONS,
  buildDatabaseResourceServiceUrlPreview,
  createInitialDatabaseResourceWizardValues,
  getDatabaseResourceWizardStepTwoFieldNames,
  getDatabaseTypeHint,
  getDefaultPort,
  resolveDatabaseResourceServiceUrl,
  supportsStructuredConnection,
  toDatabaseResourceCreateInput,
  validateDatabaseResourceWizardStepOne,
  validateDatabaseResourceWizardStepTwo,
  type DatabaseResourceWizardFormValues,
} from './database-resource-wizard';

export interface DatabaseResourceCreateModalProps {
  open: boolean;
  onCancel: () => void;
  onTestConnection: (input: DatabaseResourceCreateInput) => Promise<void>;
  onCreateAndBind: (input: DatabaseResourceCreateInput) => Promise<void>;
}

interface ConnectionStatusMessage {
  type: 'success' | 'error' | 'info';
  message: string;
}

function normalizeFormValues(
  values: DatabaseResourceWizardFormValues,
): DatabaseResourceWizardFormValues {
  return {
    ...createInitialDatabaseResourceWizardValues(),
    ...values,
  };
}

export function DatabaseResourceCreateModal({
  open,
  onCancel,
  onTestConnection,
  onCreateAndBind,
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

  useEffect(() => {
    const initialValues = createInitialDatabaseResourceWizardValues();
    if (!open) {
      form.resetFields();
      form.setFieldsValue(initialValues);
      setWizardValues(initialValues);
      setConnectionStatus(undefined);
      setIsTestingConnection(false);
      setIsSubmitting(false);
      return;
    }

    form.setFieldsValue(initialValues);
    setWizardValues(initialValues);
    setConnectionStatus(undefined);
  }, [form, open]);

  const selectedDatabaseType = wizardValues.dbtype ?? 'mysql';
  const databaseTypeHint = useMemo(
    () => getDatabaseTypeHint(selectedDatabaseType),
    [selectedDatabaseType],
  );
  const structuredConnectionSupported = supportsStructuredConnection(selectedDatabaseType);
  const previewServiceUrl = useMemo(
    () => buildDatabaseResourceServiceUrlPreview(wizardValues),
    [wizardValues],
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
  const canRunConnectionActions = stepOneErrors.length === 0 && stepTwoErrors.length === 0;
  const isBusy = isTestingConnection || isSubmitting;

  const handleValuesChange = (
    changedValues: Partial<DatabaseResourceWizardFormValues>,
    allValues: DatabaseResourceWizardFormValues,
  ) => {
    const previousDbType = wizardValues.dbtype;
    let nextValues = normalizeFormValues(allValues);
    const updates: Partial<DatabaseResourceWizardFormValues> = {};

    if (Object.prototype.hasOwnProperty.call(changedValues, 'dbtype')) {
      const nextDbType = changedValues.dbtype;
      const nextDefaultPort = getDefaultPort(nextDbType);
      const previousDefaultPort = getDefaultPort(previousDbType);
      const currentPort = nextValues.port?.trim();

      if (nextDefaultPort && (!currentPort || currentPort === previousDefaultPort)) {
        updates.port = nextDefaultPort;
      }

      if (nextDbType && !supportsStructuredConnection(nextDbType)) {
        updates.advancedMode = true;
      } else if (previousDbType && !supportsStructuredConnection(previousDbType)) {
        updates.advancedMode = false;
      }

      updates.serviceUrlOverride = '';
    }

    if (Object.keys(updates).length > 0) {
      form.setFieldsValue(updates);
      nextValues = {
        ...nextValues,
        ...updates,
      };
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
    const input = await buildValidatedInput();
    if (!input) {
      return;
    }

    setIsSubmitting(true);
    setConnectionStatus(undefined);
    try {
      await onCreateAndBind(input);
    } catch (error) {
      setConnectionStatus({
        type: 'error',
        message:
          error instanceof Error && error.message ? error.message : '创建并绑定失败，请稍后重试。',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <antd.Modal
      open={open}
      title="新建数据库连接"
      width={760}
      destroyOnHidden
      maskClosable={!isBusy}
      keyboard={!isBusy}
      onCancel={() => {
        if (isBusy) {
          return;
        }
        onCancel();
      }}
      footer={
        <div className="database-resource-create-modal__footer">
          <antd.Button onClick={onCancel} disabled={isBusy}>
            取消
          </antd.Button>
          <div className="database-resource-create-modal__footer-actions">
            <antd.Button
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
              创建并绑定
            </antd.Button>
          </div>
        </div>
      }
    >
      <div className="database-resource-create-modal">
        <div className="database-resource-create-modal__hero">
          <div className="database-resource-create-modal__hero-main">
            <div className="database-resource-create-modal__hero-title">
              {databaseTypeHint.title}
            </div>
            <div className="database-resource-create-modal__hero-text">
              {databaseTypeHint.description}
            </div>
          </div>
          <div className="database-resource-create-modal__hero-meta">
            <div className="database-resource-create-modal__hero-tag">
              {structuredConnectionSupported ? '结构化连接' : '高级模式'}
            </div>
            <div className="database-resource-create-modal__hero-example">
              示例：{databaseTypeHint.example}
            </div>
          </div>
        </div>

        <antd.Form<DatabaseResourceWizardFormValues>
          form={form}
          layout="vertical"
          initialValues={createInitialDatabaseResourceWizardValues()}
          onValuesChange={handleValuesChange}
        >
          <div className="database-resource-create-modal__body">
            <section className="database-resource-create-modal__section">
              <div className="database-resource-create-modal__section-header">
                <div className="database-resource-create-modal__section-title">基础信息</div>
                <div className="database-resource-create-modal__section-desc">
                  确定连接名称、类型和用途说明。
                </div>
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
                      label: item.label,
                    }))}
                  />
                </antd.Form.Item>

                <antd.Form.Item
                  label="备注"
                  name="serviceDesc"
                  className="database-resource-create-modal__grid-span-2"
                >
                  <antd.Input.TextArea rows={2} placeholder="可选，用于区分用途或环境" />
                </antd.Form.Item>
              </div>
            </section>

            <section className="database-resource-create-modal__section">
              <div className="database-resource-create-modal__section-header">
                <div className="database-resource-create-modal__section-title">连接信息</div>
                <div className="database-resource-create-modal__section-desc">
                  {structuredConnectionSupported
                    ? '按主机、端口和库名填写，系统会自动生成 JDBC 地址。'
                    : '当前类型没有标准连接模板，请直接填写 JDBC 地址。'}
                </div>
              </div>

              {structuredConnectionSupported ? (
                <div className="database-resource-create-modal__grid">
                  <antd.Form.Item
                    label="主机"
                    name="host"
                    rules={[{ required: true, message: '请输入主机地址' }]}
                  >
                    <antd.Input placeholder="127.0.0.1" />
                  </antd.Form.Item>

                  <antd.Form.Item
                    label="端口"
                    name="port"
                    rules={[
                      { required: true, message: '请输入端口' },
                      {
                        validator: (_, value) =>
                          value &&
                          /^\d+$/.test(value) &&
                          Number(value) >= 1 &&
                          Number(value) <= 65535
                            ? Promise.resolve()
                            : Promise.reject(new Error('请输入 1-65535 之间的端口')),
                      },
                    ]}
                  >
                    <antd.Input placeholder={getDefaultPort(selectedDatabaseType)} />
                  </antd.Form.Item>

                  {selectedDatabaseType === 'oracle' ? (
                    <antd.Form.Item
                      label="服务名"
                      name="oracleServiceName"
                      rules={[{ required: true, message: '请输入服务名' }]}
                      className="database-resource-create-modal__grid-span-2"
                    >
                      <antd.Input placeholder="例如：ORCLPDB1" />
                    </antd.Form.Item>
                  ) : (
                    <antd.Form.Item
                      label="数据库名"
                      name="databaseName"
                      rules={[{ required: true, message: '请输入数据库名' }]}
                      className="database-resource-create-modal__grid-span-2"
                    >
                      <antd.Input placeholder="例如：demo" />
                    </antd.Form.Item>
                  )}
                </div>
              ) : null}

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

              <div className="database-resource-create-modal__preview">
                <div className="database-resource-create-modal__preview-label">JDBC 预览</div>
                <antd.Input
                  readOnly
                  value={
                    resolvedServiceUrl ||
                    previewServiceUrl ||
                    '填写连接信息后自动生成，复杂场景可在高级模式中覆盖'
                  }
                />
              </div>

              <div className="database-resource-create-modal__advanced">
                {structuredConnectionSupported ? (
                  <button
                    type="button"
                    className="database-resource-create-modal__advanced-toggle"
                    onClick={() => {
                      const nextAdvancedMode = !wizardValues.advancedMode;
                      form.setFieldValue('advancedMode', nextAdvancedMode);
                      setWizardValues((previous) => ({
                        ...previous,
                        advancedMode: nextAdvancedMode,
                      }));
                      setConnectionStatus(undefined);
                    }}
                  >
                    <span>{wizardValues.advancedMode ? '收起高级模式' : '展开高级模式'}</span>
                    <span className="database-resource-create-modal__advanced-toggle-text">
                      覆盖 JDBC 预览，处理实例名、额外参数或 SSL 等特殊场景
                    </span>
                  </button>
                ) : (
                  <div className="database-resource-create-modal__advanced-title">高级模式</div>
                )}

                {wizardValues.advancedMode || !structuredConnectionSupported ? (
                  <div className="database-resource-create-modal__advanced-panel">
                    <antd.Form.Item
                      label="JDBC 连接"
                      name="serviceUrlOverride"
                      {...(!structuredConnectionSupported
                        ? { rules: [{ required: true, message: '请输入 JDBC 连接地址' }] }
                        : {})}
                    >
                      <antd.Input placeholder="jdbc:vendor://host:port/database" />
                    </antd.Form.Item>
                    <div className="database-resource-create-modal__advanced-help">
                      当前测试连接和创建并绑定都会优先使用这里填写的 JDBC 地址。
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            {connectionStatus ? (
              <antd.Alert
                showIcon
                type={connectionStatus.type}
                message={connectionStatus.message}
              />
            ) : null}
          </div>
        </antd.Form>
      </div>
    </antd.Modal>
  );
}
