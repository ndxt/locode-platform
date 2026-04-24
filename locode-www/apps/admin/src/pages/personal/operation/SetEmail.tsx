import { personalApi } from '@/api';
import { setEmailItems } from '../form_items';
import type { PersonalUserProps } from '../types';
import PersonalModal from './PersonalModal';

export default function SetEmail({ userInfo, onOk }: PersonalUserProps) {
  return (
    <PersonalModal
      title="修改邮箱"
      items={setEmailItems}
      api={personalApi.changeEmail}
      initialData={() => ({ ...userInfo, oldEmail: userInfo.emailId })}
      onOk={onOk}
    />
  );
}
