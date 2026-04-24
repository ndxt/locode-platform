import {
  CloudServerOutlined,
  CodeOutlined,
  ReadOutlined,
  VerifiedOutlined,
} from '@ant-design/icons';
import { Menu, type MenuProps } from 'antd';
import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { resolveUserInfo, useStore } from '@/store';
import './style.less';

function getRouteKey(pathname: string): string {
  const key = pathname.split('/').filter(Boolean).at(-1);
  return key && key !== 'resource' ? key : 'database';
}

const items: NonNullable<MenuProps['items']> = [
  { key: 'database', icon: <CloudServerOutlined />, label: '数据与服务' },
  { key: 'dict', icon: <ReadOutlined />, label: '数据字典' },
  { key: 'rule', icon: <VerifiedOutlined />, label: '校验规则' },
  { key: 'formula', icon: <CodeOutlined />, label: '权限表达式' },
];

export default function ResourcePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const prevTopUnit = useRef(topUnit);
  const selectedKey = getRouteKey(location.pathname);

  useEffect(() => {
    if (prevTopUnit.current && topUnit && prevTopUnit.current !== topUnit) {
      window.location.reload();
    }
    prevTopUnit.current = topUnit;
  }, [topUnit]);

  return (
    <div className="resource_page panel">
      <Menu
        items={items}
        mode="inline"
        inlineIndent={10}
        selectedKeys={[selectedKey]}
        onSelect={({ key }) => navigate(`/resource/${key}`)}
      />
      <Outlet />
    </div>
  );
}
