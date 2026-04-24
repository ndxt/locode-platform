import { useEffect, useRef, useState } from 'react';
import { appApi } from '@/api';
import { type TableRef, Form, Table } from '@/components';
import { resolveUserInfo, useStore } from '@/store';
import SetDict from '@/pages/dict/operation/SetDict';
import { settingDictColumns } from '../columns';
import { settingItems } from '../form_items';

export default function DictSetting() {
  const tableRef = useRef<TableRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const appInfo = useStore((state) => state.appInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const applicationId = String(appInfo.applicationId ?? '');
  const [params, setParams] = useState<Record<string, unknown>>({});

  const reload = async (): Promise<void> => {
    await tableRef.current?.reload({
      topUnit,
      applicationId,
      '(like)catalogCode_lk': params.catalogCode,
      '(like)catalogName_lk': params.catalogName,
      catalogType: params.catalogType,
    });
  };

  useEffect(() => {
    void reload();
  }, [topUnit, applicationId]);

  return (
    <>
      <Form
        layout="inline"
        items={settingItems.reloadDictItems(() => void reload())}
        data={params}
        style={{ marginBottom: 10 }}
        onChange={setParams}
        onFinish={() => void reload()}
      >
        <SetDict key="operation" onOk={() => void reload()} />
      </Form>
      <Table ref={tableRef} query={appApi.listDictionaries} columns={settingDictColumns}>
        <CatalogType key="catalogType" />
        <DictOperation key="operation" onReload={reload} />
      </Table>
    </>
  );
}

function CatalogType({ value }: { value?: unknown }) {
  return <>{value === 'L' ? '列表' : '树型'}</>;
}

function DictOperation({
  row,
  onReload,
}: {
  row?: Record<string, unknown>;
  onReload: () => Promise<void>;
}) {
  if (!row) return null;

  return <SetDict row={row as any} onOk={() => void onReload()} />;
}
