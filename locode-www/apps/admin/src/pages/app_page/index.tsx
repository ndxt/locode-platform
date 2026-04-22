import { Outlet } from 'react-router-dom';
import './style.less';

export default function AppPage() {
  return (
    <div className="app_page">
      <h2 className="title">应用工作台</h2>
      <Outlet />
    </div>
  );
}
