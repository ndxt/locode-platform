import { personalApi } from '@/api';
import { setPhoneItems } from '../form_items';
import type { PersonalUserProps } from '../types';
import PersonalModal from './PersonalModal';

export default function SetPhone({ userInfo, onOk }: PersonalUserProps) {
  return (
    <PersonalModal
      title="修改手机号"
      items={setPhoneItems}
      api={personalApi.changePhone}
      initialData={() => ({ ...userInfo, oldPhone: userInfo.phoneNumber })}
      onOk={onOk}
    />
  );
}
