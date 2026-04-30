import { useEffect, useMemo, useRef, useState } from 'react';
import { appApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import SetRule from '@/pages/rule/operation/SetRule';
import { settingRuleColumns } from '../columns';
import { settingItems } from '../form_items';
import type { ResourceSettingProps, RuleOperationProps, RuleTypeProps } from '../types';

export default function RuleSetting({ onDispense }: ResourceSettingProps) {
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

  const reload = async (overrideParams?: Record<string, unknown>): Promise<void> => {
    const currentParams = overrideParams ?? params;
    await tableRef.current?.reload({
      topUnit,
      applicationId,
      '(like)ruleName_lk': currentParams.ruleName,
      ruleType: currentParams.ruleType,
    });
  };

  useEffect(() => {
    void reload();
  }, [topUnit, applicationId]);

  return (
    <>
      <Form
        layout="inline"
        items={settingItems.reloadRuleItems((nextData) => void reload(nextData))}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetRule
          key="operation"
          onOk={(row) =>
            onDispense({
              resourceId: row?.ruleId,
              resourceType: '3',
              reload,
            })
          }
        />
      </Form>
      <Table ref={tableRef} query={appApi.listRules} columns={settingRuleColumns}>
        <RuleType key="ruleType" map={ruleTypeMap} />
        <RuleOperation key="operation" onReload={reload} />
      </Table>
    </>
  );
}

function RuleType({ value, map }: RuleTypeProps) {
  return <>{map[String(value ?? '')] ?? String(value ?? '')}</>;
}

function RuleOperation({ row, onReload }: RuleOperationProps) {
  if (!row) return null;

  return <SetRule row={row as any} onOk={() => void onReload()} />;
}
