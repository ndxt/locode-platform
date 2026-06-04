import {
  DeleteOutlined,
  DownOutlined,
  LoadingOutlined,
  TranslationOutlined,
} from '@ant-design/icons';
import { Button, Dropdown, Input, InputNumber, message, Space, Switch } from 'antd';
import { useEffect, useState } from 'react';
import { tableApi } from '@/api';
import { DictSelect, Modal, Table } from '@/components';
import { MonacoContent } from '@shenbi/monaco-tools';
import { resolveUserInfo, useStore } from '@/store';
import { bottoming, translate } from '@/utils';
import { metadataFieldListColumns } from '../columns';
import type {
  ColumnNameCellProps,
  FieldAddMenu,
  FieldCellProps,
  MetadataColumn,
  MetadataPayload,
  NumberCellProps,
  OperationCellProps,
  SetFieldListProps,
  SortCellProps,
} from '../types';
import { ensureMetadataJson, normalizeColumns, syncRow } from '../utils';

const fieldAddMenu: FieldAddMenu = [
  { key: '5', label: '新建5条字段' },
  { key: '10', label: '新建10条字段' },
  { key: '15', label: '新建15条字段' },
  { key: '20', label: '新建20条字段' },
];

export default function SetFieldList({ formData }: SetFieldListProps) {
  const userInfo = useStore((state) => state.userInfo);
  const topUnit = String(resolveUserInfo(userInfo).topUnit ?? '');
  const metaJson = ensureMetadataJson(formData);
  const [rows, setRows] = useState<MetadataColumn[]>(normalizeColumns(metaJson.columns));
  const [sqlValue, setSqlValue] = useState('');

  const refresh = (row?: MetadataColumn): void => {
    metaJson.columns = normalizeColumns(syncRow(metaJson.columns, row));
    setRows([...metaJson.columns]);
  };

  const add = (count: number): void => {
    const length = metaJson.columns.length;
    for (let index = 0; index < count; index += 1) {
      metaJson.columns.push({
        key: length + index + 1,
        index: length + index + 1,
        fieldType: 'string',
        maxLength: '32',
      });
    }
    refresh();
    bottoming('set_field_list');
  };

  const sort = (row?: MetadataColumn): void => {
    if (!row) return;
    metaJson.columns = syncRow(metaJson.columns, row);
    metaJson.columns.sort((prev, next) => Number(prev.index ?? 0) - Number(next.index ?? 0));
    metaJson.columns = normalizeColumns(metaJson.columns);
    refresh();
  };

  const remove = (row?: MetadataColumn): void => {
    if (!row) return;
    const index = metaJson.columns.findIndex(
      (item) => item === row || item.key === row.key || item.index === row.index,
    );
    if (index > -1) {
      metaJson.columns.splice(index, 1);
    }
    refresh();
  };

  const addFromSql = async (): Promise<boolean> => {
    if (!sqlValue) {
      message.error('请输入SQL');
      return false;
    }

    const response = await tableApi.updateFromSql({
      serviceId: formData?.serviceId,
      metadataJson: {
        createSql: sqlValue,
        columns: metaJson.columns,
      },
    });
    const payload = response?.data as
      | MetadataPayload<{ metadataJson?: { columns?: MetadataColumn[] } }>
      | undefined;
    if (payload?.code === 0 && payload.data?.metadataJson?.columns) {
      metaJson.columns = normalizeColumns(payload.data.metadataJson.columns);
      setRows([...metaJson.columns]);
      message.success('导入成功');
      return true;
    }
    message.error(payload?.message || '导入失败');
    return false;
  };

  useEffect(() => {
    refresh();
  }, [formData?.tableId]);

  const handleClose = (): void => {
    setSqlValue('');
  };

  return (
    <>
      <div style={{ marginBottom: 10, display: 'flex' }}>
        <Space.Compact>
          <Button className="green" size="small" onClick={() => add(1)}>
            新建
          </Button>
          <Dropdown
            placement="top"
            menu={{
              items: fieldAddMenu,
              onClick: ({ key }) => add(Number(key)),
            }}
          >
            <Button className="green" size="small" icon={<DownOutlined />} />
          </Dropdown>
        </Space.Compact>
        <Modal title="从SQL导入字段" width={800} submit={addFromSql} close={handleClose}>
          <Button key="trigger" className="orange" size="small" style={{ marginLeft: 5 }}>
            从SQL导入字段
          </Button>
          <MonacoContent value={sqlValue} language="sql" onChange={setSqlValue} />
        </Modal>
      </div>
      <Table id="set_field_list" useOrder={false} columns={metadataFieldListColumns} data={rows}>
        <IndexCell key="index" onRowsChange={refresh} onSort={sort} />
        <FieldLabelNameCell key="fieldLabelName" onRowsChange={refresh} />
        <ColumnNameCell key="columnName" topUnit={topUnit} onRowsChange={refresh} />
        <FieldTypeCell key="fieldType" onRowsChange={refresh} />
        <NumberCell key="maxLength" fieldKey="maxLength" onRowsChange={refresh} />
        <NumberCell key="scale" fieldKey="scale" onRowsChange={refresh} />
        <MandatoryCell key="mandatory" onRowsChange={refresh} />
        <PrimaryKeyCell key="primaryKey" onRowsChange={refresh} />
        <ColumnCommentCell key="columnComment" onRowsChange={refresh} />
        <FieldOperationCell key="operation" onRemove={remove} />
      </Table>
    </>
  );
}

function IndexCell({ row = {}, onRowsChange, onSort }: SortCellProps) {
  return (
    <InputNumber
      size="small"
      min={0}
      controls={false}
      value={Number(row?.index ?? 0)}
      onChange={(value) => {
        row.index = Number(value ?? 0);
        onRowsChange?.(row);
      }}
      onBlur={() => onSort?.(row)}
      onPressEnter={() => onSort?.(row)}
    />
  );
}

function FieldLabelNameCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <Input
      size="small"
      value={String(row?.fieldLabelName ?? '')}
      onChange={(event) => {
        row.fieldLabelName = event.target.value;
        onRowsChange?.(row);
      }}
    />
  );
}

function ColumnNameCell({ row = {}, topUnit = '', onRowsChange }: ColumnNameCellProps) {
  const translateEn = async (): Promise<void> => {
    if (!row?.fieldLabelName) return;
    row.loading = true;
    onRowsChange?.(row);
    const en = await translate(String(row.fieldLabelName), topUnit);
    if (en) {
      row.columnName = en;
    }
    row.loading = false;
    onRowsChange?.(row);
  };

  return (
    <Input
      size="small"
      value={String(row?.columnName ?? '')}
      onChange={(event) => {
        row.columnName = event.target.value;
        onRowsChange?.(row);
      }}
      suffix={
        row?.loading ? (
          <LoadingOutlined className="blue" style={{ margin: 0 }} />
        ) : (
          <TranslationOutlined
            className={`blue ${row?.fieldLabelName ? '' : 'ban'}`}
            style={{ margin: 0 }}
            onClick={() => void translateEn()}
          />
        )
      }
    />
  );
}

function FieldTypeCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <DictSelect
      size="small"
      allowClear={false}
      catalogCode="fieldType"
      value={row?.fieldType}
      style={{ width: '100%' }}
      onChange={(value) => {
        row.fieldType = value;
        onRowsChange?.(row);
      }}
    />
  );
}

function NumberCell({ row = {}, value, fieldKey, onRowsChange }: NumberCellProps) {
  return (
    <InputNumber
      size="small"
      min={0}
      controls={false}
      value={Number(value ?? 0)}
      style={{ width: '100%' }}
      onChange={(nextValue) => {
        row[fieldKey] = nextValue;
        onRowsChange?.(row);
      }}
    />
  );
}

function MandatoryCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <Switch
      size="small"
      checked={Boolean(row?.mandatory)}
      disabled={Boolean(row?.primaryKey)}
      onChange={(checked) => {
        row.mandatory = checked;
        onRowsChange?.(row);
      }}
    />
  );
}

function PrimaryKeyCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <Switch
      size="small"
      checked={Boolean(row?.primaryKey)}
      onChange={(checked) => {
        row.primaryKey = checked;
        if (checked) {
          row.mandatory = true;
        }
        onRowsChange?.(row);
      }}
    />
  );
}

function ColumnCommentCell({ row = {}, onRowsChange }: FieldCellProps) {
  return (
    <Modal title="字段描述" width={400} footer={null}>
      <Input key="trigger" size="small" readOnly value={String(row?.columnComment ?? '')} />
      <Input.TextArea
        rows={5}
        value={String(row?.columnComment ?? '')}
        onChange={(event) => {
          row.columnComment = event.target.value;
          onRowsChange?.(row);
        }}
      />
    </Modal>
  );
}

function FieldOperationCell({ row = {}, onRemove }: OperationCellProps) {
  return <DeleteOutlined className="red" onClick={() => onRemove?.(row)} />;
}
