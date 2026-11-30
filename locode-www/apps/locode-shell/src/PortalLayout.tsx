import { ConfigProvider, theme } from 'antd';
import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { useCurrentLocale, type SupportedLocale } from '@shenbi/i18n/core';
import footerLogo from '../../../packages/editor-ui/src/assets/centit-locode-footer.png';
import locodeLogo from '../../../packages/editor-ui/src/assets/locode-logo.png';
import { bindPortalHeader } from '../../documents/src/portal-header-client';
import type { PortalAppearance } from '../../documents/src/portal-appearance';
import {
  renderPortalFooter,
  renderPortalHeader,
  reservePortalFooterSpace,
  type PortalSection,
} from '../../documents/src/portal-layout';
import type { DocumentUser } from '../../documents/src/portal-session';
import '../../documents/src/portal-header.css';
import '../../documents/src/brand-footer.css';
import '../../documents/src/portal-theme.css';

const portalAntdThemes = {
  light: {
    inherit: false,
    algorithm: theme.defaultAlgorithm,
    token: { colorPrimary: '#087755', colorBgLayout: '#f6f6f7' },
  },
  dark: {
    inherit: false,
    algorithm: theme.darkAlgorithm,
    token: {
      colorPrimary: '#13936d',
      colorBgBase: '#1b1b1f',
      colorBgContainer: '#202127',
      colorBgElevated: '#202127',
      colorBgLayout: '#1b1b1f',
    },
  },
};

function PortalFooter({ locale }: { locale: SupportedLocale }) {
  const dock = useRef<HTMLDivElement>(null);
  const markup = useMemo(() => ({ __html: renderPortalFooter(locale, footerLogo) }), [locale]);
  useLayoutEffect(() => reservePortalFooterSpace(dock.current!), []);
  return <div className="portal-footer-dock" ref={dock} dangerouslySetInnerHTML={markup} />;
}

export function PortalLayout({
  active,
  appearance,
  base,
  children,
  onUserChange,
  onLogout,
  onAppearanceChange,
}: {
  active: PortalSection;
  appearance: PortalAppearance;
  base: string;
  children: ReactNode;
  onUserChange?: (user: DocumentUser | null) => void;
  onLogout?: () => void;
  onAppearanceChange?: (value: PortalAppearance) => void;
}) {
  const locale = useCurrentLocale();
  const header = useRef<HTMLElement>(null);
  const hostHeader = document.querySelector<HTMLElement>(
    '#public-portal-header[data-portal-host]:not([hidden])',
  );
  const markup = useMemo(
    () => ({
      __html: renderPortalHeader({
        active,
        base,
        logoUrl: locodeLogo,
        locale,
        location: window.location,
      }),
    }),
    [active, base, locale],
  );
  useLayoutEffect(() => {
    if (hostHeader && hostHeader.lang !== locale) {
      hostHeader.innerHTML = markup.__html;
      hostHeader.lang = locale;
    }
    const account = bindPortalHeader(hostHeader ?? header.current!, base, {
      ...(onUserChange ? { onUserChange } : {}),
      ...(onLogout ? { onLogout } : {}),
      ...(onAppearanceChange ? { onAppearanceChange } : {}),
    });
    return () => account.stop();
  }, [base, hostHeader, locale, markup, onLogout, onUserChange, onAppearanceChange]);

  return (
    <ConfigProvider theme={portalAntdThemes[appearance]}>
      <div className="portal-layout">
        {!hostHeader && (
          <header className="portal-header" ref={header} dangerouslySetInnerHTML={markup} />
        )}
        {children}
        {import.meta.env.VITE_SHOW_BRAND_FOOTER !== 'false' && <PortalFooter locale={locale} />}
      </div>
    </ConfigProvider>
  );
}
