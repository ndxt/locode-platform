import { Button, message } from 'antd';
import { useRef, useState } from 'react';
import { metaApi, metaDataApi } from '@/api';
import { type FormRef, Form, Modal } from '@/components';
import { syncDictItems } from '../form_items';
import type { DictDetailRow, SyncDictFormData, SyncDictOption, SyncDictProps } from '../types';

function parseQueryParams(value?: string): Record<string, string> {
  const params: Record<string, string> = {};
  if (!value) return params;

  new URLSearchParams(value).forEach((paramValue, key) => {
    params[key] = paramValue;
  });
  return params;
}

function readList(response: unknown): Array<Record<string, unknown>> {
  const payload = (response as { data?: { code?: number; data?: unknown } })?.data;
  if (payload?.code !== 0) return [];

  if (Array.isArray(payload.data)) return payload.data as Array<Record<string, unknown>>;
  const objList = (payload.data as { objList?: Array<Record<string, unknown>> } | undefined)
    ?.objList;
  return Array.isArray(objList) ? objList : [];
}

export default function SyncDict({ parent, onOk }: SyncDictProps) {
  const formRef = useRef<FormRef>(null);
  const [loading, setLoading] = useState(false);
  const [tableOptions, setTableOptions] = useState<SyncDictOption[]>([]);
  const [keyOptions, setKeyOptions] = useState<SyncDictOption[]>([]);
  const [formData, setFormData] = useState<SyncDictFormData>({ order: 'asc' });

  const changeRes = async (value: unknown): Promise<void> => {
    const resId = String((value as Record<string, unknown>)?.resId ?? '');
    formRef.current?.form.setFieldsValue({
      tableId: undefined,
      valueKey: undefined,
      titleKey: undefined,
      sort: undefined,
    });
    setFormData((prev) => ({
      ...prev,
      resId,
      tableId: '',
      valueKey: '',
      titleKey: '',
      sort: '',
    }));
    setKeyOptions([]);

    if (!resId) {
      setTableOptions([]);
      return;
    }

    const rows = readList(await metaApi.queryTable(resId));
    setTableOptions(
      rows.map((item) => ({
        ...item,
        value: String(item.tableName ?? ''),
        label: `${String(item.tableName ?? '')}（${String(item.tableLabelName ?? '').toUpperCase()}）`,
      })),
    );
  };

  const changeTable = async (value: unknown): Promise<void> => {
    const tableId = String((value as Record<string, unknown>)?.tableId ?? '');
    formRef.current?.form.setFieldsValue({
      valueKey: undefined,
      titleKey: undefined,
      sort: undefined,
    });
    setFormData((prev) => ({ ...prev, tableId, valueKey: '', titleKey: '', sort: '' }));

    if (!tableId) {
      setKeyOptions([]);
      return;
    }

    const rows = readList(await metaApi.listField({ tableId, pageSize: -1 }));
    setKeyOptions(
      rows.map((item) => ({
        ...item,
        value: String(item.columnName ?? ''),
        label: `${String(item.columnName ?? '')}（${String(item.fieldLabelName ?? '')}）`,
      })),
    );
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = ((await formRef.current?.validate()) ?? {}) as SyncDictFormData;
      const nextFormData = { ...formData, ...values };
      const tableId = String(nextFormData.tableId ?? '');
      const valueKey = String(nextFormData.valueKey ?? '');
      const titleKey = String(nextFormData.titleKey ?? '');

      const rows = readList(
        await metaDataApi.list({
          pageSize: -1,
          order: nextFormData.order ?? 'asc',
          sort: nextFormData.sort,
          ...parseQueryParams(nextFormData.params),
          tableId,
        }),
      );

      const details: DictDetailRow[] = rows.map((item, index) => {
        const dataCode = String(item[valueKey] ?? '');
        return {
          dataCode,
          dataValue: String(item[titleKey] ?? ''),
          dataOrder: index + 1,
          dataTag: 'T',
          ...(parent?.catalogCode ? { id: { dataCode, catalogCode: parent.catalogCode } } : {}),
        };
      });
      message.success('同步成功');
      onOk?.(details);
      return true;
    } finally {
      setLoading(false);
    }
  };

  const afterOpen = (read: () => void): void => {
    setFormData({ order: 'asc' });
    setTableOptions([]);
    setKeyOptions([]);
    read();
  };

  const handleClose = (): void => {
  formRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      title="同步数据字典"
      after={afterOpen}
      submit={submit}
      close={handleClose}
    >
      <Button key="trigger" className="orange">
        同步
      </Button>
      <Form
        ref={formRef}
        items={syncDictItems({ formData, tableOptions, keyOptions, changeRes, changeTable })}
        data={formData}
        disabled={loading}
        labelCol={{ span: 4 }}
        onChange={setFormData}
      />
    </Modal>
  );
}
