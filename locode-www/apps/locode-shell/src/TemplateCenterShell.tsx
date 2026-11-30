import { ConfigProvider, type ThemeConfig } from 'antd';
import type { ReactNode } from 'react';
import type { PortalAppearance } from '../../documents/src/portal-appearance';
import { PortalLayout } from './PortalLayout';
import type { DocumentUser } from '../../documents/src/portal-session';
import './template-center.css';

const controlTheme: ThemeConfig = {
  token: {
    controlHeight: 40,
    borderRadius: 6,
    fontFamily: '"Segoe UI", "Microsoft YaHei", sans-serif',
  },
  components: {
    Button: { fontWeight: 550, primaryShadow: 'none', defaultShadow: 'none', dangerShadow: 'none' },
    Segmented: {
      itemSelectedBg: 'var(--template-selection)',
      itemSelectedColor: 'var(--portal-pine)',
    },
  },
};

export function TemplateCenterShell({
  appearance,
  onUserChange,
  onAppearanceChange,
  children,
}: {
  appearance: PortalAppearance;
  onAppearanceChange: (value: PortalAppearance) => void;
  onUserChange: (user: DocumentUser | null) => void;
  children: ReactNode;
}) {
  return (
    <div className="template-center" data-appearance={appearance}>
      <PortalLayout
        active="template"
        appearance={appearance}
        base={import.meta.env.BASE_URL}
        onUserChange={onUserChange}
        onAppearanceChange={onAppearanceChange}
      >
        <ConfigProvider theme={controlTheme} button={{ autoInsertSpace: false }}>
          {children}
        </ConfigProvider>
      </PortalLayout>
    </div>
  );
}
