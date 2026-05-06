import { ProfileOutlined } from '@ant-design/icons';
import { Tag, Tooltip } from 'antd';
import { useMemo, useRef } from 'react';
import { flowDefineApi } from '@/api';
import { type TableRef, Modal, Table } from '@/components';
import { useStore } from '@/store';
import { developFlowVersionColumns } from '../../columns';
import type { FlowClassProps, FlowStateProps, GetFlowVersionProps } from '../../types';

const flowClassMap: Record<string, string> = {
  R: '规则流程',
  F: '自由流程',
};

export default function GetFlowVersion({ row }: GetFlowVersionProps) {
  const tableRef = useRef<TableRef>(null);
  const dict = useStore((state) => state.dict);
  const flowState = useMemo(
    () =>
      (dict.FLOW_STATE ?? []).reduce<Record<string, { dataValue?: string; color?: string }>>(
        (map, item) => {
          map[String(item.dataCode)] = item;
          return map;
        },
        {},
      ),
    [dict.FLOW_STATE],
  );

  const afterOpen = (read: () => void): void => {
    read();
    window.setTimeout(() => {
      void tableRef.current?.reload({ flowCode: row.flowCode });
    });
  };

  return (
    <Modal
      title={`流程（${String(row.flowName ?? '')}）版本`}
      width={700}
      footer={null}
      after={afterOpen}
    >
      <Tooltip key="trigger" title="版本">
        <ProfileOutlined className="orange" />
      </Tooltip>
      <Table ref={tableRef} query={flowDefineApi.listVersions} columns={developFlowVersionColumns}>
        <FlowClass key="flowClass" />
        <FlowState key="flowState" map={flowState} />
      </Table>
    </Modal>
  );
}

function FlowClass({ value }: FlowClassProps) {
  return <>{flowClassMap[String(value ?? '')] ?? ''}</>;
}

function FlowState({ value, map }: FlowStateProps) {
  const item = map[String(value ?? '')];
  return item ? (
    <Tag variant="filled" color={item.color || 'default'}>
      {item.dataValue ?? ''}
    </Tag>
  ) : null;
}
