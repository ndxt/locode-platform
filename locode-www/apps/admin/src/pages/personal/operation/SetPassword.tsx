import { personalApi } from '@/api';
import { setPasswordItems } from '../form_items';
import type { PersonalPasswordProps } from '../types';
import PersonalModal from './PersonalModal';

export default function SetPassword({ userInfo }: PersonalPasswordProps) {
  return (
    <PersonalModal
      title="修改密码"
      items={setPasswordItems}
      api={personalApi.changePassword}
      initialData={() => ({ ...userInfo })}
    />
  );
}
