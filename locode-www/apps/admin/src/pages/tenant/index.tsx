import { UsergroupAddOutlined } from '@ant-design/icons';
import { Avatar, Descriptions, Input, Menu, Pagination, Spin, Tag } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { fileApi, tenantApi } from '@/api';
import { Empty } from '@/components';
import SetQuota from './operation/SetQuota';
import SetTenant from './operation/SetTenant';
import './style.less';
import type { TenantRow } from './types';

export default function TenantPage() {
  const [loading, setLoading] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [data, setData] = useState<TenantRow[]>([]);
  const [selected, setSelected] = useState<TenantRow>({});
  const [page, setPage] = useState({ current: 1, pageSize: 20, total: 0 });

  const tenantStatus = useMemo(() => {
    if (selected.tenantStatus === 'T') return { text: '正常', color: 'green' };
    if (selected.tenantStatus === 'F') return { text: '异常', color: 'red' };
    return { text: '未知', color: 'default' };
  }, [selected.tenantStatus]);

  const loadTenantDetail = async (topUnit: string): Promise<void> => {
    if (!topUnit) return;
    const response = await tenantApi.get(topUnit);
    const payload = response?.data as { code?: number; data?: TenantRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setSelected(payload.data);
    }
  };

  const reload = async (nextPage = page): Promise<void> => {
    setLoading(true);
    setData([]);
    setSelected({});
    const response = await tenantApi.list({
      '(like)tenantName_lk': keyword,
      pageNo: nextPage.current,
      pageSize: nextPage.pageSize,
    });
    const payload = response?.data as
      | { code?: number; data?: { objList?: TenantRow[]; pageDesc?: { totalRows?: number } } }
      | undefined;
    const list = payload?.code === 0 ? (payload.data?.objList ?? []) : [];
    const rows = list.map((item) => ({
      ...item,
      key: String(item.topUnit ?? ''),
      label: String(item.tenantName ?? ''),
    }));
    setData(rows);
    setPage((prev) => ({
      ...prev,
      ...nextPage,
      total: Number(payload?.data?.pageDesc?.totalRows ?? 0),
    }));
    if (rows[0]?.topUnit) {
      await loadTenantDetail(String(rows[0].topUnit));
    }
    setLoading(false);
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <div className="tenant_page panel_div">
      <div className="left">
        <div className="search">
          <Input.Search
            allowClear
            value={keyword}
            placeholder="请输入名称"
            onChange={(event) => setKeyword(event.target.value)}
            onSearch={() => void reload({ ...page, current: 1 })}
          />
          <SetTenant onOk={() => void reload()} />
          <SetQuota row={selected} onOk={() => void reload()} />
        </div>
        {loading ? (
          <Spin className="center" />
        ) : data.length ? (
          <>
            <Menu
              mode="inline"
              items={data.map((item) => ({
                key: String(item.topUnit ?? ''),
                label: String(item.tenantName ?? ''),
              }))}
              selectedKeys={[String(selected.topUnit ?? '')]}
              onSelect={({ key }) => void loadTenantDetail(String(key))}
            />
            <Pagination
              hideOnSinglePage
              current={page.current}
              pageSize={page.pageSize}
              total={page.total}
              showTotal={(total) => `总共 ${total} 条`}
              onChange={(current, pageSize) =>
                void reload({ current, pageSize, total: page.total })
              }
            />
          </>
        ) : (
          <Empty className="center" />
        )}
      </div>
      <div className="right">
        {Object.keys(selected).length ? (
          <Descriptions>
            <Descriptions.Item label="Logo">
              <Avatar
                src={fileApi.preview(String(selected.logoFileId ?? ''))}
                icon={<UsergroupAddOutlined />}
              />
            </Descriptions.Item>
            <Descriptions.Item label="编码">{String(selected.topUnit ?? '')}</Descriptions.Item>
            <Descriptions.Item label="名称">{String(selected.tenantName ?? '')}</Descriptions.Item>
            <Descriptions.Item label="归属人">{String(selected.ownUser ?? '')}</Descriptions.Item>
            <Descriptions.Item label="状态">
              <Tag variant="filled" color={tenantStatus.color}>
                {tenantStatus.text}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="应用数量">
              {String(selected.appNumberLimit ?? 0)}
            </Descriptions.Item>
            <Descriptions.Item label="数据库数量">
              {String(selected.databaseNumberLimit ?? 0)}
            </Descriptions.Item>
            <Descriptions.Item label="用户数量">
              {String(selected.userNumberLimit ?? 0)}
            </Descriptions.Item>
            <Descriptions.Item label="机构数量">
              {String(selected.unitNumberLimit ?? 0)}
            </Descriptions.Item>
            <Descriptions.Item label="数据空间">
              {String(selected.dataSpaceLimit ?? 0)}
            </Descriptions.Item>
            <Descriptions.Item label="文件空间" span={2}>
              {String(selected.fileSpaceLimit ?? 0)}
            </Descriptions.Item>
            <Descriptions.Item label="描述" span={3}>
              {String(selected.tenantDesc ?? '')}
            </Descriptions.Item>
          </Descriptions>
        ) : (
          <Empty className="center" />
        )}
      </div>
    </div>
  );
}
