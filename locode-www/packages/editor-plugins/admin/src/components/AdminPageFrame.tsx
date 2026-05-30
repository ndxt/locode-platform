import type { ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { ADMIN_HOST_COMMAND_ID } from '../admin-host';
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

const DOMAIN_LABELS = {
  system: '系统域',
  application: '应用域',
  tenant: '租户域',
  resource: '资源域',
} as const;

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
        <div className="admin-view__notice">
          <strong>框架占位：</strong>
          当前只验证 IDE 内的 admin 页面容器、宿主命令和鉴权边界，不接入旧 admin 业务功能。
        </div>
        <div className="admin-view__module-grid">
          <div>
            <span>业务域</span>
            <strong>{pageModule ? DOMAIN_LABELS[pageModule.businessDomain] : '未知'}</strong>
          </div>
          <div>
            <span>宿主命名空间</span>
            <strong>{pageModule?.hostNamespace ?? '-'}</strong>
          </div>
          <div>
            <span>页面机制</span>
            <strong>Workbench View</strong>
          </div>
        </div>
        <div className="admin-view__toolbar">
          <button type="button" onClick={onRefresh} disabled={loading || !pageModule}>
            <RefreshCw size={14} className={loading ? 'admin-view__spin' : undefined} />
            {loading ? '请求中...' : '模拟刷新'}
          </button>
          <span>命令：{ADMIN_HOST_COMMAND_ID} / 动作：list</span>
        </div>
        {lastInvokeResult ? (
          <div className="admin-view__result">
            <span>{lastInvokeResult.ok ? '宿主命令已接入' : '宿主命令未接入'}</span>
            <code>{lastInvokeResult.reason ?? JSON.stringify(lastInvokeResult.data ?? null)}</code>
          </div>
        ) : null}
        {children}
        <div className="admin-view__capabilities" aria-label="admin 页面能力声明">
          {(pageModule?.capabilities ?? []).map((capability) => (
            <div key={capability.action}>
              <span>{capability.action}</span>
              <strong>{capability.label}</strong>
              <p>{capability.description}</p>
            </div>
          ))}
        </div>
        <div className="admin-view__cards">
          <div>
            <span>业务边界</span>
            <strong>{authorizationScope === 'admin' ? '后台治理' : '应用授权'}</strong>
            <p>与 IDE 设计业务共享 shell，但不参与页面/API/流程 schema 保存。</p>
          </div>
          <div>
            <span>交互机制</span>
            <strong>IDE Workbench Tab</strong>
            <p>复用 IDE tab 和活动栏机制，不引入旧 admin router。</p>
          </div>
          <div>
            <span>接口机制</span>
            <strong>admin.* 命令</strong>
            <p>后续业务页面通过宿主命令接接口，不走旧 admin axios/store。</p>
          </div>
        </div>
        <div className="admin-view__boundary">
          {(pageModule?.boundaryNotes ?? []).map((note) => (
            <span key={note}>{note}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
