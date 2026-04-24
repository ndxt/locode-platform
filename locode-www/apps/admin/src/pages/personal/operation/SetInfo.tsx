import { personalApi } from '@/api';
import { setInfoItems } from '../form_items';
import type { PersonalUserProps } from '../types';
import PersonalModal from './PersonalModal';

export default function SetInfo({ userInfo, onOk }: PersonalUserProps) {
  return (
    <PersonalModal
      title="修改资料"
      items={setInfoItems}
      api={personalApi.updateSelf}
      initialData={() => ({ ...userInfo })}
      onOk={onOk}
    />
  );
}
