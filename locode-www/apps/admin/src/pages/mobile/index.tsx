import { CloudDownloadOutlined, DeleteOutlined } from '@ant-design/icons';
import { Popconfirm, Radio, Space, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { fileApi, mobileApi } from '@/api';
import { type TableRef, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { mobileColumns } from './columns';
import SetMobile from './operation/SetMobile';
import './style.less';
import type { MobileOperationProps, MobileRow } from './types';

export default function MobilePage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [apkType, setApkType] = useState('all');

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    const params: Record<string, unknown> = { topUnit };
    if (apkType !== 'all') params.apkType = apkType;
    await tableRef.current?.reload(params, undefined, {
      sort: 'createTime',
      order: 'desc',
    });
  };

  const remove = async (row: MobileRow): Promise<void> => {
    const apkId = String(row.apkId ?? '');
    if (!apkId) return;
    const response = await mobileApi.remove(apkId);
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
  }, [topUnit, apkType]);

  return (
    <div className="mobile_page panel_div">
      <div className="search">
        <Radio.Group value={apkType} onChange={(event) => setApkType(event.target.value)}>
          <Radio value="all">所有</Radio>
          <Radio value="Android">Android</Radio>
          <Radio value="iOS">iOS</Radio>
        </Radio.Group>
        <SetMobile onOk={() => void reload()} />
      </div>
      <Table ref={tableRef} query={mobileApi.list} columns={mobileColumns}>
        <MobileOperation key="operation" onRemove={remove} />
      </Table>
    </div>
  );
}

function MobileOperation({ row, onRemove }: MobileOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      <a download href={fileApi.downloadFile(String(row.apkFileId ?? ''))}>
        <CloudDownloadOutlined />
      </a>
      <Popconfirm
        title={`删除（${String(row.apkVersion ?? '')}）？`}
        placement="topRight"
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
