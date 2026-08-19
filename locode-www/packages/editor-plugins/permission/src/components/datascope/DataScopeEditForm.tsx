import { useEffect, useState } from 'react';
import { Form, Input, Modal, Space, Typography, message as antdMessage } from 'antd';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { PermissionDataScopeRecord } from '../../types';
import {
  DATA_SCOPE_PRESETS,
  buildPresetFilterCondition,
  type DataScopePresetId,
} from './data-scope-presets';
import { createDataScope, updateDataScope } from './data-scope-backend';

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
  return error instanceof Error && error.message ? error.message : '操作失败。';
}

const PRESET_REGEX = /\[([^\[\]]+)\.([^\[\]]+)\]/;

/**
 * 从已有的 FILTER_CONDITION 中解析表名和字段名，用于回填预设辅助输入框。
 * 匹配 buildPresetFilterCondition 的输出格式：[table.field] …
 */
function parsePresetFromFilterCondition(
  filterCondition: string,
): { tableName: string; fieldName: string } {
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
  const [form] = Form.useForm<DataScopeFormValues>();
  const [saving, setSaving] = useState(false);
  const isEdit = Boolean(editing);
  const modalTitle = isEdit ? '修改数据范围' : '新建数据范围';

  useEffect(() => {
    if (!open) {
      return;
    }
    form.resetFields();
    const preset = editing ? parsePresetFromFilterCondition(editing.filterCondition) : { tableName: '', fieldName: '' };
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
      antdMessage.warning('请先填写预设用的表名和字段名。');
      return;
    }
    form.setFieldValue('filterCondition', condition);
    antdMessage.info(`已生成“${label}”表达式草稿，可继续手工调整。`);
  };

  const handleOk = async () => {
    const values = await form.validateFields();
    const record: PermissionDataScopeRecord = {
      optScopeCode: editing?.optScopeCode ?? '',
      moduleId,
      scopeName: values.scopeName.trim(),
      filterCondition: values.filterCondition.trim(),
      scopeMemo: values.scopeMemo?.trim() ?? '',
    };
    setSaving(true);
    try {
      if (isEdit && editing) {
        await updateDataScope(context, record);
      } else {
        await createDataScope(context, record);
      }
      antdMessage.success(isEdit ? '数据范围已修改。' : '数据范围已创建。');
      onSaved();
    } catch (error) {
      // 后端保存时校验失败（表达式语法/列存在性等）会抛出带原因的本地化消息
      antdMessage.error(getErrorMessage(error));
    } finally {
      setSaving(false);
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
          label="范围名称"
          rules={[{ required: true, message: '请输入范围名称' }, { max: 64, message: '不超过 64 字符' }]}
        >
          <Input placeholder="如：本机构及下级的订单" maxLength={64} />
        </Form.Item>

        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
          快捷模板：填写表名与字段名后点击预设按钮，生成表达式草稿（仍可手工编辑）。
        </Typography.Text>
        <Space style={{ display: 'flex', marginBottom: 8, gap: 30 }} wrap>
          <Form.Item name="presetTableName" noStyle>
            <Input placeholder="物理表名，如 dde_orders" style={{ width: 300 }} />
          </Form.Item>
          <Form.Item name="presetFieldName" noStyle>
            <Input placeholder="归属字段，如 unit_code" style={{ width: 300 }} />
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
          label="过滤表达式"
          extra="SQL where 片段。[表名.字段] 引用列；{变量} 引用上下文；机构集合须写在 in 的圆括号内。"
          rules={[
            { required: true, message: '请输入过滤表达式' },
            { max: 1024, message: '不超过 1024 字符（列宽限制）' },
          ]}
        >
          <Input.TextArea
            rows={4}
            maxLength={1024}
            showCount
            placeholder="[dde_orders.unit_code] in ({D(userUnits,userUnits++):myUnits})"
          />
        </Form.Item>

        <Form.Item name="scopeMemo" label="说明">
          <Input.TextArea rows={2} maxLength={1024} placeholder="可选，说明该数据范围的用途" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
