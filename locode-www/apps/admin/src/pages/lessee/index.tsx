import { DeleteOutlined, UsergroupAddOutlined } from '@ant-design/icons';
import { Avatar, Descriptions, Popconfirm, Space, Tag, message } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fileApi, tenantApi } from '@/api';
import { Empty, Table, UserSelect, type TableRef } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { lesseeAdminColumns } from './columns';
import RemoveTenant from './operation/RemoveTenant';
import SetAdmin from './operation/SetAdmin';
import TransferTenant from './operation/TransferTenant';
import './style.less';
import type { AdminOperationProps, AdminRoleProps, LesseeAdminRow, LesseeRow } from './types';

export default function LesseePage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const dict = useStore((state) => state.dict);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const [current, setCurrent] = useState<LesseeRow>({});
  const [admins, setAdmins] = useState<LesseeAdminRow[]>([]);

  const tenantStatus = useMemo(() => {
    if (current.tenantStatus === 'T') return { text: '正常', color: 'green' };
    if (current.tenantStatus === 'F') return { text: '异常', color: 'red' };
    return { text: '未知', color: 'default' };
  }, [current.tenantStatus]);

  const roleName = (roleCode: unknown): string =>
    String(
      dict.TENANT_ROLE?.find((item) => String(item.dataCode) === String(roleCode))?.dataValue ??
        roleCode ??
        '',
    );

  const reloadAdmin = async (): Promise<void> => {
    const rows = await tableRef.current?.reload();
    setAdmins((rows ?? []) as LesseeAdminRow[]);
  };

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    const response = await tenantApi.get(topUnit);
    const payload = response?.data as { code?: number; data?: LesseeRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setCurrent(payload.data);
    }
    await reloadAdmin();
  };

  const removeAdmin = async (row: LesseeAdminRow): Promise<void> => {
    const userCode = String(row.userCode ?? '');
    if (!topUnit || !userCode) return;
    const response = await tenantApi.removeAdmin(topUnit, userCode);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reloadAdmin();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [topUnit]);

  return (
    <div className="lessee_page panel_div">
      {Object.keys(current).length ? (
        <Descriptions
          items={[
            {
              key: 'logo',
              label: 'Logo',
              children: (
                <Avatar
                  {...(current.logoFileId
                    ? { src: fileApi.preview(String(current.logoFileId)) }
                    : {})}
                  icon={<UsergroupAddOutlined />}
                />
              ),
            },
            { key: 'topUnit', label: '编码', children: String(current.topUnit ?? '') },
            { key: 'tenantName', label: '名称', children: String(current.tenantName ?? '') },
            {
              key: 'ownUser',
              label: '归属人',
              children: <UserSelect value={String(current.ownUser ?? '')} readonly />,
            },
            {
              key: 'tenantStatus',
              label: '状态',
              children: (
                <Tag variant="filled" color={tenantStatus.color}>
                  {tenantStatus.text}
                </Tag>
              ),
            },
            {
              key: 'appNumberLimit',
              label: '应用数量',
              children: String(current.appNumberLimit ?? 0),
            },
            {
              key: 'databaseNumberLimit',
              label: '数据库数量',
              children: String(current.databaseNumberLimit ?? 0),
            },
            {
              key: 'userNumberLimit',
              label: '用户数量',
              children: String(current.userNumberLimit ?? 0),
            },
            {
              key: 'unitNumberLimit',
              label: '机构数量',
              children: String(current.unitNumberLimit ?? 0),
            },
            {
              key: 'dataSpaceLimit',
              label: '数据空间',
              children: String(current.dataSpaceLimit ?? 0),
            },
            {
              key: 'fileSpaceLimit',
              label: '文件空间',
              span: 2,
              children: String(current.fileSpaceLimit ?? 0),
            },
            {
              key: 'tenantDesc',
              label: '描述',
              children: String(current.remarks ?? current.tenantDesc ?? ''),
            },
          ]}
        />
      ) : (
        <Empty className="center" />
      )}
      <div className="title">
        管理员
        <SetAdmin tenant={current} admins={admins} onOk={() => void reloadAdmin()} />
      </div>
      <Table ref={tableRef} query={() => tenantApi.listAdmin(topUnit)} columns={lesseeAdminColumns}>
        <AdminRole key="roleCode" roleName={roleName} />
        <AdminOperation
          key="operation"
          tenant={current}
          admins={admins}
          onReload={reloadAdmin}
          onRemove={removeAdmin}
        />
      </Table>
      {info.tenantRole === 'tenantOwner' ? (
        <div className="warn">
          <TransferTenant row={current} onOk={() => void reload()} />
          <RemoveTenant row={current} />
        </div>
      ) : null}
    </div>
  );
}

function AdminRole({ value, roleName }: AdminRoleProps) {
  return <>{roleName(value)}</>;
}

function AdminOperation({ row, tenant, admins, onReload, onRemove }: AdminOperationProps) {
  if (!row || row.roleCode === 'tenantOwner') return null;

  return (
    <Space size="small">
      <SetAdmin tenant={tenant} row={row} admins={admins} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除（${String(row.userName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  );
}
