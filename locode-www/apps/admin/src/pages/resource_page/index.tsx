import { Outlet } from 'react-router-dom';
import './style.less';

export default function ResourcePage() {
  return (
    <div className="resource_page">
      <h2 className="title">资源管理</h2>
      <Outlet />
    </div>
  );
}
