import { useEffect, useMemo, useRef, useState } from 'react';
import { Tabs, Spin, Empty } from 'antd';
import type { InspectorTabRenderContext, PluginContext } from '@shenbi/editor-plugin-api';
import {
  executeFlowHostCommand,
  FLOW_HOST_COMMAND_IDS,
} from '../flow-host-adapter';
import { useFlowInspectorState } from '../flow-store';
import type { FlowLogEntry } from '../types';

function formatDate(value: unknown): string {
  if (value instanceof Date) return value.toLocaleString();
  if (typeof value === 'number') return new Date(value).toLocaleString();
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return new Date(parsed).toLocaleString();
    return value.trim();
  }
  return '-';
}

function LogItemRow({ entry }: { entry: FlowLogEntry }) {
  const userName =
    typeof entry.userName === 'string' ? entry.userName.trim() : '';
  const userCode =
    typeof entry.userCode === 'string' ? entry.userCode.trim() : '';
  const creator = userName || userCode || '-';
  const logDesc =
    typeof entry.logDesc === 'string' ? entry.logDesc.trim() : '';
  const time = formatDate(entry.createTime);

  return (
    <div
      style={{
        padding: '8px 12px',
        borderBottom: '1px solid var(--border-ide, #e5e7eb)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: 12,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 500, marginBottom: 2 }}>{creator}</div>
        <div
          style={{
            color: 'var(--text-secondary, #6b7280)',
            fontSize: 12,
            lineHeight: 1.5,
            wordBreak: 'break-word',
          }}
        >
          {logDesc || '-'}
        </div>
      </div>
      <div
        style={{
          color: 'var(--text-secondary, #9ca3af)',
          fontSize: 11,
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}
      >
        {time}
      </div>
    </div>
  );
}

function useLogFetch(
  pluginContext: PluginContext | undefined,
  flowInstId: string | undefined,
  commandId: string,
  getPayload: () => Record<string, unknown>,
) {
  const [entries, setEntries] = useState<FlowLogEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const hasFetchedRef = useRef(false);

  useEffect(() => {
    if (!flowInstId || hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    let cancelled = false;
    setLoading(true);
    setError(undefined);
    void executeFlowHostCommand(pluginContext, commandId as any, getPayload())
      .then((result) => {
        if (!cancelled) setEntries(Array.isArray(result) ? result : []);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : '加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { entries, loading, error };
}

export function FlowLogsPanel({
  context,
}: {
  context: InspectorTabRenderContext;
}) {
  const pluginContext = context.environment?.pluginContext;
  const inspectorState = useFlowInspectorState();
  const flowInstId = inspectorState.flowInstId;
  const [activeTab, setActiveTab] = useState('flow');

  const tabItems = useMemo(
    () => [
      { label: '流程', key: 'flow' },
      { label: '节点', key: 'node' },
      { label: '预警', key: 'warning' },
      { label: '用户', key: 'user' },
    ],
    [],
  );

  const flowLogs = useLogFetch(
    pluginContext,
    flowInstId,
    FLOW_HOST_COMMAND_IDS.listFlowLogs,
    () => ({ flowInstId }),
  );
  const nodeLogs = useLogFetch(
    pluginContext,
    flowInstId,
    FLOW_HOST_COMMAND_IDS.listFlowNodeLogs,
    () => {
      const nodeInstId =
        inspectorState.selectedNode?.data?.instance?.records?.[0]?.nodeInstId ?? '';
      return { flowInstId, nodeInstId };
    },
  );
  const warningLogs = useLogFetch(
    pluginContext,
    flowInstId,
    FLOW_HOST_COMMAND_IDS.listFlowWarnings,
    () => ({ flowInstId }),
  );
  const userLogs = useLogFetch(
    pluginContext,
    flowInstId,
    FLOW_HOST_COMMAND_IDS.listFlowUserLogs,
    () => {
      const userCode =
        inspectorState.selectedNode?.data?.instance?.records?.[0]?.userCode ?? '';
      return { userCode };
    },
  );

  const renderContent = () => {
    const getLogs = () => {
      switch (activeTab) {
        case 'flow':
          return flowLogs;
        case 'node':
          return nodeLogs;
        case 'warning':
          return warningLogs;
        case 'user':
          return userLogs;
        default:
          return null;
      }
    };
    const logs = getLogs();
    if (!logs) return null;

    if (logs.loading) {
      return (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <Spin />
        </div>
      );
    }
    if (logs.error) {
      return (
        <div style={{ padding: 16 }}>
          <Empty description={logs.error} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        </div>
      );
    }
    if (logs.entries.length === 0) {
      const emptyTexts: Record<string, string> = {
        flow: '暂无流程操作日志',
        node: '暂无节点操作日志',
        warning: '暂无预警日志',
        user: '暂无用户操作日志',
      };
      return (
        <div style={{ padding: 16 }}>
          <Empty
            description={emptyTexts[activeTab] ?? '暂无数据'}
            image={Empty.PRESENTED_IMAGE_SIMPLE}
          />
        </div>
      );
    }
    return logs.entries.map((entry) => (
      <LogItemRow key={String(entry.logId ?? entry.createTime)} entry={entry} />
    ));
  };

  if (!flowInstId) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
        <Tabs
          size="small"
          items={tabItems}
          tabBarStyle={{ padding: '0 8px', marginBottom: 0 }}
        />
        <div style={{ padding: 16 }}>
          <Empty description="未关联流程实例" image={Empty.PRESENTED_IMAGE_SIMPLE} />
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Tabs
        size="small"
        activeKey={activeTab}
        onChange={setActiveTab}
        items={tabItems}
        tabBarStyle={{ padding: '0 8px', marginBottom: 0 }}
      />
      <div style={{ maxHeight: 500, overflowY: 'auto', padding: '0 4px' }}>
        {renderContent()}
      </div>
    </div>
  );
}
