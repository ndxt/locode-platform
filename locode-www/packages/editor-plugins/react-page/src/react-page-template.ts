export function createReactPageTemplate(name = 'React Page PoC'): string {
  return `type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    pageId?: string;
    appId?: string;
    params?: Record<string, unknown>;
    apiPrefix?: string;
    config?: Record<string, unknown>;
    externals?: Record<string, unknown>;
    loadExternal?: (specifier: string) => Promise<unknown>;
    assetUrl?: (fileId: string, mode?: 'preview' | 'download') => string;
    request: <T = unknown>(path: string, options?: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      query?: Record<string, unknown>;
      body?: unknown;
      headers?: Record<string, string>;
    }) => Promise<T>;
    gateway: <T = unknown>(apiId: string, request?: {
      method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      query?: Record<string, unknown>;
      body?: unknown;
      headers?: Record<string, string>;
      filename?: string;
    }) => Promise<T>;
  };
};

export default function Page({ React, antd, locode }: ReactPageProps) {
  const { Button, Card, Typography } = antd;
  const [count, setCount] = React.useState(0);
  const loadRows = React.useCallback(async () => {
    return await locode.gateway('f7a17a323784', {
      method: 'GET',
      query: { pageNo: 1, pageSize: 20 },
    });
  }, [locode]);

  return (
    <main style={{ padding: 24 }}>
      <Card title="${name}">
        <Typography.Text>Count: {count}</Typography.Text>
        <div style={{ marginTop: 16 }}>
          <Button type="primary" onClick={() => setCount(count + 1)}>
            Add
          </Button>
          <Button style={{ marginLeft: 8 }} onClick={() => void loadRows()}>
            Load API
          </Button>
        </div>
      </Card>
    </main>
  );
}
`;
}
