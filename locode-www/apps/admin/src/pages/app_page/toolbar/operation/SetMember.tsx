import { UserAddOutlined } from '@ant-design/icons';
import { Tooltip, message } from 'antd';
import { useRef, useState } from 'react';
import { groupApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import { toolbarItems } from '../../form_items';
import type { SetMemberProps } from '../../types';

export default function SetMember({ disabledOption = [], onOk }: SetMemberProps) {
  const formRef = useRef<FormRef>(null);
  const appInfo = useStore((state) => state.appInfo);
  const userInfo = useStore((state) => state.userInfo);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const submit = async (): Promise<boolean> => {
    await formRef.current?.validate();
    if (disabledOption.includes(formData.userCode)) {
      message.warning('该用户已在项目组中');
      return false;
    }

    const response = await groupApi.add({
      topUnit: resolveUserInfo(userInfo).topUnit,
      groupId: appInfo.applicationId,
      userCode: formData.userCode,
      roleCode: 'developer',
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('添加成功');
      onOk?.();
      return true;
    }
    message.error(payload?.message || '添加失败');
    return false;
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ appName: appInfo.appName || '', userCode: '' });
    read();
  };

  const handleClose = (): void => {
    formRef.current?.reset();
  };

  return (
    <Modal
      title="添加组员"
      width={400}
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Tooltip key="trigger" title="邀请成员" className="invite_action">
        <UserAddOutlined className="blue" />
      </Tooltip>
      <Form
        ref={formRef}
        items={toolbarItems.inviteMemberItems(disabledOption)}
        data={formData}
        labelCol={{ span: 5 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
