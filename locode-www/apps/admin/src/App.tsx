import { App as AntApp, ConfigProvider, message, notification, theme } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import { useEffect, useMemo } from 'react';
import { RouterProvider } from 'react-router-dom';
import { appRouter } from '@/router';
import { useStore } from '@/store';

import './style.less';

dayjs.locale('zh-cn');

export default function App() {
  const themeDark = useStore((state) => state.themeDark);

  const locale = useMemo(() => zhCN, []);
  const themeConfig = useMemo(
    () => ({
      algorithm: themeDark ? [theme.darkAlgorithm] : [],
      token: {},
    }),
    [themeDark],
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('theme-dark', themeDark);
    root.classList.toggle('theme-light', !themeDark);
    root.dataset.theme = themeDark ? 'dark' : 'light';

    return () => {
      root.classList.remove('theme-dark', 'theme-light');
      delete root.dataset.theme;
    };
  }, [themeDark]);

  useEffect(() => {
    ConfigProvider.config({
      theme: themeConfig,
      holderRender: (children) => (
        <ConfigProvider locale={locale} theme={themeConfig}>
          <AntApp>{children}</AntApp>
        </ConfigProvider>
      ),
    });
    message.config({ top: 30 });
    notification.config({
      duration: 10,
      maxCount: 5,
      placement: 'bottomRight',
    });
  }, [locale, themeConfig]);

  return (
    <ConfigProvider locale={locale} theme={themeConfig}>
      <AntApp>
        <RouterProvider router={appRouter} />
      </AntApp>
    </ConfigProvider>
  );
}
