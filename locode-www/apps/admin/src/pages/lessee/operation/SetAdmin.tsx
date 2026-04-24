import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useMemo, useRef, useState } from 'react';
import { tenantApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { useStore } from '@/store';
import { setAdminItems } from '../form_items';
import type { LesseeAdminRow, SetAdminProps } from '../types';

export default function SetAdmin({ tenant, row, admins, onOk }: SetAdminProps) {
  const formRef = useRef<FormRef>(null);
  const dict = useStore((state) => state.dict);
  const [formData, setFormData] = useState<LesseeAdminRow>({});
  const isEdit = !!row;
  const roleOptions = useMemo(
    () =>
      (dict.TENANT_ROLE ?? []).map((item) => ({
        value: String(item.dataCode ?? ''),
        label: String(item.dataValue ?? ''),
      })),
    [dict.TENANT_ROLE],
  );
  const items = useMemo(
    () =>
      setAdminItems({
        roleOptions,
        disabledAdmin: admins.map((item) => String(item.userCode ?? '')),
        isEdit,
        roleCode: String(formData.roleCode ?? ''),
      }),
    [admins, formData.roleCode, isEdit, roleOptions],
  );

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const authParams = formData.roleCode === 'orgAdmin' ? formData.authParams : '';
    const response = await tenantApi.setAdmin({
      ...formData,
      groupId: tenant.topUnit,
      topUnit: tenant.topUnit,
      authParams: Array.isArray(authParams) ? authParams.join(',') : authParams,
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk();
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  return (
    <Modal
      title={`${isEdit ? '修改' : '新建'}管理员`}
      width={400}
      before={() => {
        if (!tenant?.topUnit) {
          message.warning('租户信息不存在');
          return false;
        }
        return true;
      }}
      after={(read) => {
        if (row) {
          setFormData({
            ...row,
            authParams:
              typeof row.authParams === 'string' && row.authParams
                ? row.authParams.split(',')
                : Array.isArray(row.authParams)
                  ? row.authParams
                  : [],
          });
        } else {
          setFormData({ topUnit: tenant.topUnit, tenantName: tenant.tenantName, authParams: [] });
        }
        read();
      }}
      close={() => formRef.current?.reset()}
      submit={submit}
    >
      {isEdit ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={items}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
