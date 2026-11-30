import { useRef, useState } from 'react';
import { Alert, Form, Input, Modal, Select } from 'antd';
import { useLocaleFormErrors } from '@shenbi/i18n';
import { useConnection } from '../core/connection-provider';
import { memberOptions } from '../core/people';
import { imText } from '../i18n';
import type { ChatTarget, Member } from '../types';

export type NewConversation = { type: 'private' } | { type: 'group'; peer?: ChatTarget };

interface Values {
  userCode?: string;
  userCodes?: string[];
  name?: string;
  notice?: string;
}

export function NewConversationDialog({
  mode,
  contacts,
  topUnit,
  onClose,
  onCreated,
}: {
  mode: NewConversation;
  contacts: Member[];
  topUnit: string;
  onClose: () => void;
  onCreated: (target: ChatTarget) => void;
}) {
  const { api } = useConnection();
  const [form] = Form.useForm<Values>();
  useLocaleFormErrors(form);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const submitting = useRef(false);
  const group = mode.type === 'group';
  const peer = group ? mode.peer : undefined;
  const options = memberOptions(contacts.filter(({ userCode }) => userCode !== peer?.id));

  const submit = async (values: Values) => {
    if (!api || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError(undefined);
    try {
      if (group) {
        const created = await api.createGroup({
          topUnit,
          groupName: values.name!.trim(),
          groupNotice: values.notice?.trim() || undefined,
          userCodes: [...new Set([...(peer ? [peer.id] : []), ...(values.userCodes ?? [])])],
        });
        if (!created.groupId) throw new Error(imText('groupIdMissing'));
        onCreated({
          type: 'group',
          id: created.groupId,
          title: created.groupName || values.name!.trim(),
        });
      } else {
        const person = contacts.find(({ userCode }) => userCode === values.userCode);
        if (!person) return;
        await api.openPrivateConversation(person.userCode);
        onCreated({
          type: 'private',
          id: person.userCode,
          title: person.userName || person.userCode,
        });
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : imText(group ? 'groupCouldNotBeCreated' : 'openPrivateFailed'),
      );
    } finally {
      setSaving(false);
      submitting.current = false;
    }
  };

  return (
    <Modal
      centered
      open
      title={imText(group ? 'createGroupChat' : 'newConversation')}
      onCancel={() => {
        if (!submitting.current) onClose();
      }}
      onOk={() => form.submit()}
      confirmLoading={saving}
    >
      {error ? <Alert type="error" showIcon title={error} /> : null}
      <Form form={form} layout="vertical" onFinish={submit} initialValues={{ userCodes: [] }}>
        {group ? (
          <>
            <Form.Item
              label={imText('groupName')}
              name="name"
              rules={[{ required: true, whitespace: true, message: imText('enterGroupName') }]}
            >
              <Input maxLength={100} />
            </Form.Item>
            {peer ? (
              <Form.Item label={imText('currentConversationMember')}>
                <Input value={peer.title} readOnly />
              </Form.Item>
            ) : null}
            <Form.Item
              label={imText('groupMember')}
              name="userCodes"
              rules={
                peer
                  ? []
                  : [{ required: true, type: 'array', min: 1, message: imText('selectMembers') }]
              }
            >
              <Select mode="multiple" showSearch optionFilterProp="label" options={options} />
            </Form.Item>
            <Form.Item name="notice" label={imText('groupNotice')}>
              <Input.TextArea rows={3} maxLength={200} />
            </Form.Item>
          </>
        ) : (
          <Form.Item
            name="userCode"
            label={imText('contact')}
            rules={[{ required: true, message: imText('selectContact') }]}
          >
            <Select showSearch optionFilterProp="label" options={options} />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
