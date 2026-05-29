import type { AdminViewId } from '../types';
import { findAdminNavigationItem } from './admin-navigation';

interface AdminPlaceholderViewProps {
  viewId: AdminViewId;
}

export function AdminPlaceholderView({ viewId }: AdminPlaceholderViewProps) {
  const item = findAdminNavigationItem(viewId);
  const Icon = item?.icon;

  return (
    <div className="admin-view">
      <div className="admin-view__shell">
        <div className="admin-view__eyebrow">Admin Workspace</div>
        <div className="admin-view__header">
          {Icon ? (
            <div className="admin-view__icon">
              <Icon size={26} />
            </div>
          ) : null}
          <div>
            <h1>{item?.label ?? viewId}</h1>
            <p>{item?.description ?? '后台管理功能入口占位。'}</p>
          </div>
        </div>
        <div className="admin-view__notice">
          <strong>框架占位：</strong>
          当前只验证 IDE 内的后台模式、左侧入口和 tab 切换，不接入旧 admin 业务功能。
        </div>
        <div className="admin-view__cards">
          <div>
            <span>业务边界</span>
            <strong>后台治理</strong>
            <p>独立于页面/API/流程设计，不参与设计器 schema 保存。</p>
          </div>
          <div>
            <span>交互机制</span>
            <strong>IDE Tab</strong>
            <p>复用 workbench tab 打开页面，但语义不是文件编辑。</p>
          </div>
          <div>
            <span>下一阶段</span>
            <strong>宿主命令</strong>
            <p>后续通过 admin.* 命令接接口，不走旧 admin 路由和 axios。</p>
          </div>
        </div>
      </div>
    </div>
  );
}
