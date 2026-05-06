import { CheckOutlined } from '@ant-design/icons';
import { Button, message, Tooltip } from 'antd';
import { useRef, useState } from 'react';
import { userApi } from '@/api';
import { type FormRef, type TableRef, Form, Modal, Table } from '@/components';
import { queryUserColumns } from '../columns';
import { queryUserItems } from '../form_items';
import type { QueryParams, QueryRow, QueryUserOperationProps, QueryUserProps } from '../types';
import InviteUser from './InviteUser';

export default function QueryUser({ topUnit, unitCode, unitName }: QueryUserProps) {
  const formRef = useRef<FormRef>(null);
  const tableRef = useRef<TableRef>(null);
  const [, forceUpdate] = useState(0);

  const reload = async (): Promise<void> => {
    const values = ((await formRef.current?.validate()) ?? {}) as QueryParams;
    const hasKeyword = [values.userName, values.loginName, values.phoneNumber, values.emailId]
      .map((item) => String(item ?? '').trim())
      .some(Boolean);

    if (!hasKeyword) {
      message.error('请至少填写一个查询条件');
      return;
    }

    await tableRef.current?.reload(values);
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="搜索并邀请用户加入"
      width={1000}
      footer={null}
      close={handleClose}
    >
      <Button key="trigger" className="orange">
        邀请
      </Button>
      <Form
        ref={formRef}
        layout="inline"
        items={queryUserItems}
        style={{ marginBottom: 10 }}
        onFinish={() => void reload()}
      />
      <Table ref={tableRef} query={userApi.exactQueryUser} columns={queryUserColumns}>
        <QueryUserOperation
          key="operation"
          topUnit={topUnit}
          unitCode={unitCode}
          unitName={unitName}
          onInvited={() => forceUpdate((value) => value + 1)}
        />
      </Table>
    </Modal>
  );
}

function QueryUserOperation({
  row,
  topUnit,
  unitCode,
  unitName,
  onInvited,
}: QueryUserOperationProps) {
  if (!row) return null;

  return row.invited ? (
    <Tooltip title="已邀请" placement="right">
      <CheckOutlined className="mark_check green" />
    </Tooltip>
  ) : (
    <InviteUser
      topUnit={topUnit}
      unitCode={unitCode}
      unitName={unitName}
      row={row as QueryRow}
      onOk={() => {
        row.invited = true;
        onInvited();
      }}
    />
  );
}
