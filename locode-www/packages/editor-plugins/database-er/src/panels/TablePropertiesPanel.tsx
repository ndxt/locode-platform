import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Select } from 'antd';
import { useDatabaseEditState, type DatabaseEditSession } from '../edit-sessions';
import type { DatabaseResourceSummary, TablePropertyValues } from '../types';
import type { TableManagerEditState } from './TableManager';

interface TablePropertiesPanelProps {
  editSession?: DatabaseEditSession | undefined;
  draftFingerprint?: string | undefined;
  values: TablePropertyValues;
  resourceName: string;
  resourceOptions?: DatabaseResourceSummary[] | undefined;
  canRename: boolean;
  readOnly?: boolean | undefined;
  onSave?:
    | ((values: TablePropertyValues, expectedFingerprint: string) => void | Promise<string | void>)
    | undefined;
  onEditStateChange?: ((state: TableManagerEditState) => void) | undefined;
}

export function TablePropertiesPanel({
  editSession,
  draftFingerprint = '',
  values,
  resourceName,
  resourceOptions,
  canRename,
  readOnly,
  onSave,
  onEditStateChange,
}: TablePropertiesPanelProps) {
  const [draft, setDraft] = useDatabaseEditState(editSession, 'tableProperties', values);
  const [baseline, setBaseline] = useDatabaseEditState(editSession, 'savedTableProperties', values);
  const [fingerprint, setFingerprint] = useDatabaseEditState(
    editSession,
    'tablePropertiesFingerprint',
    draftFingerprint,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const sourceSignature = JSON.stringify([values, draftFingerprint]);
  const appliedSourceRef = useRef<
    { signature: string; session: DatabaseEditSession | undefined } | undefined
  >(undefined);
  useEffect(() => {
    if (dirty || busy) return;
    const applied = appliedSourceRef.current;
    if (applied?.signature === sourceSignature && applied.session === editSession) return;
    appliedSourceRef.current = { signature: sourceSignature, session: editSession };
    setDraft(values);
    setBaseline(values);
    setFingerprint(draftFingerprint);
  }, [sourceSignature, editSession, dirty, busy]);
  useEffect(() => {
    const state = { dirty, saving: busy };
    editSession?.report('properties', state);
    onEditStateChange?.(state);
  }, [dirty, busy, editSession, onEditStateChange]);
  useEffect(
    () => () => {
      editSession?.report('properties', { dirty: false, saving: false });
      onEditStateChange?.({ dirty: false, saving: false });
    },
    [editSession, onEditStateChange],
  );
  const disabled = Boolean(readOnly || !onSave || busy);
  const change = (key: keyof TablePropertyValues, value: string) => {
    setDraft((current) => ({
      ...current,
      [key]: key === 'tableName' ? value.toUpperCase() : value,
    }));
    setError('');
  };
  async function save() {
    if (disabled || !dirty) return;
    if (!draft.tableName.trim()) {
      setError('请输入表名');
      return;
    }
    editSession?.assertWritable();
    setBusy(true);
    setError('');
    try {
      const nextFingerprint = await onSave?.(
        {
          ...draft,
          tableName: canRename ? draft.tableName.trim() : values.tableName,
        },
        fingerprint,
      );
      if (typeof nextFingerprint === 'string') setFingerprint(nextFingerprint);
      setBaseline(draft);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="er-properties-panel">
      <div className="er-properties-panel__fields">
        <label>
          所属数据库
          {canRename && resourceOptions?.length ? (
            <Select<string>
              aria-label="所属数据库"
              value={draft.resourceId ?? ''}
              disabled={disabled}
              options={resourceOptions.map((resource) => ({
                value: resource.serviceId,
                label: resource.serviceName,
              }))}
              onChange={(value) => change('resourceId', value)}
            />
          ) : (
            <Input aria-label="所属数据库" value={resourceName} disabled />
          )}
        </label>
        <label>
          表名
          <Input
            aria-label="表名"
            value={draft.tableName}
            disabled={disabled || !canRename}
            onChange={(event) => change('tableName', event.target.value)}
          />
        </label>
        <label>
          中文名
          <Input
            aria-label="中文名"
            value={draft.tableLabelName}
            disabled={disabled}
            onChange={(event) => change('tableLabelName', event.target.value)}
          />
        </label>
        <label>
          逻辑删除标识
          <Input
            aria-label="逻辑删除标识"
            placeholder="IS_VALID=0,REC_STATUS=D"
            value={draft.deleteTagField}
            disabled={disabled}
            onChange={(event) => change('deleteTagField', event.target.value)}
          />
          <small>列名或属性名，可用逗号或 &amp; 分隔；未指定值时标记为 1。</small>
        </label>
        <label>
          更新版本标识
          <Input
            aria-label="更新版本标识"
            placeholder="VERSION,UPDATE_TIME"
            value={draft.checkVersionField}
            disabled={disabled}
            onChange={(event) => change('checkVersionField', event.target.value)}
          />
          <small>列名或属性名，用逗号分隔；更新时须提交对应旧值。</small>
        </label>
        <div className="er-properties-panel__flags">
          <Checkbox
            disabled={disabled}
            checked={draft.fulltextSearch === 'T'}
            onChange={(event) => change('fulltextSearch', event.target.checked ? 'T' : 'F')}
          >
            全文检索
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={draft.writeOptLog === 'T'}
            onChange={(event) => change('writeOptLog', event.target.checked ? 'T' : 'F')}
          >
            操作日志
          </Checkbox>
        </div>
        <label className="er-properties-panel__description">
          描述
          <Input.TextArea
            aria-label="描述"
            rows={2}
            value={draft.tableComment}
            disabled={disabled}
            onChange={(event) => change('tableComment', event.target.value)}
          />
        </label>
      </div>
      <div className="er-properties-panel__actions">
        <Button
          size="small"
          disabled={!dirty || busy}
          onClick={() => {
            setDraft(baseline);
            setError('');
          }}
        >
          撤销属性修改
        </Button>
        <Button
          size="small"
          type="primary"
          disabled={disabled || !dirty}
          loading={busy}
          onClick={() => void save()}
        >
          保存属性
        </Button>
        {error ? <Alert type="error" message={error} showIcon /> : null}
      </div>
    </div>
  );
}
