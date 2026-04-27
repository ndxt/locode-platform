import { CodeOutlined, DeleteOutlined, DesktopOutlined } from '@ant-design/icons';
import { Image, message, Popconfirm, Space, Tooltip } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { appApi, fileApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { getCache, getImgUrl } from '@/utils';
import { applicationColumns } from './columns';
import { reloadApplicationItems } from './form_items';
import SetApp from './operation/SetApp';
import SetDispense from './operation/SetDispense';
import './style.less';
import type { ApplicationRow, ApplicationSearch } from './types';

export default function ApplicationPage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const [params, setParams] = useState<ApplicationSearch>({});

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    await tableRef.current?.reload({ ...params, topUnit });
  };

  const preview = (row: ApplicationRow): void => {
    const url = appApi.preview(String(row.applicationId ?? ''));
    if (url) window.open(url, '_blank');
  };

  const develop = (row: ApplicationRow): void => {
    const applicationId = String(row.applicationId ?? '');
    if (!applicationId) return;
    window.open(
      `${window.location.origin}${window.location.pathname}#/app/${applicationId}/design`,
      '_blank',
    );
  };

  const toIde = (row: ApplicationRow): void => {
    const applicationId = String(row.applicationId ?? '');
    const rowTopUnit = String(row.topUnit ?? topUnit);
    const token = getCache<string>('accessToken');

    if (!applicationId) {
      message.warning('应用ID不存在，无法进入IDE');
      return;
    }
    if (!rowTopUnit || !token) {
      message.warning('当前登录信息不完整，请重新登录后重试');
      return;
    }

    const url = new URL('/locode/shenbi', window.location.origin);
    url.searchParams.set('id', applicationId);
    url.searchParams.set('unit', rowTopUnit);
    url.searchParams.set('token', token);
    window.open(url.toString(), '_blank');
  };

  const remove = async (row: ApplicationRow): Promise<void> => {
    const applicationId = String(row.applicationId ?? '');
    if (!applicationId) return;

    const response = await appApi.remove(applicationId);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [topUnit]);

  return (
    <div className="application_page panel">
      <div className="application_page__toolbar">
        <Form
          layout="inline"
          items={reloadApplicationItems}
          data={params}
          onChange={setParams}
          onFinish={() => void reload()}
        >
          <SetApp key="operation" onOk={() => void reload()} />
        </Form>
      </div>
      <Table ref={tableRef} query={appApi.list} columns={applicationColumns}>
        <ApplicationLogo key="logoFileId" />
        <ApplicationName key="appName" onPreview={preview} />
        <ApplicationOperation
          key="operation"
          onDevelop={develop}
          onToIde={toIde}
          onReload={reload}
          onRemove={remove}
        />
      </Table>
    </div>
  );
}

function ApplicationLogo({ value }: { value?: unknown }) {
  const logoFileId = String(value ?? '');
  const logoSrc = logoFileId ? fileApi.preview(logoFileId) : getImgUrl('centit_icon.png');

  return (
    <Image
      preview={false}
      src={logoSrc}
      fallback={getImgUrl('centit_icon.png')}
      style={{ maxHeight: 30, width: 'auto' }}
    />
  );
}

function ApplicationName({
  value,
  row,
  onPreview,
}: {
  value?: unknown;
  row?: ApplicationRow;
  onPreview: (row: ApplicationRow) => void;
}) {
  if (!row) return null;

  return (
    <Tooltip title="运行" placement="left">
      <div className="to" onClick={() => onPreview(row)}>
        {String(value ?? '')}
      </div>
    </Tooltip>
  );
}

function ApplicationOperation({
  row,
  onDevelop,
  onToIde,
  onReload,
  onRemove,
}: {
  row?: ApplicationRow;
  onDevelop: (row: ApplicationRow) => void;
  onToIde: (row: ApplicationRow) => void;
  onReload: () => Promise<void>;
  onRemove: (row: ApplicationRow) => Promise<void>;
}) {
  if (!row) return null;

  return (
    <Space size="small">
      <Tooltip title="开发">
        <CodeOutlined className="orange" onClick={() => onDevelop(row)} />
      </Tooltip>
      <Tooltip title="进入IDE">
        <DesktopOutlined className="green" onClick={() => onToIde(row)} />
      </Tooltip>
      <SetDispense app={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除应用（${String(row.appName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
