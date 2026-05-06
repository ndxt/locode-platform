import { CheckOutlined, UserAddOutlined } from '@ant-design/icons';
import { Button, Popconfirm, Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { personalApi, tenantApi } from '@/api';
import { type FormRef, type TableRef, Form, Modal, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { personalTenantColumns } from '../columns';
import { reloadJoinTenantItems } from '../form_items';
import type { JoinTenantProps, TenantOperationProps, TenantRow } from '../types';

export default function JoinTenant({ onOk }: JoinTenantProps) {
  const formRef = useRef<FormRef>(null);
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const reload = async (): Promise<void> => {
    await tableRef.current?.reload(formData);
  };

  const apply = async (row: TenantRow): Promise<void> => {
    const response = await personalApi.applyJoinTenant({
      topUnit: row.topUnit,
      inviterUserCode: info.userCode,
      applyType: 'U',
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success(payload.message || '申请成功');
      await reload();
      onOk?.();
    }
  };

  const afterOpen = (read: () => void): void => {
    read();
    window.setTimeout(() => void reload(), 0);
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="搜索并申请加入租户"
      width={600}
      footer={null}
      after={afterOpen}
      close={handleClose}
    >
      <Button key="trigger" className="green" size="small">
        加入租户
      </Button>
      <Form
        ref={formRef}
        layout="inline"
        items={reloadJoinTenantItems}
        data={formData}
        style={{ marginBottom: 10 }}
        onChange={setFormData}
        onFinish={() => void reload()}
      />
      <Table ref={tableRef} query={tenantApi.listTopUnit} columns={personalTenantColumns}>
        <TenantOperation key="operation" onApply={apply} />
      </Table>
    </Modal>
  );
}

function TenantOperation({ row, onApply }: TenantOperationProps) {
  if (!row) return null;

  if (row.applied) {
    return (
      <Tooltip title="已申请" placement="right">
        <CheckOutlined className="mark_check green" />
      </Tooltip>
    );
  }

  return (
    <Popconfirm
      title={`申请加入租户（${String(row.tenantName ?? '')}）?`}
      onConfirm={() => void onApply(row)}
    >
      <Tooltip title="申请加入" placement="right">
        <UserAddOutlined className="orange" />
      </Tooltip>
    </Popconfirm>
  );
}
