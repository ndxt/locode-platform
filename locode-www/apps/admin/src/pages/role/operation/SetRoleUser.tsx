import { Button, message } from 'antd';
import dayjs from 'dayjs';
import type { ConfigType } from 'dayjs';
import { useRef, useState } from 'react';
import { powerApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { setRoleUserItems } from '../form_items';
import type { RoleUserData, SetRoleUserProps } from '../types';

export default function SetRoleUser({ role, disabledUser = [], onOk }: SetRoleUserProps) {
  const formRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const [formData, setFormData] = useState<RoleUserData>({ topUnit });
  const disabledDate = (current: unknown): boolean =>
    !!current && dayjs(current as ConfigType).isBefore(dayjs().startOf('day'));

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    const [obtainDate, secedeDate] = (formData.date ?? []) as ConfigType[];
    const response = await powerApi.addUserRole({
      ...formData,
      topUnit,
      roleCode: role.roleCode,
      obtainDate: obtainDate ? dayjs(obtainDate).format('YYYY-MM-DD') : '',
      secedeDate: secedeDate ? dayjs(secedeDate).format('YYYY-MM-DD') : '',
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

  const afterOpen = (read: () => void): void => {
    setFormData({
      topUnit,
      roleCode: String(role.roleCode ?? ''),
      roleName: String(role.roleName ?? ''),
    });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="新建角色用户"
      width={400}
      after={afterOpen}
      close={handleClose}
      submit={submit}
    >
      <Button key="trigger" className="green">
        新建
      </Button>
      <Form
        ref={formRef}
        items={setRoleUserItems({
          disabledUser: disabledUser.map((item) => String(item.userCode ?? '')),
          disabledDate,
        })}
        data={formData}
        labelCol={{ span: 6 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
