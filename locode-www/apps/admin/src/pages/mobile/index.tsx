import { CloudDownloadOutlined, DeleteOutlined } from '@ant-design/icons';
import { Popconfirm, Radio, Space, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { fileApi, mobileApi } from '@/api';
import { type TableRef, Table } from '@/components';
import { useStore } from '@/store';
import { mobileColumns } from './columns';
import SetMobile from './operation/SetMobile';
import './style.less';
import type { MobileRow } from './types';

export default function MobilePage() {
  const tableRef = useRef<TableRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const applicationId = String(appInfo?.applicationId ?? 'locode');
  const [apkType, setApkType] = useState('Android');

  const reload = async (): Promise<void> => {
    if (!applicationId) return;
    await tableRef.current?.reload({ apkType, applicationId }, undefined, {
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
  }, [applicationId, apkType]);

  return (
    <div className="mobile_page panel_div">
      <div className="search">
        <Radio.Group value={apkType} onChange={(event) => setApkType(event.target.value)}>
          <Radio value="Android">Android</Radio>
          <Radio value="IOS">IOS</Radio>
        </Radio.Group>
        <SetMobile applicationId={applicationId} onOk={() => void reload()} />
      </div>
      <Table ref={tableRef} query={mobileApi.list} columns={mobileColumns}>
        <MobileOperation key="operation" onRemove={remove} />
      </Table>
    </div>
  );
}

function MobileOperation({
  row,
  onRemove,
}: {
  row?: MobileRow;
  onRemove: (row: MobileRow) => Promise<void>;
}) {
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
