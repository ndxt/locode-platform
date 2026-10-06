import type { Locale } from 'antd/es/locale';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import { useCurrentLocale } from './locale-hook';

export function useAntdLocale(): Locale {
  const locale = useCurrentLocale();
  return locale === 'en-US' ? enUS : zhCN;
}
