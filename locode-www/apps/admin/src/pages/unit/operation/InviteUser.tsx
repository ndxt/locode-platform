import { UserAddOutlined } from '@ant-design/icons';
import { message, Tooltip } from 'antd';
import { useRef, useState } from 'react';
import { orgApi } from '@/api';
import { type FormRef, type ModalRef, Form, Modal } from '@/components';
import { inviteUserItems } from '../form_items';
import type { InviteUserProps } from '../types';

export default function InviteUser({ topUnit, unitCode, unitName, row, onOk }: InviteUserProps) {
  const modalRef = useRef<ModalRef>(null);
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Record<string, unknown>>({});

  const open = async (): Promise<void> => {
    setFormData({
      applyType: 'T',
      topUnit,
      unitCode,
      unitName,
      userCode: row.userCode,
      userName: row.userName,
    });
    await modalRef.current?.open();
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await formRef.current?.validate()) ?? {};
      const payload = {
        ...formData,
        ...values,
        applyType: 'T',
        topUnit,
        unitCode,
        unitName,
        userCode: row.userCode,
        userName: row.userName,
      };
      const response = await orgApi.inviteUser(payload);
      const result = response?.data as { code?: number; message?: string } | undefined;
      if (result?.code === 0) {
        message.success(result.message || '邀请成功');
        onOk?.();
        return true;
      }
      message.error(result?.message || '邀请失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <span onClick={() => void open()} style={{ marginRight: 8 }}>
        <Tooltip title="邀请加入" placement="right">
          <UserAddOutlined className="orange" />
        </Tooltip>
      </span>
      <Modal
        ref={modalRef}
        title="邀请用户"
        width={360}
        submit={submit}
        close={async () => {
          setLoading(false);
          formRef.current?.reset();
        }}
      >
        <Form ref={formRef} items={inviteUserItems} data={formData} onChange={setFormData} disabled={loading} />
      </Modal>
    </>
  );
}


