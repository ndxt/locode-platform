import { useEffect, useMemo, useRef, useState } from 'react';
import { appApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import SetRule from '@/pages/rule/operation/SetRule';
import { settingRuleColumns } from '../columns';
import { settingItems } from '../form_items';

export default function RuleSetting() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const appInfo = useStore((state) => state.appInfo);
  const dict = useStore((state) => state.dict);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const applicationId = String(appInfo.applicationId ?? '');
  const [params, setParams] = useState<Record<string, unknown>>({});
  const ruleTypeMap = useMemo(
    () =>
      (dict.RULE_TYPE ?? []).reduce<Record<string, string>>((map, item) => {
        map[String(item.dataCode)] = String(item.dataValue);
        return map;
      }, {}),
    [dict.RULE_TYPE],
  );

  const reload = async (): Promise<void> => {
    await tableRef.current?.reload({
      topUnit,
      applicationId,
      '(like)ruleName_lk': params.ruleName,
      ruleType: params.ruleType,
    });
  };

  useEffect(() => {
    void reload();
  }, [topUnit, applicationId]);

  return (
    <>
      <Form
        layout="inline"
        items={settingItems.reloadRuleItems(() => void reload())}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetRule key="operation" onOk={() => void reload()} />
      </Form>
      <Table ref={tableRef} query={appApi.listRules} columns={settingRuleColumns}>
        <RuleType key="ruleType" map={ruleTypeMap} />
        <RuleOperation key="operation" onReload={reload} />
      </Table>
    </>
  );
}

function RuleType({ value, map }: { value?: unknown; map: Record<string, string> }) {
  return <>{map[String(value ?? '')] ?? String(value ?? '')}</>;
}

function RuleOperation({
  row,
  onReload,
}: {
  row?: Record<string, unknown>;
  onReload: () => Promise<void>;
}) {
  if (!row) return null;

  return <SetRule row={row as any} onOk={() => void onReload()} />;
}
