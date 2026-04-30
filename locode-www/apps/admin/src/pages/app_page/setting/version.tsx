import {
  CloudDownloadOutlined,
  CloudUploadOutlined,
  DeleteOutlined,
  ImportOutlined,
} from '@ant-design/icons';
import { Button, Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import dayjs from 'dayjs';
import { useEffect, useRef, useState } from 'react';
import { versionApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { useStore } from '@/store';
import { settingVersionColumns } from '../columns';
import { settingItems } from '../form_items';
import type { MergeStatusProps, VersionOperationProps, VersionRow } from '../types';
import SetVersion from './operation/SetVersion';
import UploadVersion from './operation/UploadVersion';

export default function VersionSetting() {
  const tableRef = useRef<TableRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const applicationId = String(appInfo.applicationId ?? '');
  const [params, setParams] = useState<Record<string, unknown>>({});

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    const currentParams = overrideParams ?? params;
    const createTime = Array.isArray(currentParams.createTime) ? currentParams.createTime : [];
    await tableRef.current?.reload({
      applicationId,
      creator: currentParams.creator,
      '(like)versionLabel_lk': currentParams.versionLabel,
      '(datetime)createTime_gt': createTime[0]
        ? dayjs(createTime[0] as dayjs.ConfigType).format('YYYY-MM-DD')
        : '',
      '(nextday)createTime_lt': createTime[1]
        ? dayjs(createTime[1] as dayjs.ConfigType).format('YYYY-MM-DD')
        : '',
    });
  };

  const syncVersion = async (): Promise<void> => {
    const response = await versionApi.sync({ applicationId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('同步成功');
      await reload();
    }
  };

  useEffect(() => {
    void reload();
  }, [applicationId]);

  return (
    <>
      <Form
        layout="inline"
        items={settingItems.reloadVersionItems((nextData) => void reload(nextData))}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <Space key="operation" size="small">
          <SetVersion onOk={() => void reload()} />
          <UploadVersion onOk={() => void reload()} />
          <Popconfirm title="执行Git同步？" onConfirm={() => void syncVersion()}>
            <Button className="orange">Git同步</Button>
          </Popconfirm>
        </Space>
      </Form>
      <Table ref={tableRef} query={versionApi.list} columns={settingVersionColumns}>
        <MergeStatus key="mergeStatus" />
        <VersionOperation key="operation" applicationId={applicationId} onReload={reload} />
      </Table>
    </>
  );
}

function MergeStatus({ value }: MergeStatusProps) {
  if (value === 'B') return <Tag color="processing">合并中</Tag>;
  if (value === 'Y') return <Tag color="success">已合并</Tag>;
  return <Tag color="default">待处理</Tag>;
}

function VersionOperation({ row, applicationId, onReload }: VersionOperationProps) {
  if (!row) return null;
  const versionId = String(row.versionId ?? '');

  const importDraft = async (): Promise<void> => {
    const response = await versionApi.importDraft({ applicationId, versionId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) message.success('导入开发成功');
  };

  const importPublished = async (): Promise<void> => {
    const response = await versionApi.importPublished({ applicationId, versionId });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) message.success('导入发布成功');
  };

  const download = async (): Promise<void> => {
    const response = await versionApi.downloadPath(versionId);
    const payload = response?.data as { code?: number; data?: string } | undefined;
    if (payload?.code === 0 && payload.data) window.open(payload.data, '_blank');
  };

  const remove = async (): Promise<void> => {
    const response = await versionApi.remove(versionId);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await onReload();
    }
  };

  return (
    <Space size="small">
      <Tooltip title="下载">
        <CloudDownloadOutlined className="blue" onClick={() => void download()} />
      </Tooltip>
      <Popconfirm
        title={`导入版本（${String(row.versionLabel ?? '')}）？`}
        onConfirm={() => void importDraft()}
      >
        <Tooltip title="导入版本到开发环境">
          <ImportOutlined className="orange" />
        </Tooltip>
      </Popconfirm>
      <Popconfirm
        title={`导入版本（${String(row.versionLabel ?? '')}）？`}
        onConfirm={() => void importPublished()}
      >
        <Tooltip title="导入版本到运行环境">
          <CloudUploadOutlined className="blue" />
        </Tooltip>
      </Popconfirm>
      <Popconfirm
        title={`删除（${String(row.versionLabel ?? '')}）？`}
        onConfirm={() => void remove()}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
