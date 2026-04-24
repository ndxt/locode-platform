import { CheckOutlined } from '@ant-design/icons';
import { Button, Input, Modal, Space, Tooltip, message } from 'antd';
import { useMemo, useState } from 'react';
import { userApi } from '@/api';
import { Table } from '@/components';
import InviteUser from './InviteUser';
import type { QueryParams, QueryRow, QueryUserProps } from '../types';

export default function QueryUser({ topUnit, unitCode, unitName }: QueryUserProps) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [params, setParams] = useState<QueryParams>({});
  const [data, setData] = useState<QueryRow[]>([]);

  const query = async (): Promise<void> => {
    const hasKeyword = [params.userName, params.loginName, params.phoneNumber, params.emailId]
      .map((item) => String(item ?? '').trim())
      .some(Boolean);
    if (!hasKeyword) {
      message.error('请至少填写一个查询条件');
      return;
    }

    setLoading(true);
    const response = await userApi.exactQueryUser(params);
    const payload = response?.data as
      | {
          code?: number;
          data?: { objList?: QueryRow[] } | QueryRow[];
        }
      | undefined;

    if (payload?.code === 0) {
      const list = Array.isArray(payload.data)
        ? payload.data
        : Array.isArray((payload.data as any)?.objList)
          ? (payload.data as any).objList
          : [];
      setData(
        (list as QueryRow[]).map((item, index) => ({
          ...item,
          key: String(item.userCode ?? index),
          invited: false,
        })),
      );
    } else {
      setData([]);
      message.error(payload?.code ? '查询失败' : '未获取到数据');
    }
    setLoading(false);
  };

  const markInvited = (userCode: string): void => {
    setData((prev) =>
      prev.map((row) =>
        String(row.userCode ?? '') === userCode ? { ...row, invited: true } : row,
      ),
    );
  };

  const columns = useMemo(
    () => [
      { title: '姓名', dataIndex: 'userName' },
      { title: '登录名', dataIndex: 'loginName' },
      { title: '手机', dataIndex: 'phoneNumber' },
      { title: '邮箱', dataIndex: 'emailId' },
      {
        title: '操作',
        dataIndex: 'operation',
        width: 90,
      },
    ],
    [],
  );

  return (
    <>
      <Button onClick={() => setOpen(true)}>邀请</Button>
      <Modal
        title="搜索并邀请用户加入"
        open={open}
        width={1000}
        footer={null}
        onCancel={() => setOpen(false)}
      >
        <Space style={{ marginBottom: 12, width: '100%' }} wrap>
          <Input
            allowClear
            placeholder="姓名"
            style={{ width: 150 }}
            value={params.userName}
            onChange={(event) => setParams((prev) => ({ ...prev, userName: event.target.value }))}
          />
          <Input
            allowClear
            placeholder="登录名"
            style={{ width: 150 }}
            value={params.loginName}
            onChange={(event) => setParams((prev) => ({ ...prev, loginName: event.target.value }))}
          />
          <Input
            allowClear
            placeholder="手机"
            style={{ width: 150 }}
            value={params.phoneNumber}
            onChange={(event) =>
              setParams((prev) => ({ ...prev, phoneNumber: event.target.value }))
            }
          />
          <Input
            allowClear
            placeholder="邮箱"
            style={{ width: 150 }}
            value={params.emailId}
            onChange={(event) => setParams((prev) => ({ ...prev, emailId: event.target.value }))}
          />
          <Button type="primary" onClick={() => void query()}>
            查询
          </Button>
        </Space>

        <Table useOrder={false} loading={loading} data={data} pagination={false} columns={columns}>
          <QueryUserOperation
            key="operation"
            topUnit={topUnit}
            unitCode={unitCode}
            unitName={unitName}
            onInvited={markInvited}
          />
        </Table>
      </Modal>
    </>
  );
}

function QueryUserOperation({
  row,
  topUnit,
  unitCode,
  unitName,
  onInvited,
}: {
  row?: QueryRow;
  topUnit: string;
  unitCode: string;
  unitName: string;
  onInvited: (userCode: string) => void;
}) {
  if (!row) return null;

  return row.invited ? (
    <Tooltip title="已邀请" placement="right">
      <CheckOutlined className="green" />
    </Tooltip>
  ) : (
    <InviteUser
      topUnit={topUnit}
      unitCode={unitCode}
      unitName={unitName}
      row={row}
      onOk={() => onInvited(String(row.userCode ?? ''))}
    />
  );
}
