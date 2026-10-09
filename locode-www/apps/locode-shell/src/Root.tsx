import { StrictMode, useEffect } from 'react';
import { ConfigProvider } from 'antd';
import { useAntdLocale, useCurrentLocale } from '@shenbi/i18n';
import { useWorkbenchAntdTheme } from '../../preview/src/useWorkbenchAntdTheme';
import { App } from './App';

export function Root() {
  const antdLocale = useAntdLocale();
  const locale = useCurrentLocale();
  const antdTheme = useWorkbenchAntdTheme();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale} theme={antdTheme}>
        <App />
      </ConfigProvider>
    </StrictMode>
  );
}
