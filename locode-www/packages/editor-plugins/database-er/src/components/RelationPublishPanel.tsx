import { erText, useErLocale } from '../i18n';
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
  useErLocale();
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
            [row.key]: {
              state: 'success',
              get message() {
                return erText('ui.published');
              },
            },
          }));
        } catch (cause) {
          if (!mounted.current) return;
          const committed = (cause as { committed?: boolean })?.committed === true;
          setResults((current) => ({
            ...current,
            [row.key]: {
              state: committed ? 'uncertain' : 'failed',
              get message() {
                return committed
                  ? erText(
                      'ui.submittedVerificationIsPendingCloseAndRefreshTheStatusBeforePublishingAgain',
                      { value1: cause instanceof Error ? cause.message : String(cause) },
                    )
                  : cause instanceof Error
                    ? cause.message
                    : String(cause);
              },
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
        message={erText(
          'ui.publishSolidLineRelationsWithinTheSameDatabasePublishingAgainUpdatesExisting',
        )}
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
          {
            title: erText('ui.relationName'),
            dataIndex: 'relationName',
            render: (name) => name || erText('ui.unnamedRelation'),
          },
          { title: erText('ui.parentTable'), dataIndex: 'parentTableName' },
          { title: erText('ui.childTable'), dataIndex: 'childTableName' },
          {
            title: erText('ui.status'),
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
                (row.disabledReason ?? erText('ui.pendingPublication'))
              ),
          },
        ]}
      />
      <div className="er-table-operations__footer">
        <span>
          {erText('ui.selected')}
          {selected.length}
          {erText('ui.relations')}
        </span>
        <div>
          <Button disabled={busy} onClick={onClose}>
            {erText('ui.close')}
          </Button>
          <Button
            type="primary"
            disabled={busy || !pending}
            loading={busy}
            onClick={() => void publish()}
          >
            {erText('ui.publishRelations')}
          </Button>
        </div>
      </div>
    </div>
  );
}
