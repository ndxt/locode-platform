import { personalApi } from '@/api';
import { setLoginNameItems } from '../form_items';
import type { PersonalUserProps } from '../types';
import PersonalModal from './PersonalModal';

export default function SetLoginName({ userInfo, onOk }: PersonalUserProps) {
  return (
    <PersonalModal
      title="修改登录名"
      width={400}
      items={setLoginNameItems}
      api={(data) =>
        personalApi.changeLoginName({
          userCode: userInfo.userCode,
          loginName: data.loginName,
          verifyChannel: data.verifyChannel,
          verifyCode: data.verifyCode,
        })
      }
      initialData={() => ({
        userName: userInfo.userName,
        oldLoginName: userInfo.loginName,
        verifyChannel: 'P',
      })}
      onOk={onOk}
    />
  );
}
