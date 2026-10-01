import { useRef, useState } from 'react';
import { Alert, Modal, Table, Tag } from 'antd';
import type { MetadataRelationSnapshot } from '../types';
import type { RelationPublishRow } from '../relation-properties';

export function RelationPublishPanel({
  rows,
  onPublish,
  onPublished,
  onClose,
}: {
  rows: RelationPublishRow[];
  onPublish(row: RelationPublishRow): Promise<MetadataRelationSnapshot>;
  onPublished(edgeId: string, relation: MetadataRelationSnapshot): void;
  onClose(): void;
}) {
  const [selected, setSelected] = useState(
    rows.filter((row) => !row.disabledReason).map((row) => row.key),
  );
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<
    Record<string, { state: 'success' | 'failed'; message: string }>
  >({});
  const locked = useRef(false);
  async function publish() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      for (const row of rows.filter(
        (item) =>
          selected.includes(item.key) &&
          !item.disabledReason &&
          results[item.key]?.state !== 'success',
      )) {
        try {
          const relation = await onPublish(row);
          onPublished(row.key, relation);
          setResults((current) => ({
            ...current,
            [row.key]: { state: 'success', message: '已发布' },
          }));
        } catch (cause) {
          setResults((current) => ({
            ...current,
            [row.key]: {
              state: 'failed',
              message: cause instanceof Error ? cause.message : String(cause),
            },
          }));
          break;
        }
      }
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const pending = rows.some(
    (row) =>
      selected.includes(row.key) && !row.disabledReason && results[row.key]?.state !== 'success',
  );
  return (
    <Modal
      open
      title="发布关联信息"
      width={800}
      okText="发布关联信息"
      confirmLoading={busy}
      okButtonProps={{ disabled: !pending }}
      onOk={() => void publish()}
      onCancel={() => {
        if (!busy) onClose();
      }}
    >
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
            disabled: busy || Boolean(row.disabledReason) || results[row.key]?.state === 'success',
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
                <Tag color={results[row.key]?.state === 'success' ? 'success' : 'error'}>
                  {results[row.key]?.message}
                </Tag>
              ) : (
                (row.disabledReason ?? '待发布')
              ),
          },
        ]}
      />
    </Modal>
  );
}
