import { DeleteOutlined, SendOutlined } from '@ant-design/icons';
import { Popconfirm, Space, Tag, Tooltip, message } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { pageApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { developPageColumns } from '../columns';
import { developPageItems } from '../form_items';
import type { PageOperationProps, PageRow, PublishedProps, ResourceNameProps } from '../types';
import CopyChunk from './operation/CopyChunk';
import SetPage from './operation/SetPage';

export default function PageList() {
  const tableRef = useRef<TableRef>(null);
  const [searchParams] = useSearchParams();
  const moduleId = searchParams.get('moduleId') || '';
  const [params, setParams] = useState<Record<string, unknown>>({});

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    if (!moduleId) return;
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({ moduleId, ...currentParams });
  };

  const publish = async (row: PageRow): Promise<void> => {
    const response = await pageApi.publish(String(row.pageId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('发布成功');
      await reload();
    }
  };

  const remove = async (row: PageRow): Promise<void> => {
    const response = await pageApi.recycle(String(row.pageId ?? ''));
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    }
  };

  useEffect(() => {
    void reload();
  }, [moduleId]);

  return (
    <>
      <Form
        layout="inline"
        items={developPageItems.reloadPageItems}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetPage key="operation" onOk={() => void reload()} />
      </Form>
      <Table ref={tableRef} query={pageApi.query} columns={developPageColumns}>
        <ResourceName key="pageName" />
        <Published key="pageState" />
        <PageOperation key="operation" onPublish={publish} onRemove={remove} onReload={reload} />
      </Table>
    </>
  );
}

function ResourceName({ value }: ResourceNameProps) {
  return (
    <Tooltip title="查看" placement="left">
      <div
        className="to"
        onClick={() => window.open('https://cloud.centit.com/locode/shenbi/?mode=shell')}
      >
        {String(value ?? '')}
      </div>
    </Tooltip>
  );
}

function Published({ row }: PublishedProps<PageRow>) {
  return row?.publishTime ? (
    <Tag variant="filled" color="blue">
      已发布
    </Tag>
  ) : null;
}

function PageOperation({ row, onPublish, onRemove, onReload }: PageOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      {!row.publishTime ? (
        <>
          <SetPage row={row} onOk={() => void onReload()} />
          <CopyChunk type="page" row={row} onOk={() => void onReload()} />
          <Popconfirm
            title={`发布（${String(row.pageName ?? '')}）？`}
            onConfirm={() => void onPublish(row)}
          >
            <Tooltip title="发布">
              <SendOutlined className="orange" />
            </Tooltip>
          </Popconfirm>
        </>
      ) : null}
      <Popconfirm
        title={`删除（${String(row.pageName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
