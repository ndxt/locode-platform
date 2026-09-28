type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    params: Record<string, unknown>;
    pageId?: string;
    appId?: string;
    apiPrefix?: string;
    config?: { baiduMapAk?: string } & Record<string, unknown>;
    externals?: Record<string, unknown>;
    loadExternal?: (specifier: string) => Promise<unknown>;
    assetUrl?: (fileId: string, mode?: 'preview' | 'download') => string;
    request: <T = unknown>(
      path: string,
      options?: {
        method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
        query?: Record<string, unknown>;
        body?: unknown;
        headers?: Record<string, string>;
      },
    ) => Promise<T>;
    gateway: <T = unknown>(
      apiId: string,
      request?: {
        method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
        query?: Record<string, unknown>;
        body?: unknown;
        headers?: Record<string, string>;
        filename?: string;
      },
    ) => Promise<T>;
  };
};

export default function Page({ React, antd, icons, locode }: ReactPageProps) {
  const { Button, Card, Form, Input, Space, Table, Typography } = antd;
  const { Save } = icons;
  const [rows, setRows] = React.useState<Array<{ key: string; name: string }>>([]);

  return (
    <main style={{ padding: 24 }}>
      <Space orientation="vertical" size={16} style={{ width: '100%' }}>
        <Card title="React Page" variant="borderless">
          <Form
            layout="inline"
            onFinish={(values) =>
              setRows((current) => [{ key: String(Date.now()), name: values.name }, ...current])
            }
          >
            <Form.Item name="name" rules={[{ required: true, message: '请输入名称' }]}>
              <Input placeholder="名称" />
            </Form.Item>
            <Button type="primary" htmlType="submit" icon={<Save size={16} />}>
              保存
            </Button>
          </Form>
        </Card>
        <Card title="列表" variant="borderless">
          <Table
            rowKey="key"
            dataSource={rows}
            columns={[{ title: '名称', dataIndex: 'name' }]}
            pagination={false}
          />
          <Typography.Text type="secondary">pageId: {locode.pageId ?? '-'}</Typography.Text>
        </Card>
      </Space>
    </main>
  );
}
