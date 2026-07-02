export function createReactPageTemplate(name = 'React Page PoC'): string {
  return `type ReactPageProps = {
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

export type ScDatavReactPageDemoId = 'demo1' | 'demo2';

export function createScDatavReactPageTemplate(demoId: ScDatavReactPageDemoId): string {
  const componentName = demoId === 'demo1' ? 'ScDatavDemo1' : 'ScDatavDemo2';
  return `import { ${componentName} } from '@shenbi/react-page-sc-datav';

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
  return <${componentName} />;
}
`;
}
