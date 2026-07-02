import { ScDatavDemo2 } from '@shenbi/react-page-sc-datav';

type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    pageId?: string;
    appId?: string;
    config?: Record<string, unknown>;
    externals?: Record<string, unknown>;
    loadExternal?: (specifier: string) => Promise<unknown>;
  };
};

export default function Page(_props: ReactPageProps) {
  return <ScDatavDemo2 />;
}
