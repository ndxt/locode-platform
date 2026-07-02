export function createReactPageTemplate(name = 'React Page PoC'): string {
  return `type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    pageId?: string;
    appId?: string;
    apiPrefix?: string;
    config?: Record<string, unknown>;
    externals?: Record<string, unknown>;
    loadExternal?: (specifier: string) => Promise<unknown>;
    assetUrl?: (fileId: string, mode?: 'preview' | 'download') => string;
  };
};

export default function Page({ React, antd }: ReactPageProps) {
  const { Button, Card, Typography } = antd;
  const [count, setCount] = React.useState(0);

  return (
    <main style={{ padding: 24 }}>
      <Card title="${name}">
        <Typography.Text>Count: {count}</Typography.Text>
        <div style={{ marginTop: 16 }}>
          <Button type="primary" onClick={() => setCount(count + 1)}>
            Add
          </Button>
        </div>
      </Card>
    </main>
  );
}
`;
}
