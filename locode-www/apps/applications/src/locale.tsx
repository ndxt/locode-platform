import { useEffect } from 'react';
import { ConfigProvider, Select } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import {
  changeLanguage,
  DEFAULT_LOCALE,
  isSupportedLocale,
  useAntdLocale,
  useCurrentLocale,
  type SupportedLocale,
} from '@shenbi/i18n';
import { applicationsText } from './i18n';

export const APPLICATIONS_LOCALE_KEY = 'locode:applications:locale';

export async function bootstrapApplicationsLocale(): Promise<void> {
  let locale: SupportedLocale = DEFAULT_LOCALE;
  try {
    const saved = localStorage.getItem(APPLICATIONS_LOCALE_KEY);
    if (isSupportedLocale(saved)) locale = saved;
  } catch {
    // A blocked browser store must not prevent signing in.
  }
  await changeLanguage(locale);
}

export async function selectApplicationsLocale(locale: SupportedLocale): Promise<void> {
  try {
    localStorage.setItem(APPLICATIONS_LOCALE_KEY, locale);
  } catch {
    // Language changes remain available when browser storage is blocked.
  }
  await changeLanguage(locale);
}

export function ApplicationsLocaleProvider({ children }: { children: React.ReactNode }) {
  const locale = useCurrentLocale();
  const antdLocale = useAntdLocale();
  useEffect(() => {
    dayjs.locale(locale === 'zh-CN' ? 'zh-cn' : 'en');
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <ConfigProvider locale={antdLocale ?? zhCN} modal={{ mask: { closable: false } }}>
      {children}
    </ConfigProvider>
  );
}

export function configureApplicationsAntdStaticMethods(): void {
  ConfigProvider.config({
    holderRender: (children) => <ApplicationsLocaleProvider>{children}</ApplicationsLocaleProvider>,
  });
}

export function ApplicationsLanguageSelector() {
  const locale = useCurrentLocale();
  return (
    <Select
      aria-label={applicationsText('interfaceLanguage')}
      title={applicationsText('interfaceLanguage')}
      value={locale}
      size="small"
      style={{ minWidth: 112 }}
      options={[
        { value: 'zh-CN', label: '简体中文' },
        { value: 'en-US', label: 'English' },
      ]}
      onChange={(value: SupportedLocale) => void selectApplicationsLocale(value)}
    />
  );
}
