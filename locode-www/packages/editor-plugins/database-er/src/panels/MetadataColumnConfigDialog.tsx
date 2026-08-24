import { useEffect, useMemo, useState } from 'react';
import { Alert, Input, Modal, Select, Switch, Typography } from 'antd';
import {
  normalizeMetadataColumnBehavior,
  type MetadataColumnAutoCreateCondition,
  type MetadataColumnAutoCreateRule,
  type MetadataColumnBehaviorPersistenceFields,
  type MetadataColumnReferenceType,
} from '@shenbi/schema';
import type { ColumnDef } from '../types';

export interface MetadataColumnConfigDialogProps {
  open: boolean;
  column: ColumnDef | null;
  onCancel: () => void;
  onSave: (
    column: ColumnDef,
    values: MetadataColumnBehaviorPersistenceFields,
  ) => void | Promise<void>;
}

const AUTO_CREATE_OPTIONS: Array<{ value: MetadataColumnAutoCreateRule; label: string }> = [
  { value: 'N', label: '无' },
  { value: 'C', label: '常量' },
  { value: 'F', label: '表达式' },
  { value: 'U', label: 'uuid' },
  { value: 'S', label: 'sequence' },
  { value: 'A', label: '自增 ID' },
  { value: 'O', label: '子表顺序号' },
  { value: 'W', label: '雪花算法' },
];

const AUTO_CREATE_CONDITION_OPTIONS: Array<{
  value: MetadataColumnAutoCreateCondition;
  label: string;
}> = [
  { value: 'N', label: '空时生成' },
  { value: 'A', label: '始终生成' },
];

const REFERENCE_TYPE_OPTIONS: Array<{ value: MetadataColumnReferenceType; label: string }> = [
  { value: '0', label: '无' },
  { value: '1', label: '数据字典 / 用户 / 机构' },
  { value: '2', label: 'JSON 表达式' },
  { value: '3', label: 'SQL 语句' },
  { value: '4', label: '复合数据字典' },
];

function readText(value: unknown): string {
  if (value === undefined || value === null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function readBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return ['true', 't', 'y', '1'].includes(value.trim().toLowerCase());
  return fallback;
}

function parseCheckRuleParams(value: string): Record<string, unknown> | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed: unknown = JSON.parse(trimmed);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('校验参数必须是 JSON 对象。');
  }
  return parsed as Record<string, unknown>;
}

export function MetadataColumnConfigDialog({
  open,
  column,
  onCancel,
  onSave,
}: MetadataColumnConfigDialogProps) {
  const initialBehavior = useMemo(
    () =>
      normalizeMetadataColumnBehavior(
        { ...(column?.raw ?? {}), ...(column ?? {}) },
        { propertyName: column?.propertyName, columnName: column?.name },
      ),
    [column],
  );
  const [autoCreateRule, setAutoCreateRule] = useState<MetadataColumnAutoCreateRule>('N');
  const [autoCreateCondition, setAutoCreateCondition] =
    useState<MetadataColumnAutoCreateCondition>('N');
  const [autoCreateParam, setAutoCreateParam] = useState('');
  const [referenceType, setReferenceType] = useState<MetadataColumnReferenceType>('0');
  const [referenceData, setReferenceData] = useState('');
  const [fieldLabelName, setFieldLabelName] = useState('');
  const [columnComment, setColumnComment] = useState('');
  const [sensitiveType, setSensitiveType] = useState('');
  const [checkRuleId, setCheckRuleId] = useState('');
  const [checkRuleParams, setCheckRuleParams] = useState('');
  const [lazyFetch, setLazyFetch] = useState(false);
  const [mandatory, setMandatory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!open) return;
    setAutoCreateRule(initialBehavior.autoCreateRule ?? 'N');
    setAutoCreateCondition(initialBehavior.autoCreateCondition ?? 'N');
    setAutoCreateParam(initialBehavior.autoCreateParam ?? '');
    setReferenceType(initialBehavior.referenceType ?? '0');
    setReferenceData(initialBehavior.referenceData ?? '');
    setFieldLabelName(readText(column?.raw?.fieldLabelName ?? column?.label));
    setColumnComment(readText(column?.raw?.columnComment ?? column?.comment));
    setSensitiveType(readText(column?.raw?.sensitiveType));
    setCheckRuleId(readText(column?.raw?.checkRuleId));
    setCheckRuleParams(readText(column?.raw?.checkRuleParams));
    setLazyFetch(readBoolean(column?.raw?.lazyFetch));
    setMandatory(readBoolean(column?.raw?.mandatory, Boolean(column?.notNull)));
    setSubmitting(false);
    setError(undefined);
  }, [column, initialBehavior, open]);

  const currentBehavior = useMemo(
    () =>
      normalizeMetadataColumnBehavior(
        { referenceType, referenceData },
        { propertyName: column?.propertyName, columnName: column?.name },
      ),
    [column?.name, column?.propertyName, referenceData, referenceType],
  );

  const handleSubmit = async () => {
    if (!column) return;
    if (referenceType !== '0' && !referenceData.trim()) {
      setError('已选择引用类型，请填写引用数据。');
      return;
    }
    setError(undefined);
    let parsedCheckRuleParams: Record<string, unknown> | null;
    try {
      parsedCheckRuleParams = parseCheckRuleParams(checkRuleParams);
    } catch (cause) {
      setError(cause instanceof SyntaxError ? '校验参数不是合法的 JSON。' : (cause as Error).message);
      return;
    }
    setSubmitting(true);
    try {
      await onSave(column, {
        autoCreateRule,
        autoCreateCondition,
        autoCreateParam: autoCreateRule === 'N' ? null : autoCreateParam.trim() || null,
        referenceType,
        referenceData: referenceType === '0' ? null : referenceData.trim(),
        fieldLabelName: fieldLabelName.trim() || null,
        columnComment: columnComment.trim() || null,
        sensitiveType: sensitiveType.trim() || null,
        checkRuleId: checkRuleId.trim() || null,
        checkRuleParams: parsedCheckRuleParams,
        lazyFetch,
        mandatory,
      });
      onCancel();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '元数据字段配置保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`配置元数据字段${column?.name ? ` [ ${column.name} ]` : ''}`}
      okText="保存配置"
      cancelText="取消"
      confirmLoading={submitting}
      maskClosable={!submitting}
      closable={!submitting}
      onCancel={onCancel}
      onOk={() => void handleSubmit()}
      width={820}
    >
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <label>
          <Typography.Text>中文名</Typography.Text>
          <Input
            aria-label="中文名"
            value={fieldLabelName}
            onChange={(event) => setFieldLabelName(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>敏感类型</Typography.Text>
          <Input
            aria-label="敏感类型"
            value={sensitiveType}
            placeholder="可选"
            onChange={(event) => setSensitiveType(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>生成规则</Typography.Text>
          <Select
            aria-label="生成规则"
            value={autoCreateRule}
            options={AUTO_CREATE_OPTIONS}
            onChange={setAutoCreateRule}
            style={{ display: 'block', marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>生成时机</Typography.Text>
          <Select
            aria-label="生成时机"
            value={autoCreateCondition}
            options={AUTO_CREATE_CONDITION_OPTIONS}
            onChange={setAutoCreateCondition}
            style={{ display: 'block', marginTop: 6 }}
          />
        </label>
        <label style={{ gridColumn: '1 / -1' }}>
          <Typography.Text>生成参数</Typography.Text>
          <Input
            aria-label="生成参数"
            value={autoCreateParam}
            placeholder={autoCreateRule === 'F' ? '请输入表达式' : '按生成规则填写，可留空'}
            onChange={(event) => setAutoCreateParam(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>引用类型</Typography.Text>
          <Select
            aria-label="引用类型"
            value={referenceType}
            options={REFERENCE_TYPE_OPTIONS}
            onChange={setReferenceType}
            style={{ display: 'block', marginTop: 6 }}
          />
        </label>
        <div>
          <Typography.Text type="secondary">
            简单数据字典填写字典编码；特殊值 userCode、unitCode 分别映射用户和机构。
          </Typography.Text>
        </div>
        <label style={{ gridColumn: '1 / -1' }}>
          <Typography.Text>引用数据</Typography.Text>
          <Input.TextArea
            aria-label="引用数据"
            value={referenceData}
            disabled={referenceType === '0'}
            rows={4}
            placeholder="例如：orderType、userCode、unitCode，或所选高级引用类型要求的 JSON / SQL"
            onChange={(event) => setReferenceData(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>校验规则 ID</Typography.Text>
          <Input
            aria-label="校验规则 ID"
            value={checkRuleId}
            placeholder="可选"
            onChange={(event) => setCheckRuleId(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label>
          <Typography.Text>校验参数</Typography.Text>
          <Input
            aria-label="校验参数"
            value={checkRuleParams}
            placeholder="可选，可填写 JSON"
            onChange={(event) => setCheckRuleParams(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <label style={{ gridColumn: '1 / -1' }}>
          <Typography.Text>字段备注</Typography.Text>
          <Input.TextArea
            aria-label="字段备注"
            value={columnComment}
            rows={2}
            onChange={(event) => setColumnComment(event.target.value)}
            style={{ marginTop: 6 }}
          />
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Switch aria-label="是否必填" checked={mandatory} onChange={setMandatory} />
          <Typography.Text>是否必填</Typography.Text>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Switch aria-label="延迟加载" checked={lazyFetch} onChange={setLazyFetch} />
          <Typography.Text>延迟加载</Typography.Text>
        </div>
      </div>
      {currentBehavior.reference.displayPropertyName ? (
        <Alert
          type="info"
          showIcon
          style={{ marginTop: 16 }}
          message={`元数据查询将派生显示字段 ${currentBehavior.reference.displayPropertyName}`}
        />
      ) : null}
      {error ? <Alert type="error" showIcon style={{ marginTop: 16 }} message={error} /> : null}
    </Modal>
  );
}
