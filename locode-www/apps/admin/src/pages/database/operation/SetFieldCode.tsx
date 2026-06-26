import { Radio } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { dictApi, tableApi } from '@/api';
import { MonacoContent } from '@shenbi/monaco-tools';
import { resolveUserInfo, useStore } from '@/store';
import type { DictOption } from '@/store/types';
import type { MetadataPayload, SelectOption, SetFieldCodeProps } from '../types';

export default function SetFieldCode({ formData, language = 'sql' }: SetFieldCodeProps) {
  const userInfo = useStore((state) => state.userInfo);
  const dict = useStore((state) => state.dict);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const databaseType = useMemo(
    () =>
      ((dict.databaseType ?? []) as DictOption[]).map((item) => ({
        value: String(item.dataCode),
        label: item.dataValue,
      })),
    [dict.databaseType],
  );
  const [type, setType] = useState('MySQL');
  const [options, setOptions] = useState<SelectOption[]>(databaseType);
  const [value, setValue] = useState('');

  const reload = async (nextType = type): Promise<void> => {
    const response = await tableApi.sql({
      tableId: formData?.tableId,
      dbtype: nextType,
    });
    const payload = response?.data as MetadataPayload<string> | undefined;
    if (payload?.code === 0 && payload.data) {
      setValue(payload.data);
    }

    if (!options.length) {
      const detailResponse = await dictApi.getDetail({ topUnit, catalogCode: 'databaseType' });
      const detailPayload = detailResponse?.data as MetadataPayload<DictOption[]> | undefined;
      if (detailPayload?.code === 0 && Array.isArray(detailPayload.data)) {
        setOptions(
          detailPayload.data.map((item) => ({
            value: String(item.dataCode),
            label: item.dataValue,
          })),
        );
      }
    }
  };

  useEffect(() => {
    void reload();
  }, [formData?.tableId]);

  return (
    <div className="metadata_panel__code">
      <Radio.Group
        value={type}
        options={options}
        style={{ marginBottom: 20 }}
        onChange={(event) => {
          const nextType = event.target.value;
          setType(nextType);
          void reload(nextType);
        }}
      />
      <MonacoContent value={value} language={language} readonly height="100%" onChange={setValue} />
    </div>
  );
}
