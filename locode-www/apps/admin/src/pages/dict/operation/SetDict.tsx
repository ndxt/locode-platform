import { CheckOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Button, message, Popconfirm, Space, Upload } from 'antd';
import type { UploadChangeParam } from 'antd/es/upload';
import { useRef, useState } from 'react';
import { dictApi } from '@/api';
import { type FormRef, Form, Modal, Table } from '@/components';
import { isSystemUser, resolveUserInfo, useStore } from '@/store';
import { buildTree, flatTree } from '@/utils';
import { dictDetailColumns } from '../columns';
import { addDictItems, setDictFieldDescItems, setDictItems } from '../form_items';
import type {
  DictDetailOperationProps,
  DictDetailRow,
  DictDetailStatusProps,
  DictRow,
  SetDictProps,
} from '../types';
import SetDictDetail from './SetDictDetail';
import SyncDict from './SyncDict';

const defaultFieldDesc = {
  dataCode: '',
  dataValue: '',
  dataOrder: '',
  parentCode: '',
  extraCode: '',
  dataDesc: '',
};

function normalizeFieldDesc(fieldDesc: DictRow['fieldDesc']): Record<string, unknown> {
  return Object.entries(defaultFieldDesc).reduce<Record<string, unknown>>((result, [key]) => {
    const value = fieldDesc?.[key];
    result[key] = typeof value === 'string' ? value : (value?.value ?? '');
    return result;
  }, {});
}

function buildFieldDescPayload(fieldDesc: Record<string, unknown>): Record<string, unknown> {
  return Object.entries(fieldDesc).reduce<Record<string, unknown>>((result, [key, value]) => {
    result[key] = {
      isUse: value ? 'T' : 'F',
      value: value || '',
    };
    return result;
  }, {});
}

function resetDetailTree(data: DictDetailRow[]): DictDetailRow[] {
  return buildTree(
    data.map((item) => ({ ...item })),
    {
      key: 'dataCode',
      parentKey: 'parentCode',
      cb: (node, index) => {
        node.id = index + 1;
      },
    },
  ).sort((a, b) => Number(a.dataOrder ?? 0) - Number(b.dataOrder ?? 0)) as DictDetailRow[];
}

export default function SetDict({ row, onOk }: SetDictProps) {
  const dictFormRef = useRef<FormRef>(null);
  const userInfo = useStore((state) => state.userInfo);
  const info = resolveUserInfo(userInfo);
  const topUnit = String(info.topUnit ?? '');
  const isSystem = isSystemUser(info);
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<DictRow>({
    topUnit,
    catalogStyle: 'F',
    catalogType: 'L',
    dataDictionaries: [],
  });
  const [fieldDesc, setFieldDesc] = useState<Record<string, unknown>>(defaultFieldDesc);

  const afterOpen = async (read: () => void): Promise<void> => {
    if (!row?.catalogCode) {
      setFormData({
        topUnit,
        catalogStyle: 'F',
        catalogType: 'L',
        dataDictionaries: [],
      });
      setFieldDesc(defaultFieldDesc);
      read();
      return;
    }

    const response = await dictApi.get({ topUnit, catalogCode: row.catalogCode });
    const payload = response?.data as { code?: number; data?: DictRow } | undefined;
    if (payload?.code === 0 && payload.data) {
      setFormData({
        ...payload.data,
        topUnit,
        dataDictionaries: resetDetailTree(payload.data.dataDictionaries ?? []),
      });
      setFieldDesc(normalizeFieldDesc(payload.data.fieldDesc));
    }
    read();
  };

  const setDetail = (nextRow: DictDetailRow, current?: DictDetailRow): void => {
    const list = flatTree(formData.dataDictionaries ?? []) as DictDetailRow[];
    if (current?.id) {
      const matched = list.find((item) => item.id === current.id);
      if (matched) Object.assign(matched, nextRow);
    } else {
      list.push(nextRow);
    }
    setFormData((prev) => ({
      ...prev,
      dataDictionaries: resetDetailTree(list),
    }));
  };

  const removeDetail = (current: DictDetailRow): void => {
    const list = flatTree(formData.dataDictionaries ?? []) as DictDetailRow[];
    setFormData((prev) => ({
      ...prev,
      dataDictionaries: resetDetailTree(list.filter((item) => item.id !== current.id)),
    }));
  };

  const syncDetails = (rows: DictDetailRow[]): void => {
    setFormData((prev) => ({
      ...prev,
      dataDictionaries: resetDetailTree(rows),
    }));
  };

  const download = (): void => {
    if (!row?.catalogCode) return;
    window.open(dictApi.export({ topUnit, catalogCode: row.catalogCode }));
  };

  const importExcel = async ({ file }: UploadChangeParam): Promise<void> => {
    const originFile = file.originFileObj;
    if (!originFile || !row?.catalogCode) return;

    const excelData = new FormData();
    excelData.append('file', originFile);
    setLoading(true);
    try {
      const response = await dictApi.import({
        catalogCode: row.catalogCode,
        topUnit,
        formData: excelData,
      });
      const payload = response?.data as { code?: number; message?: string } | undefined;
      if (payload?.code === 0) {
        message.success('导入成功');
        await afterOpen(() => null);
      } else {
        message.error(payload?.message || '导入失败');
      }
    } finally {
      setLoading(false);
    }
  };

  const submit = async (): Promise<boolean> => {
    try {
      setLoading(true);
      const values = (await dictFormRef.current?.validate()) ?? {};
      const payload = {
        ...formData,
        ...values,
        topUnit,
        fieldDesc: buildFieldDescPayload(fieldDesc),
        dataDictionaries: flatTree(formData.dataDictionaries ?? []),
      };
      const response = row ? await dictApi.set(payload) : await dictApi.add(payload);
      const result = response?.data as
        | { code?: number; data?: DictRow; message?: string }
        | undefined;
      if (result?.code === 0) {
        message.success('保存成功');
        onOk?.((result.data ?? payload) as DictRow);
        return true;
      }
      message.error(result?.message || '保存失败');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const handleClose = (): void => {
  dictFormRef.current?.reset();
  setLoading(false);
  };

  return (
    <Modal
      title={`${row ? '修改' : '新建'}字典`}
      wrapClassName="full-modal"
      width={1080}
      submit={submit}
      after={afterOpen}
      close={handleClose}
    >
      {row ? (
        <span key="trigger">
          <EditOutlined className="blue" />
        </span>
      ) : (
        <Button key="trigger" className="green">
          新建
        </Button>
      )}
      <div className="dict_modal panel_div">
        <div className="left">
          <Form
            ref={dictFormRef}
            items={row ? setDictItems : addDictItems(isSystem)}
            data={formData}
            disabled={loading}
            labelCol={{ span: 6 }}
            onChange={setFormData}
          />
          <Form
            items={setDictFieldDescItems}
            data={fieldDesc}
            disabled={loading}
            labelCol={{ span: 6 }}
            onChange={setFieldDesc}
          />
        </div>
        <div className="right">
          <div className="dict_modal__toolbar title">
            {row ? <Button onClick={download}>导出</Button> : null}
            {row ? (
              <Upload
                accept=".xls,.xlsx"
                beforeUpload={() => false}
                showUploadList={false}
                onChange={importExcel}
              >
                <Button>导入</Button>
              </Upload>
            ) : null}
            <SyncDict parent={formData} onOk={syncDetails} />
            <SetDictDetail
              dataOrder={(formData.dataDictionaries?.length ?? 0) + 1}
              onOk={(nextRow) => setDetail(nextRow)}
            />
          </div>
          <Table
            defaultExpandAllRows
            useOrder={false}
            pagination={false}
            data={formData.dataDictionaries ?? []}
            columns={dictDetailColumns}
          >
            <DictDetailStatus key="dataStatus" />
            <DictDetailOperation
              key="operation"
              dataOrder={(formData.dataDictionaries?.length ?? 0) + 1}
              onSetDetail={setDetail}
              onRemoveDetail={removeDetail}
            />
          </Table>
        </div>
      </div>
    </Modal>
  );
}

function DictDetailStatus({ value }: DictDetailStatusProps) {
  return value === 'T' ? <CheckOutlined className="mark_check" /> : null;
}

function DictDetailOperation({
  row,
  dataOrder,
  onSetDetail,
  onRemoveDetail,
}: DictDetailOperationProps) {
  if (!row) return null;

  return (
    <Space size="small">
      <SetDictDetail
        parent={row}
        triggerType="child"
        dataOrder={dataOrder}
        onOk={(nextRow) => onSetDetail(nextRow)}
      />
      <SetDictDetail row={row} triggerType="edit" onOk={(nextRow) => onSetDetail(nextRow, row)} />
      <Popconfirm
        title={`删除明细（${String(row.dataValue ?? '')}）？`}
        onConfirm={() => onRemoveDetail(row)}
      >
        {!row.children?.length ? <DeleteOutlined className="red" /> : null}
      </Popconfirm>
    </Space>
  );
}
