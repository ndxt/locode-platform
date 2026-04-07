import { useState, useEffect } from 'react';
import { message, Table, Tag, Button, Popconfirm, Empty } from 'antd';
import { personApi } from '@/api';

export default () => {
  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState([]);

  const reload = async () => {
    setLoading(true);
    const { code, data } = await personApi.loginInfos();
    if (code === 0) {
      setDataSource(Array.isArray(data) ? data : []);
    }
    setLoading(false);
  };

  const cancelAutoLogin = async (row) => {
    const { code } = await personApi.cancelAutoLogin({
      accessToken: row.accessToken,
      userCode: row.userCode,
    });
    if (code === 0) {
      message.success('已关闭自动登录');
      reload();
    }
  };

  const deleteLoginInfo = async (row) => {
    const { code } = await personApi.deleteLoginInfo({
      accessToken: row.accessToken,
      userCode: row.userCode,
    });
    if (code === 0) {
      message.success('已删除');
      reload();
    }
  };

  const columns = [
    {
      title: '登录时间',
      dataIndex: 'loginTime',
      width: 180,
      render: (v) => (v ? new Date(v).toLocaleString() : '-'),
    },
    {
      title: '登录设备',
      dataIndex: 'loginSource',
      width: 150,
      render: (v) => v || '-',
    },
    {
      title: '验证方式',
      dataIndex: 'loginType',
      width: 120,
      render: (v) => v || '-',
    },
    {
      title: '自动登录',
      dataIndex: 'autoLogin',
      width: 100,
      render: (v) => (v ? <Tag color="green">已开启</Tag> : <Tag>未开启</Tag>),
    },
    {
      title: '操作',
      dataIndex: 'operate',
      width: 200,
      render: (_, row) => (
        <>
          {row.autoLogin && (
            <Popconfirm title="确定关闭自动登录？" onConfirm={() => cancelAutoLogin(row)}>
              <Button type="link" size="small">
                关闭自动登录
              </Button>
            </Popconfirm>
          )}
          <Popconfirm title="确定删除该登录信息？" onConfirm={() => deleteLoginInfo(row)}>
            <Button type="link" size="small" danger>
              删除
            </Button>
          </Popconfirm>
        </>
      ),
    },
  ];

  useEffect(() => {
    reload();
  }, []);

  return (
    <Table
      size="small"
      loading={loading}
      columns={columns}
      dataSource={dataSource}
      rowKey="accessToken"
      locale={{
        emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无登录信息" />,
      }}
      pagination={false}
    />
  );
};
