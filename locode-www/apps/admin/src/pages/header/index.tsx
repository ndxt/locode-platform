import { Button, Layout, Space, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { useStore } from '@/store';
import { delCache } from '@/utils';
import './style.less';

export default function HeaderPage() {
  const navigate = useNavigate();
  const userInfo = useStore((state) => state.userInfo);
  const clearSession = useStore((state) => state.clearSession);

  const logout = (): void => {
    delCache('accessToken');
    delCache('userInfo');
    clearSession();
    navigate('/login', { replace: true });
  };

  return (
    <Layout.Header className="header_page">
      <Typography.Text className="header_page__title">Locode Admin React</Typography.Text>
      <Space>
        <Typography.Text className="header_page__user">
          {String(userInfo?.loginName ?? '')}
        </Typography.Text>
        <Button size="small" onClick={logout}>
          退出
        </Button>
      </Space>
    </Layout.Header>
  );
}
