import type { ReactNode } from 'react';
import type { AdminHostInvokeResult, AdminPageModule } from '../types';

interface AdminPageFrameProps {
  pageModule: AdminPageModule | undefined;
  viewId: string;
  icon?: ReactNode | undefined;
  loading: boolean;
  lastInvokeResult?: AdminHostInvokeResult | undefined;
  onRefresh: () => void;
  children: ReactNode;
}

export function AdminPageFrame({
  pageModule,
  viewId,
  icon,
  loading,
  lastInvokeResult,
  onRefresh,
  children,
}: AdminPageFrameProps) {
  const authorizationScope = pageModule?.authorizationScope ?? 'admin';

  return (
    <div className="admin-view">
      <div className="admin-view__shell">
        <div className="admin-view__eyebrow">Admin Workspace</div>
        <div className="admin-view__header">
          {icon ? <div className="admin-view__icon">{icon}</div> : null}
          <div>
            <h1>{pageModule?.label ?? viewId}</h1>
            <p>{pageModule?.description ?? '后台管理功能入口占位。'}</p>
          </div>
          <span className="admin-view__scope">
            {authorizationScope === 'admin' ? '后台鉴权' : '应用鉴权'}
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}
