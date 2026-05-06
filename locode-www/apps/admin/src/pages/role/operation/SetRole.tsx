import { EditOutlined } from '@ant-design/icons';
import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { appApi, powerApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { addRoleItems, setRoleItems } from '../form_items';
import type { RoleRow, SetRoleProps } from '../types';

export default function SetRole({ row, app, onOk }: SetRoleProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const [options, setOptions] = useState<Array<{ applicationId: string; appName: string }>>([]);
  const [formData, setFormData] = useState<RoleRow>({ topUnit, isValid: 'T' });

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const params = {
      ...formData,
      topUnit,
      roleType: formData.applicationId === 'GD' ? 'D' : 'S',
    };
    const response = row ? await powerApi.setRole(params) : await powerApi.addRole(params);
    const payload = response?.data as
      | { code?: number; data?: RoleRow; message?: string }
      | undefined;
    if (payload?.code === 0) {
      message.success('保存成功');
      onOk(payload.data);
      return true;
    }
    message.error(payload?.message || '保存失败');
    return false;
  };

  const afterOpen = async (read: () => void): Promise<void> => {
    const response = await appApi.list({ topUnit });
    const payload = response?.data as
      | {
          code?: number;
          data?: { objList?: Array<{ applicationId: string; appName: string }> };
        }
      | undefined;
    setOptions([
      { applicationId: 'GD', appName: '租户角色' },
      ...(payload?.code === 0 ? (payload.data?.objList ?? []) : []),
    ]);
    if (row?.roleCode) {
      const roleResponse = await powerApi.getRole({ topUnit, roleCode: row.roleCode });
      const rolePayload = roleResponse?.data as { code?: number; data?: RoleRow } | undefined;
      setFormData(rolePayload?.code === 0 && rolePayload.data ? rolePayload.data : row);
    } else if (app) {
      setFormData({
        topUnit,
        isValid: 'T',
        applicationId: String(app.applicationId ?? ''),
        appName: String(app.appName ?? ''),
      });
    } else {
      setFormData({ topUnit, isValid: 'T', applicationId: 'GD' });
    }
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}角色`}
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      {row ? (
        <EditOutlined key="trigger" className="blue" />
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <Form
        ref={formRef}
        items={app ? addRoleItems : setRoleItems(options)}
        data={formData}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
