import { Button, Space, Typography } from 'antd';
import { useNavigate } from 'react-router-dom';
import { delCache, getCache } from '@/utils';

export default function HomePage() {
  const navigate = useNavigate();
  const user = getCache<{ loginName?: string }>('userInfo');

  const logout = (): void => {
    delCache('accessToken');
    delCache('userInfo');
    navigate('/login');
  };

  return (
    <div className="center-page">
      <Space direction="vertical" align="center">
        <Typography.Title level={3}>Admin Phase A Ready</Typography.Title>
        <Typography.Text>当前用户：{user?.loginName ?? '未登录'}</Typography.Text>
        <Button onClick={logout}>退出登录</Button>
      </Space>
    </div>
  );
}
