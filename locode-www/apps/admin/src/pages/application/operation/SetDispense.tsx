import { DatabaseOutlined, UnlockOutlined } from '@ant-design/icons';
import { Button, Input, message, Popconfirm, Space, Tooltip } from 'antd';
import { useRef, useState } from 'react';
import { appApi } from '@/api';
import { type TableRef, Modal, Table } from '@/components';
import { dispenseDatabaseColumns, dispenseDictColumns } from '../columns';
import type {
  AppResourceRow,
  ApplicationRow,
  SetDispenseProps,
  UnlockOperationProps,
} from '../types';
import PullDispense from './PullDispense';

function readPayload<T>(response: unknown): T | null {
  const payload = (response as { data?: { code?: number; data?: T } })?.data;
  return payload?.code === 0 && payload.data ? payload.data : null;
}

export default function SetDispense({ app, onOk }: SetDispenseProps) {
  const databaseRef = useRef<TableRef>(null);
  const dictRef = useRef<TableRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<ApplicationRow>(app);
  const [databaseList, setDatabaseList] = useState<AppResourceRow[]>([]);
  const [dictList, setDictList] = useState<AppResourceRow[]>([]);

  const reloadDatabase = async (): Promise<void> => {
    const rows = (await databaseRef.current?.reload({ applicationId: app.applicationId })) ?? [];
    setDatabaseList(rows as AppResourceRow[]);
  };

  const reloadDict = async (): Promise<void> => {
    const rows = (await dictRef.current?.reload({ applicationId: app.applicationId })) ?? [];
    setDictList(rows as AppResourceRow[]);
  };

  const beforeOpen = (): boolean => {
    setFormData(app);
    return true;
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    const response = await appApi.get(String(app.applicationId ?? ''));
    setFormData(readPayload<ApplicationRow>(response) ?? app);
    read();
    await Promise.all([reloadDatabase(), reloadDict()]);
  };

  const transfer = async (): Promise<void> => {
    const creator = String(app.creator ?? '');
    const newManagerId = String(formData.creator ?? '');
    if (!newManagerId || creator === newManagerId) return;

    setLoading(true);
    const response = await appApi.chgPM({
      applicationId: app.applicationId,
      newManagerId,
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('转交成功');
      onOk?.();
    } else {
      message.error(payload?.message || '转交失败');
    }
    setLoading(false);
  };

  const unlock = async (row: AppResourceRow, reload: () => Promise<void>): Promise<void> => {
    const applicationId = String(row.applicationId ?? app.applicationId ?? '');
    const resourceId = String(row.resourceId ?? row.serviceId ?? row.catalogCode ?? '');
    if (!applicationId || !resourceId) return;

    const response = await appApi.removeDispense(applicationId, resourceId);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('解除成功');
      await reload();
    } else {
      message.error(payload?.message || '解除失败');
    }
  };

  return (
    <Modal
      title="资源分配"
      width={1000}
      footer={false}
      before={beforeOpen}
      after={afterOpen}
      close={() => {
        onOk?.();
      }}
    >
      <Tooltip key="trigger" title="资源分配">
        <DatabaseOutlined className="blue" />
      </Tooltip>
      <Space.Compact style={{ width: '100%', marginBottom: 12 }}>
        <Input value={String(formData.appName ?? '')} readOnly style={{ maxWidth: 240 }} />
        <Input
          value={String(formData.creator ?? '')}
          disabled={loading}
          placeholder="负责人"
          onChange={(event) => setFormData((prev) => ({ ...prev, creator: event.target.value }))}
        />
        <Button className="blue" loading={loading} onClick={() => void transfer()}>
          保存
        </Button>
      </Space.Compact>

      <div className="application_page__section_title">
        <span>资源配置</span>
        <PullDispense
          app={app}
          resourceType="1"
          disabledData={databaseList.map((item) => String(item.serviceId ?? item.resourceId ?? ''))}
          onOk={() => void reloadDatabase()}
        />
      </div>
      <Table
        ref={databaseRef}
        useOrder={false}
        query={appApi.listServices}
        columns={dispenseDatabaseColumns}
      >
        <UnlockOperation
          key="operation"
          nameKey="serviceName"
          titlePrefix="解除关联资源"
          onUnlock={(row) => unlock(row, reloadDatabase)}
        />
      </Table>

      <div className="application_page__section_title">
        <span>字典配置</span>
        <PullDispense
          app={app}
          resourceType="2"
          disabledData={dictList.map((item) => String(item.catalogCode ?? item.resourceId ?? ''))}
          onOk={() => void reloadDict()}
        />
      </div>
      <Table
        ref={dictRef}
        useOrder={false}
        query={appApi.listDictionaries}
        columns={dispenseDictColumns}
      >
        <UnlockOperation
          key="operation"
          nameKey="catalogName"
          titlePrefix="解除关联字典"
          onUnlock={(row) => unlock(row, reloadDict)}
        />
      </Table>
    </Modal>
  );
}

function UnlockOperation({ row, nameKey, titlePrefix, onUnlock }: UnlockOperationProps) {
  if (!row) return null;

  return (
    <Popconfirm
      title={`${titlePrefix}（${String(row[nameKey] ?? '')}）？`}
      onConfirm={() => void onUnlock(row)}
    >
      <Tooltip title="解除关联" placement="right">
        <UnlockOutlined className="red" />
      </Tooltip>
    </Popconfirm>
  );
}
