import { DatabaseOutlined, UnlockOutlined } from '@ant-design/icons';
import { Button, message, Popconfirm, Space, Tooltip } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { appApi } from '@/api';
import {
  type FormRef,
  type TableRef,
  DictSelect,
  Form,
  Modal,
  Table,
  UserSelect,
} from '@/components';
import SetDatabase from '@/pages/database/operation/SetDatabase';
import SetDict from '@/pages/dict/operation/SetDict';
import { resolveUserInfo, useStore } from '@/store';
import { dispenseDatabaseColumns, dispenseDictColumns } from '../columns';
import { setDispenseItems } from '../form_items';
import type {
  AppApiPayload,
  AppResourceRow,
  ApplicationRow,
  CreatorEditorProps,
  DispenseAction,
  SetDispenseProps,
  ServiceTypeCellProps,
  UnlockOperationProps,
} from '../types';
import PullDispense from './PullDispense';

function readPayload<T>(response: unknown): AppApiPayload<T> {
  return (((response as { data?: AppApiPayload<T> })?.data ?? response) as AppApiPayload<T>) ?? {};
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

export default function SetDispense({ app, onOk }: SetDispenseProps) {
  const formRef = useRef<FormRef>(null);
  const databaseRef = useRef<TableRef>(null);
  const dictRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<ApplicationRow>(app);
  const [databaseList, setDatabaseList] = useState<AppResourceRow[]>([]);
  const [dictList, setDictList] = useState<AppResourceRow[]>([]);
  const disabledCreators = useMemo(() => [formData.creator], [formData.creator]);
  const disabledDatabases = useMemo(
    () => databaseList.map((item) => String(item.serviceId ?? item.resourceId ?? '')),
    [databaseList],
  );
  const disabledDictionaries = useMemo(
    () => dictList.map((item) => String(item.catalogCode ?? item.resourceId ?? '')),
    [dictList],
  );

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
    const { code, data } = readPayload<ApplicationRow>(response);
    setFormData(code === 0 && data ? data : app);
    read();
    await nextFrame();
    await Promise.all([reloadDatabase(), reloadDict()]);
  };

  const transfer = async (): Promise<void> => {
    let values: Record<string, unknown>;
    try {
      values = (await formRef.current?.validate()) ?? {};
    } catch {
      return;
    }

    const creator = String(app.creator ?? '');
    const newManagerId = String(values.creator ?? formData.creator ?? '');
    if (!newManagerId || creator === newManagerId) return;

    setLoading(true);
    try {
      const response = await appApi.chgPM({
        applicationId: app.applicationId,
        newManagerId,
      });
      const { code, message: msg } = readPayload(response);
      if (code === 0) {
        message.success('转交成功');
      } else {
        message.error(msg || '转交失败');
      }
    } finally {
      setLoading(false);
    }
  };

  const dispense = async ({ resourceId, resourceType, reload }: DispenseAction): Promise<void> => {
    const nextResourceId = String(resourceId ?? '');
    if (!nextResourceId) return;

    const response = await appApi.addDispense({
      topUnit,
      applicationId: app.applicationId,
      resourceId: nextResourceId,
      resourceType,
      associationType: 'W',
    });
    const { code, message: msg } = readPayload(response);
    if (code === 0) {
      message.success('引入成功');
      await reload();
    } else {
      message.error(msg || '引入失败');
    }
  };

  const unlock = async (row: AppResourceRow, reload: () => Promise<void>): Promise<void> => {
    const applicationId = String(row.applicationId ?? app.applicationId ?? '');
    const resourceId = String(row.resourceId ?? row.serviceId ?? row.catalogCode ?? '');
    if (!applicationId || !resourceId) return;

    const response = await appApi.removeDispense(applicationId, resourceId);
    const { code, message: msg } = readPayload(response);
    if (code === 0) {
      message.success('解除成功');
      await reload();
    } else {
      message.error(msg || '解除失败');
    }
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  onOk?.();
  };

  return (
    <Modal
      title="资源分配"
      width={1000}
      footer={false}
      before={beforeOpen}
      after={afterOpen}
      close={handleClose}
    >
      <Tooltip key="trigger" title="资源分配">
        <DatabaseOutlined className="blue" />
      </Tooltip>
      <Form
        ref={formRef}
        className="inline_form"
        items={setDispenseItems}
        data={formData}
        disabled={loading}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      >
        <CreatorEditor
          key="creator"
          disabled={loading}
          disabledOption={disabledCreators}
          loading={loading}
          onSave={() => void transfer()}
        />
      </Form>

      <div className="application_page__section_title">
        <span>资源配置</span>
        <div className="application_page__section_actions">
          <PullDispense
            app={app}
            resourceType="1"
            disabledData={disabledDatabases}
            onOk={() => void reloadDatabase()}
          />
          <SetDatabase
            onOk={(row) =>
              void dispense({
                resourceId: row?.serviceId,
                resourceType: '1',
                reload: reloadDatabase,
              })
            }
          />
        </div>
      </div>
      <Table
        ref={databaseRef}
        useOrder={false}
        query={appApi.listServices}
        columns={dispenseDatabaseColumns}
      >
        <ServiceTypeCell key="serviceType" />
        <UnlockOperation
          key="operation"
          nameKey="serviceName"
          titlePrefix="解除关联资源"
          onUnlock={(row) => unlock(row, reloadDatabase)}
        />
      </Table>

      <div className="application_page__section_title">
        <span>字典配置</span>
        <div className="application_page__section_actions">
          <PullDispense
            app={app}
            resourceType="2"
            disabledData={disabledDictionaries}
            onOk={() => void reloadDict()}
          />
          <SetDict
            onOk={(row) =>
              void dispense({
                resourceId: row?.catalogCode,
                resourceType: '2',
                reload: reloadDict,
              })
            }
          />
        </div>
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

function CreatorEditor({
  value,
  disabled = false,
  disabledOption = [],
  loading = false,
  onChange,
  onSave,
}: CreatorEditorProps) {
  return (
    <Space.Compact className="application_page__creator">
      <UserSelect
        allowClear={false}
        disabled={disabled}
        disabledOption={disabledOption}
        value={value as string | undefined}
        {...(onChange ? { onChange } : {})}
      />
      <Button className="blue" loading={loading} onClick={onSave}>
        保存
      </Button>
    </Space.Compact>
  );
}

function ServiceTypeCell({ value }: ServiceTypeCellProps) {
  return <DictSelect readonly catalogCode="serviceType" value={value as string | undefined} />;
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
