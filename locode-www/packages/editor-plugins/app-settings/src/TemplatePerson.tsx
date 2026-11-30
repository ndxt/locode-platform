import { Button, Space } from 'antd';
import { MessageCircle } from 'lucide-react';

export function TemplatePerson({
  userCode,
  name,
  contactLabel,
  contactText,
  onContact,
  loading,
  disabled,
}: {
  userCode: string;
  name?: string | undefined;
  contactLabel: string;
  contactText?: string;
  onContact?: (() => void) | undefined;
  loading?: boolean | undefined;
  disabled?: boolean | undefined;
}) {
  return (
    <Space size={4}>
      <span>{name?.trim() || userCode}</span>
      {onContact && (
        <Button
          type={contactText ? 'link' : 'text'}
          size="small"
          icon={<MessageCircle size={16} aria-hidden="true" />}
          aria-label={contactLabel}
          title={contactLabel}
          loading={Boolean(loading)}
          disabled={Boolean(disabled)}
          onClick={onContact}
        >
          {contactText}
        </Button>
      )}
    </Space>
  );
}
