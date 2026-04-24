import { DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ruleApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { ruleColumns } from './columns';
import { reloadRuleItems } from './form_items';
import SetRule from './operation/SetRule';
import './style.less';
import type { RuleRow, RuleSearchParams } from './types';

export default function RulePage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const ruleTypeOptions = useStore((state) => state.dict.RULE_TYPE ?? []);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = useMemo(() => isSystemUser(info) || isAdminUser(info), [info.tenantRole, topUnit]);
  const [params, setParams] = useState<RuleSearchParams>({});

  const ruleTypeMap = useMemo(
    () =>
      ruleTypeOptions.reduce<Record<string, string>>((result, item) => {
        result[String(item.dataCode)] = item.dataValue;
        return result;
      }, {}),
    [ruleTypeOptions],
  );

  const reload = async (): Promise<void> => {
    if (!topUnit) return;
    await tableRef.current?.reload({
      topUnit,
      ruleType: params.ruleType,
      '(like)ruleName_lk': params.ruleName,
    });
  };

  const remove = async (row: RuleRow): Promise<void> => {
    const ruleId = String(row.ruleId ?? '');
    if (!ruleId) return;

    const response = await ruleApi.remove(ruleId);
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
    <div className="rule_page panel_div">
      <div className="rule_page__toolbar">
        <Form
          layout="inline"
          items={reloadRuleItems(ruleTypeOptions)}
          data={params}
          onChange={setParams}
          onFinish={() => void reload()}
        >
          {isSA ? <SetRule key="operation" onOk={() => void reload()} /> : null}
        </Form>
      </div>
      <Table ref={tableRef} query={ruleApi.list} banOperation={!isSA} columns={ruleColumns}>
        <RuleType key="ruleType" map={ruleTypeMap} />
        <RuleOperation key="operation" topUnit={topUnit} onReload={reload} onRemove={remove} />
      </Table>
    </div>
  );
}

function RuleType({ value, map }: { value?: unknown; map: Record<string, string> }) {
  return <>{map[String(value ?? '')] ?? String(value ?? '')}</>;
}

function RuleOperation({
  row,
  topUnit,
  onReload,
  onRemove,
}: {
  row?: RuleRow;
  topUnit: string;
  onReload: () => Promise<void>;
  onRemove: (row: RuleRow) => Promise<void>;
}) {
  if (!row) return null;

  return topUnit === row.topUnit ? (
    <>
      <SetRule row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除规则（${String(row.ruleName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
        placement="topRight"
      >
        <DeleteOutlined className="red" style={{ marginLeft: 8 }} />
      </Popconfirm>
    </>
  ) : (
    <SetRule row={row} readonly onOk={() => void onReload()} />
  );
}
