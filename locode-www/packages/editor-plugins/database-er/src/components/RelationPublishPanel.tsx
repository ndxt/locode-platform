import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Table, Tag } from 'antd';
import type { MetadataRelationSnapshot } from '../types';
import type { RelationPublishRow } from '../relation-properties';

export interface RelationPublishPanelProps {
  rows: RelationPublishRow[];
  onPublish(row: RelationPublishRow): Promise<MetadataRelationSnapshot>;
  onPublished(edgeId: string, relation: MetadataRelationSnapshot): void;
  onClose(): void;
  onBusyChange?: ((busy: boolean) => void) | undefined;
}

export function RelationPublishPanel({
  rows,
  onPublish,
  onPublished,
  onClose,
  onBusyChange,
}: RelationPublishPanelProps) {
  const [selected, setSelected] = useState(
    rows.filter((row) => !row.disabledReason).map((row) => row.key),
  );
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<
    Record<string, { state: 'success' | 'failed' | 'uncertain'; message: string }>
  >({});
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function publish() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    onBusyChange?.(true);
    try {
      for (const row of rows.filter(
        (item) =>
          selected.includes(item.key) &&
          !item.disabledReason &&
          !['success', 'uncertain'].includes(results[item.key]?.state ?? ''),
      )) {
        try {
          const relation = await onPublish(row);
          if (!mounted.current) return;
          onPublished(row.key, relation);
          setResults((current) => ({
            ...current,
            [row.key]: { state: 'success', message: '已发布' },
          }));
        } catch (cause) {
          if (!mounted.current) return;
          const committed = (cause as { committed?: boolean })?.committed === true;
          setResults((current) => ({
            ...current,
            [row.key]: {
              state: committed ? 'uncertain' : 'failed',
              message: committed
                ? `已提交，待核对；请关闭并刷新状态后再发布。${cause instanceof Error ? cause.message : String(cause)}`
                : cause instanceof Error
                  ? cause.message
                  : String(cause),
            },
          }));
          break;
        }
      }
    } finally {
      locked.current = false;
      if (mounted.current) {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  }
  const pending = rows.some(
    (row) =>
      selected.includes(row.key) &&
      !row.disabledReason &&
      !['success', 'uncertain'].includes(results[row.key]?.state ?? ''),
  );
  return (
    <div className="er-relation-publish">
      <Alert
        type="info"
        showIcon
        message="仅发布同数据库的实线关联；重复发布更新已有关系，不创建重复记录。跨数据库关系保留在设计文档中。"
      />
      <Table
        rowKey="key"
        size="small"
        dataSource={rows}
        pagination={{ pageSize: 10 }}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: (keys) => setSelected(keys.map(String)),
          getCheckboxProps: (row) => ({
            disabled:
              busy ||
              Boolean(row.disabledReason) ||
              ['success', 'uncertain'].includes(results[row.key]?.state ?? ''),
          }),
        }}
        columns={[
          { title: '关联名称', dataIndex: 'relationName', render: (name) => name || '未命名关联' },
          { title: '父表', dataIndex: 'parentTableName' },
          { title: '子表', dataIndex: 'childTableName' },
          {
            title: '状态',
            render: (_, row) =>
              results[row.key] ? (
                <Tag
                  color={
                    results[row.key]?.state === 'success'
                      ? 'success'
                      : results[row.key]?.state === 'uncertain'
                        ? 'warning'
                        : 'error'
                  }
                >
                  {results[row.key]?.message}
                </Tag>
              ) : (
                (row.disabledReason ?? '待发布')
              ),
          },
        ]}
      />
      <div className="er-table-operations__footer">
        <span>已选 {selected.length} 条关联</span>
        <div>
          <Button disabled={busy} onClick={onClose}>
            关闭
          </Button>
          <Button
            type="primary"
            disabled={busy || !pending}
            loading={busy}
            onClick={() => void publish()}
          >
            发布关联信息
          </Button>
        </div>
      </div>
    </div>
  );
}
