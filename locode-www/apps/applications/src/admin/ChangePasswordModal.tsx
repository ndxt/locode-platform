import { useState } from 'react';
import { Form, Input, Modal, message } from 'antd';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

interface ChangePasswordForm {
  oldPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const client = new LocodeApiClient();

export function ChangePasswordModal({ open, onClose }: ChangePasswordModalProps) {
  const [form] = Form.useForm<ChangePasswordForm>();
  const [loading, setLoading] = useState(false);

  const handleOk = async () => {
    const values = await form.validateFields();
    setLoading(true);
    try {
      await client.request('/sys/person/changePassword', {
        method: 'PUT',
        body: {
          password: values.oldPassword,
          newPassword: values.newPassword,
        },
      });
      message.success('密码修改成功，请重新登录');
      form.resetFields();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '密码修改失败';
      message.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    form.resetFields();
    onClose();
  };

  return (
    <Modal
      mask={{ blur: true, closable: false }}
      confirmLoading={loading}
      destroyOnHidden
      open={open}
      title="修改密码"
      width={420}
      onCancel={handleCancel}
      onOk={handleOk}
    >
      <Form
        form={form}
        labelCol={{ span: 6 }}
        style={{ marginTop: 20 }}
        wrapperCol={{ span: 16 }}
      >
        <Form.Item
          label="原密码"
          name="oldPassword"
          rules={[{ required: true, message: '请输入原密码' }]}
        >
          <Input.Password autoComplete="current-password" placeholder="请输入原密码" />
        </Form.Item>

        <Form.Item
          label="新密码"
          name="newPassword"
          rules={[
            { required: true, message: '请输入新密码' },
            { min: 6, message: '密码长度不能少于6位' },
          ]}
        >
          <Input.Password autoComplete="new-password" placeholder="请输入新密码（至少6位）" />
        </Form.Item>

        <Form.Item
          dependencies={['newPassword']}
          label="确认密码"
          name="confirmPassword"
          rules={[
            { required: true, message: '请再次输入新密码' },
            ({ getFieldValue }) => ({
              validator(_, value) {
                if (!value || getFieldValue('newPassword') === value) {
                  return Promise.resolve();
                }
                return Promise.reject(new Error('两次输入的密码不一致'));
              },
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" placeholder="请再次输入新密码" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
