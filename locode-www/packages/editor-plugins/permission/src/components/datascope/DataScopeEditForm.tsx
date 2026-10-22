import { permissionText, usePermissionLocale } from '../../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Form, Input, Modal, Space, Typography, message as antdMessage } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { PermissionDataScopeRecord } from '../../types';
import {
  DATA_SCOPE_PRESETS,
  buildPresetFilterCondition,
  type DataScopePresetId,
} from './data-scope-presets';
import {
  captureDataScopeWriteContext,
  createDataScope,
  updateDataScope,
} from './data-scope-backend';

interface DataScopeFormValues {
  scopeName: string;
  filterCondition: string;
  scopeMemo: string;
  presetTableName: string;
  presetFieldName: string;
}

interface DataScopeEditFormProps {
  context: PluginContext;
  open: boolean;
  /** 编辑中的记录；null 表示新建 */
  editing: PermissionDataScopeRecord | null;
  moduleId: string;
  onCancel: () => void;
  onSaved: () => void;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : permissionText('operationFailed');
}

const PRESET_REGEX = /\[([^\[\]]+)\.([^\[\]]+)\]/;

/**
 * 从已有的 FILTER_CONDITION 中解析表名和字段名，用于回填预设辅助输入框。
 * 匹配 buildPresetFilterCondition 的输出格式：[table.field] …
 */
function parsePresetFromFilterCondition(filterCondition: string): {
  tableName: string;
  fieldName: string;
} {
  const match = PRESET_REGEX.exec(filterCondition ?? '');
  if (!match) {
    return { tableName: '', fieldName: '' };
  }
  return { tableName: match[1]!, fieldName: match[2]! };
}

/**
 * 数据范围定义编辑弹窗：FILTER_CONDITION 可手写，也可用"表名 + 字段名 + 预设"
 * 生成草稿（本人 / 本机构 / 本机构及下级 / 仅下级）。保存由后端做编译校验，
 * 校验失败的本地化错误消息直接展示给配置者。
 */
export function DataScopeEditForm({
  context,
  open,
  editing,
  moduleId,
  onCancel,
  onSaved,
}: DataScopeEditFormProps) {
  const locale = usePermissionLocale();
  const [form] = Form.useForm<DataScopeFormValues>();
  const [saving, setSaving] = useState(false);
  const scope = useMemo(() => ({}), [context.backend, moduleId, open, editing]);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const isEdit = Boolean(editing);
  const modalTitle = isEdit ? permissionText('editDataScope') : permissionText('newDataScope');

  useEffect(() => {
    if (!open) {
      return;
    }
    setSaving(false);
    form.resetFields();
    const preset = editing
      ? parsePresetFromFilterCondition(editing.filterCondition)
      : { tableName: '', fieldName: '' };
    form.setFieldsValue({
      scopeName: editing?.scopeName ?? '',
      filterCondition: editing?.filterCondition ?? '',
      scopeMemo: editing?.scopeMemo ?? '',
      presetTableName: preset.tableName,
      presetFieldName: preset.fieldName,
    });
  }, [open, editing, form]);

  const handlePreset = (presetId: DataScopePresetId, label: string) => {
    const values = form.getFieldsValue();
    const condition = buildPresetFilterCondition(
      values.presetTableName ?? '',
      values.presetFieldName ?? '',
      presetId,
    );
    if (!condition) {
      antdMessage.warning(permissionText('enterThePresetTableAndFieldNamesFirst'));
      return;
    }
    form.setFieldValue('filterCondition', condition);
    antdMessage.info(permissionText('presetDraftGenerated', { label: label }));
  };

  const handleOk = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const writeContext = captureDataScopeWriteContext(context);
      const values = await form.validateFields();
      if (scopeRef.current !== scope) return;
      const record: PermissionDataScopeRecord = {
        optScopeCode: editing?.optScopeCode ?? '',
        moduleId,
        scopeName: values.scopeName.trim(),
        filterCondition: values.filterCondition.trim(),
        scopeMemo: values.scopeMemo?.trim() ?? '',
      };
      if (isEdit && editing) await updateDataScope(writeContext, record);
      else await createDataScope(writeContext, record);
      if (scopeRef.current !== scope) return;
      antdMessage.success(
        isEdit ? permissionText('dataScopeUpdated') : permissionText('dataScopeCreated'),
      );
      onSaved();
    } catch (error) {
      if (
        scopeRef.current === scope &&
        !(error && typeof error === 'object' && 'errorFields' in error)
      )
        antdMessage.error(getErrorMessage(error));
    } finally {
      if (scopeRef.current === scope) setSaving(false);
    }
  };

  return (
    <Modal
      centered
      open={open}
      title={modalTitle}
      width={680}
      confirmLoading={saving}
      onOk={() => void handleOk()}
      onCancel={onCancel}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" autoComplete="off">
        <Form.Item
          name="scopeName"
          label={permissionText('scopeName')}
          rules={[
            { required: true, message: permissionText('enterScopeName') },
            { max: 64, message: permissionText('atMost64Characters') },
          ]}
        >
          <Input
            placeholder={permissionText('forExampleOrdersFromCurrentOrganizationsAndDescendants')}
            maxLength={64}
          />
        </Form.Item>

        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
          {permissionText('quickTemplateEnterTableAndFieldNamesThenSelectAPresetToGenerateAn')}
        </Typography.Text>
        <Space style={{ display: 'flex', marginBottom: 8, gap: 30 }} wrap>
          <Form.Item name="presetTableName" noStyle>
            <Input
              placeholder={permissionText('physicalTableNameSuchAsDdeOrders')}
              style={{ width: 300 }}
            />
          </Form.Item>
          <Form.Item name="presetFieldName" noStyle>
            <Input
              placeholder={permissionText('ownershipFieldSuchAsUnitCode')}
              style={{ width: 300 }}
            />
          </Form.Item>
        </Space>
        <Space wrap style={{ marginBottom: 12 }}>
          {DATA_SCOPE_PRESETS.map((preset) => (
            <a
              key={preset.id}
              role="button"
              tabIndex={0}
              onClick={() => handlePreset(preset.id, preset.label)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  handlePreset(preset.id, preset.label);
                }
              }}
            >
              {preset.label}
            </a>
          ))}
        </Space>

        <Form.Item
          name="filterCondition"
          label={permissionText('filterExpression')}
          extra={permissionText(
            'sQLWHEREFragmentTableNameFieldReferencesColumnsVariableReferencesContextOrganizationSetsMustBe',
          )}
          rules={[
            { required: true, message: permissionText('enterFilterExpression') },
            { max: 1024, message: permissionText('atMost1024CharactersColumnWidthLimit') },
          ]}
        >
          <Input.TextArea
            rows={4}
            maxLength={1024}
            showCount
            placeholder="[dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})"
          />
        </Form.Item>

        <Form.Item name="scopeMemo" label={permissionText('description')}>
          <Input.TextArea
            rows={2}
            maxLength={1024}
            placeholder={permissionText('optionalDescriptionOfThisDataScope')}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
