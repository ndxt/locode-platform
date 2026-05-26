import { DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm, Space } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dictApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { dictColumns } from './columns';
import { reloadDictItems } from './form_items';
import SetDict from './operation/SetDict';
import './style.less';
import type { DictOperationProps, DictRow, DictSearchParams, DictTypeProps } from './types';

export default function DictPage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = useMemo(() => isSystemUser(info) || isAdminUser(info), [info.tenantRole, topUnit]);
  const [params, setParams] = useState<DictSearchParams>({});

  const reload = async (overrideParams?: DictSearchParams): Promise<void> => {
    if (!topUnit) return;
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({
      topUnit,
      '(like)catalogCode_lk': currentParams.catalogCode,
      '(like)catalogName_lk': currentParams.catalogName,
      catalogType: currentParams.catalogType,
    });
  };

  const remove = async (row: DictRow): Promise<void> => {
    const catalogCode = String(row.catalogCode ?? '');
    if (!catalogCode) return;

    const response = await dictApi.remove(catalogCode);
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('删除成功');
      await reload();
    } else {
      message.error(payload?.message || '删除失败');
    }
  };

  useEffect(() => {
    void reload();
  }, [topUnit]);

  return (
    <div className="dict_page panel_div">
      <div className="dict_page__toolbar">
        <Form
          layout="inline"
          items={reloadDictItems((nextData) => void reload(nextData as DictSearchParams))}
          data={params}
          onChange={setParams}
          onFinish={() => void reload()}
        >
          {isSA ? <SetDict key="operation" onOk={() => void reload()} /> : null}
        </Form>
      </div>
      <Table ref={tableRef} query={dictApi.list} banOperation={!isSA} columns={dictColumns}>
        <DictType key="catalogType" />
        <DictOperation key="operation" onReload={reload} onRemove={remove} />
      </Table>
    </div>
  );
}

function DictType({ value }: DictTypeProps) {
  return <>{value === 'L' ? '列表' : '树型'}</>;
}

function DictOperation({ row, onReload, onRemove }: DictOperationProps) {
  if (!row) return null;

  const canDelete = !['F'].includes(String(row.catalogStyle ?? ''));

  return (
    <Space align="center" size={0}>
      <SetDict row={row} onOk={() => void onReload()} />
      {canDelete ? (
        <Popconfirm
          title={`删除字典（${String(row.catalogName ?? '')}）？`}
          onConfirm={() => void onRemove(row)}
          placement="topRight"
        >
          <DeleteOutlined className="red" style={{ marginLeft: 8 }} />
        </Popconfirm>
      ) : null}
    </Space>
=======
    </span>
>>>>>>> 98c361956a372039677e98a18ee54b79f0b894f9
  );
}
