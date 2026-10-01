import { normalizeDatabaseIdentifier } from '../table-identity';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Select } from 'antd';
import { EditorDrawer } from '@shenbi/editor-ui/editor-drawer';
import { Settings2, Plus, Trash2, Upload } from 'lucide-react';
import { isCrossDatabaseRelation, relationDetails } from '../relation-properties';
import type { RelationEdge, RelationEdgeData, TableNode } from '../types';

export function RelationManager({
  edge,
  parent,
  child,
  onSave,
  onClose,
  initialHeight,
  onHeightChange,
  readOnly = false,
  onPublish,
  publishDisabledReason,
}: {
  edge: RelationEdge;
  parent: TableNode;
  child: TableNode;
  onSave(values: RelationEdgeData): void;
  onClose(): void;
  initialHeight?: number | undefined;
  onHeightChange?: ((height: number) => void) | undefined;
  readOnly?: boolean;
  onPublish?: (() => Promise<void>) | undefined;
  publishDisabledReason?: string | undefined;
}) {
  const [name, setName] = useState(edge.data?.relationName ?? '');
  const [details, setDetails] = useState(() =>
    Object.entries(relationDetails(edge)).map(([parentColumn, childColumn]) => ({
      parentColumn,
      childColumn,
    })),
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const inputFingerprint = JSON.stringify([name, details]);
  const [savedFingerprint, setSavedFingerprint] = useState(inputFingerprint);
  const dirty = inputFingerprint !== savedFingerprint;
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function save() {
    if (readOnly || locked.current) return;
    if (!name.trim()) {
      setError('请输入关联名称');
      return;
    }
    if (!details.length || details.some((detail) => !detail.parentColumn || !detail.childColumn)) {
      setError('请选择关联两端的字段');
      return;
    }
    if (
      new Set(details.map((detail) => normalizeDatabaseIdentifier(detail.parentColumn))).size !==
        details.length ||
      new Set(details.map((detail) => normalizeDatabaseIdentifier(detail.childColumn))).size !==
        details.length
    ) {
      setError('同一个字段不能重复映射');
      return;
    }
    try {
      onSave({
        relationName: name.trim(),
        relationDetail: Object.fromEntries(
          details.map((detail) => [detail.parentColumn, detail.childColumn]),
        ),
      });
      setSavedFingerprint(inputFingerprint);
      setPublished(false);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }
  const crossDatabase = isCrossDatabaseRelation(edge, [parent, child]);
  async function publish() {
    if (
      !onPublish ||
      readOnly ||
      locked.current ||
      dirty ||
      crossDatabase ||
      uncertain ||
      publishDisabledReason
    )
      return;
    locked.current = true;
    setBusy(true);
    setError('');
    setPublished(false);
    try {
      await onPublish();
      if (mounted.current) setPublished(true);
    } catch (cause) {
      if (mounted.current) {
        setUncertain((cause as { committed?: boolean })?.committed === true);
        setError(cause instanceof Error ? cause.message : String(cause));
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <EditorDrawer
      className="er-table-drawer"
      title={`关联：${parent.data.tableName} → ${child.data.tableName}`}
      initialHeight={initialHeight}
      onHeightChange={onHeightChange}
      onClose={() => {
        if (!locked.current) onClose();
      }}
      tabs={[
        {
          id: 'properties',
          label: (
            <>
              <Settings2 size={14} />
              属性
            </>
          ),
        },
      ]}
      activeTab="properties"
      tabsLabel="关联详情"
    >
      <div className="er-properties-panel" style={{ overflow: 'auto', flex: 1 }}>
        <Alert
          type="info"
          showIcon
          message={
            crossDatabase
              ? '跨数据库关联以虚线显示，仅保存在设计文档中。'
              : '同数据库关联以实线显示，属性保存到设计文档，发布时写入关联元数据。'
          }
        />
        <label>
          关联名称
          <Input
            aria-label="关联名称"
            value={name}
            disabled={readOnly || busy}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div style={{ margin: '12px 0 6px' }}>关联明细列表</div>
        {details.map((detail, index) => (
          <div key={index} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
            <Select<string>
              aria-label={`父表字段 ${index + 1}`}
              style={{ minWidth: 200 }}
              value={detail.parentColumn || ''}
              placeholder={parent.data.tableName}
              disabled={readOnly || busy}
              options={parent.data.columns.map((column) => ({
                value: column.name,
                label: column.name,
              }))}
              onChange={(parentColumn) =>
                setDetails((current) =>
                  current.map((item, row) => (row === index ? { ...item, parentColumn } : item)),
                )
              }
            />
            <span>→</span>
            <Select<string>
              aria-label={`子表字段 ${index + 1}`}
              style={{ minWidth: 200 }}
              value={detail.childColumn || ''}
              placeholder={child.data.tableName}
              disabled={readOnly || busy}
              options={child.data.columns.map((column) => ({
                value: column.name,
                label: column.name,
              }))}
              onChange={(childColumn) =>
                setDetails((current) =>
                  current.map((item, row) => (row === index ? { ...item, childColumn } : item)),
                )
              }
            />
            <Button
              aria-label={`删除关联字段 ${index + 1}`}
              disabled={readOnly || busy}
              icon={<Trash2 size={14} />}
              onClick={() => setDetails((current) => current.filter((_, row) => row !== index))}
            />
          </div>
        ))}
        <div className="er-properties-panel__actions">
          <Button
            disabled={readOnly || busy}
            icon={<Plus size={14} />}
            onClick={() =>
              setDetails((current) => [...current, { parentColumn: '', childColumn: '' }])
            }
          >
            添加关联字段
          </Button>
          <Button type="primary" disabled={readOnly || busy} onClick={save}>
            保存关联属性
          </Button>
          {onPublish && !crossDatabase && (
            <Button
              disabled={readOnly || busy || dirty || uncertain || Boolean(publishDisabledReason)}
              loading={busy}
              icon={<Upload size={14} />}
              onClick={() => void publish()}
            >
              发布当前关联
            </Button>
          )}
        </div>
        {onPublish && !crossDatabase && (dirty || publishDisabledReason) && (
          <Alert
            type="info"
            message={dirty ? '关联属性已修改，请先保存后发布。' : publishDisabledReason}
          />
        )}
        {published && !dirty && <Alert type="success" message="关联已发布" />}
        {uncertain ? (
          <Alert
            type="warning"
            message="关联已提交，结果待核对。请关闭面板并刷新状态后再发布。"
            description={error || undefined}
          />
        ) : error ? (
          <Alert type="error" message={error} />
        ) : null}
      </div>
    </EditorDrawer>
  );
}
