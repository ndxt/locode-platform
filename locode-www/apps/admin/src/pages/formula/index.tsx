import { DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formulaApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { formulaColumns } from './columns';
import { reloadFormulaItems } from './form_items';
import SetFormula from './operation/SetFormula';
import './style.less';
import type { FormulaRow, FormulaSearchParams } from './types';

export default function FormulaPage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = useMemo(() => isSystemUser(info) || isAdminUser(info), [info.tenantRole, topUnit]);
  const [params, setParams] = useState<FormulaSearchParams>({});

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    await tableRef.current?.reload({
      topUnit,
      '(like)formulaName_lk': params.formulaName,
    });
  };

  const remove = async (row: FormulaRow): Promise<void> => {
    const formulaCode = String(row.formulaCode ?? '');
    if (!formulaCode) return;

    const response = await formulaApi.remove(formulaCode);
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
    <div className="formula_page panel_div">
      <div className="toolbar">
        <Form
          layout="inline"
          items={reloadFormulaItems}
          data={params}
          onChange={setParams}
          onFinish={() => void reload()}
        >
          {isSA ? <SetFormula key="operation" onOk={() => void reload()} /> : null}
        </Form>
      </div>
      <Table ref={tableRef} query={formulaApi.list} banOperation={!isSA} columns={formulaColumns}>
        <FormulaOperation key="operation" topUnit={topUnit} onReload={reload} onRemove={remove} />
      </Table>
    </div>
  );
}

function FormulaOperation({
  row,
  topUnit,
  onReload,
  onRemove,
}: {
  row?: FormulaRow;
  topUnit: string;
  onReload: () => Promise<void>;
  onRemove: (row: FormulaRow) => Promise<void>;
}) {
  if (!row || topUnit !== row.topUnit) return null;

  return (
    <>
      <SetFormula row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除表达式（${String(row.formulaName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
        placement="topRight"
      >
        <DeleteOutlined className="red" style={{ marginLeft: 8 }} />
      </Popconfirm>
    </>
  );
}
