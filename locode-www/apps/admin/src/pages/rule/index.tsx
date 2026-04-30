import { DeleteOutlined } from '@ant-design/icons';
import { message, Popconfirm, Space } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { ruleApi } from '@/api';
import { DictSelect, type TableRef, Form, Table } from '@/components';
import { isAdminUser, isSystemUser, resolveUserInfo, useStore } from '@/store';
import { ruleColumns } from './columns';
import { reloadRuleItems } from './form_items';
import SetRule from './operation/SetRule';
import './style.less';
import type { RuleOperationProps, RuleRow, RuleSearchParams, RuleTypeProps } from './types';

export default function RulePage() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSA = isSystemUser(info) || isAdminUser(info);
  const [params, setParams] = useState<RuleSearchParams>({});

  const reload = async (overrideParams?: RuleSearchParams): Promise<void> => {
    if (!topUnit) return;
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({
      topUnit,
      ruleType: currentParams.ruleType,
      '(like)ruleName_lk': currentParams.ruleName,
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
          items={reloadRuleItems((nextData) => void reload(nextData as RuleSearchParams))}
          data={params}
          onChange={setParams}
          onFinish={() => void reload()}
        >
          {isSA ? <SetRule key="operation" onOk={() => void reload()} /> : null}
        </Form>
      </div>
      <Table ref={tableRef} query={ruleApi.list} banOperation={!isSA} columns={ruleColumns}>
        <RuleType key="ruleType" />
        <RuleOperation key="operation" topUnit={topUnit} onReload={reload} onRemove={remove} />
      </Table>
    </div>
  );
}

function RuleType({ value }: RuleTypeProps) {
  return <DictSelect value={value as string} readonly catalogCode="RULE_TYPE" />;
}

function RuleOperation({ row, topUnit, onReload, onRemove }: RuleOperationProps) {
  if (!row) return null;

  return topUnit === row.topUnit ? (
    <Space align="center" size={8}>
      <SetRule row={row} onOk={() => void onReload()} />
      <Popconfirm
        title={`删除规则（${String(row.ruleName ?? '')}）？`}
        onConfirm={() => void onRemove(row)}
        placement="topRight"
      >
        <DeleteOutlined className="red" />
      </Popconfirm>
    </Space>
  ) : (
    <Space align="center" size={8}>
      <SetRule row={row} readonly onOk={() => void onReload()} />
    </Space>
  );
}
