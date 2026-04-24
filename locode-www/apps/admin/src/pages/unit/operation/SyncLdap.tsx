import { DeleteOutlined, LoadingOutlined, SyncOutlined } from '@ant-design/icons';
import { Button, Modal, Popconfirm, Tooltip, message } from 'antd';
import { useState } from 'react';
import { ldapApi } from '@/api';
import { Table } from '@/components';
import SetSyncLdap from './SetSyncLdap';
import { systemSyncLdapColumns } from '../columns';
import type { LdapRow, SyncLdapProps } from '../types';

export default function SyncLdap({ topUnit }: SyncLdapProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [syncingId, setSyncingId] = useState('');
  const [rows, setRows] = useState<LdapRow[]>([]);

  const load = async (): Promise<void> => {
    if (!topUnit) return;
    setLoading(true);
    const response = await ldapApi.list({ topUnit });
    const payload = response?.data as
      | {
          code?: number;
          data?: { objList?: LdapRow[] } | LdapRow[];
        }
      | undefined;

    if (payload?.code === 0) {
      const list = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray((payload.data as any)?.objList)
          ? (payload.data as any).objList
          : [];
      setRows(
        (list as LdapRow[]).map((item, index) => ({
          ...item,
          key: String(item.directoryId ?? index),
        })),
      );
    } else {
      setRows([]);
      message.error('加载 LDAP 目录失败');
    }
    setLoading(false);
  };

  const remove = async (directoryId: string): Promise<void> => {
    const response = await ldapApi.remove(directoryId);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await load();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  const sync = async (row: LdapRow): Promise<void> => {
    const directoryId = String(row.directoryId ?? '');
    if (!directoryId) return;
    setSyncingId(directoryId);
    const response = await ldapApi.sync({ id: directoryId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '同步成功');
    } else {
      message.error(payload?.message || '同步失败');
    }
    setSyncingId('');
  };

  return (
    <>
      <Button
        className="orange"
        onClick={() => {
          setOpen(true);
          void load();
        }}
      >
        同步用户和机构
      </Button>
      <Modal
        title="同步用户和机构"
        width={760}
        open={open}
        footer={null}
        onCancel={() => setOpen(false)}
      >
        <div style={{ textAlign: 'right', marginBottom: 10 }}>
          <SetSyncLdap topUnit={topUnit} onOk={() => void load()} />
        </div>
        <Table
          useOrder={false}
          loading={loading}
          data={rows}
          pagination={false}
          columns={systemSyncLdapColumns}
        >
          <SyncLdapOperation
            key="operation"
            topUnit={topUnit}
            syncingId={syncingId}
            onReload={load}
            onSync={sync}
            onRemove={remove}
          />
        </Table>
      </Modal>
    </>
  );
}

function SyncLdapOperation({
  row,
  topUnit,
  syncingId,
  onReload,
  onSync,
  onRemove,
}: {
  row?: LdapRow;
  topUnit: string;
  syncingId: string;
  onReload: () => Promise<void>;
  onSync: (row: LdapRow) => Promise<void>;
  onRemove: (directoryId: string) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <>
      <SetSyncLdap topUnit={topUnit} row={row} onOk={() => void onReload()} />
      {syncingId === String(row.directoryId ?? '') ? (
        <LoadingOutlined style={{ cursor: 'wait', marginRight: 8 }} />
      ) : (
        <Popconfirm
          title={`同步（${String(row.directoryName ?? '')}）？`}
          onConfirm={() => void onSync(row)}
        >
          <Tooltip title="同步" placement="right">
            <SyncOutlined className="orange" style={{ marginRight: 8 }} />
          </Tooltip>
        </Popconfirm>
      )}
      <Popconfirm
        title={`删除（${String(row.directoryName ?? '')}）？`}
        onConfirm={() => void onRemove(String(row.directoryId ?? ''))}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </>
  );
}
