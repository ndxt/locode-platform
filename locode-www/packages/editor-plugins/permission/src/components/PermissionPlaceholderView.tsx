import type React from 'react';
import type { ActivityBarItemIconProps } from '@shenbi/editor-plugin-api';

interface PermissionPlaceholderViewProps {
  icon: React.ComponentType<ActivityBarItemIconProps>;
  title: string;
  description: string;
}

export function PermissionPlaceholderView({
  icon: Icon,
  title,
  description,
}: PermissionPlaceholderViewProps) {
  return (
    <section className="permission-page permission-placeholder">
      <div className="permission-page__breadcrumb">系统设置 / 权限管理 / {title}</div>
      <div className="permission-placeholder__body">
        <div className="permission-placeholder__icon">
          <Icon size={28} />
        </div>
        <div className="permission-placeholder__title">{title}</div>
        <div className="permission-placeholder__description">{description}</div>
      </div>
    </section>
  );
}
