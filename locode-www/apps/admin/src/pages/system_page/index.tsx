import { Outlet } from 'react-router-dom';
import './style.less';

export default function SystemPage() {
  return (
    <div className="system_page">
      <h2 className="title">系统管理</h2>
      <Outlet />
    </div>
  );
}
