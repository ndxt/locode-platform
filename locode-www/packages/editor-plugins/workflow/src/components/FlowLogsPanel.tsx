import { useEffect, useMemo, useState } from 'react';
import { Tabs, Spin, Empty } from 'antd';
import type { InspectorTabRenderContext, PluginContext } from '@shenbi/editor-plugin-api';
import { ListChecks, CircleDot, AlertTriangle, Users } from 'lucide-react';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
import { useFlowInspectorState } from '../flow-store';
import { useFlowHostAdapter } from '../hooks/useFlowHostAdapter';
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
  const userName = typeof entry.userName === 'string' ? entry.userName.trim() : '';
  const userCode = typeof entry.userCode === 'string' ? entry.userCode.trim() : '';
  const creator = userName || userCode || '-';
  const logDesc = typeof entry.logDesc === 'string' ? entry.logDesc.trim() : '';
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

type LogTabKey = 'flow' | 'node' | 'warning' | 'user';

interface LogState {
  entries: FlowLogEntry[];
  loading: boolean;
  error: string | undefined;
}

type EnabledLogRequest =
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowLogs;
      payload: { flowInstId: string };
      cacheKey: string;
    }
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowWarnings;
      payload: { flowInstId: string };
      cacheKey: string;
    }
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowNodeLogs;
      payload: { flowInstId: string; nodeInstId: string };
      cacheKey: string;
    }
  | {
      enabled: true;
      commandId: typeof FLOW_HOST_COMMAND_IDS.listFlowUserLogs;
      payload: { userCode: string; applicationId?: string };
      cacheKey: string;
    };

type LogRequest = EnabledLogRequest | { enabled: false; cacheKey: string; placeholder?: string };

const logRequestInflight = new Map<string, Promise<FlowLogEntry[]>>();

function executeLogRequest(
  pluginContext: PluginContext | undefined,
  request: EnabledLogRequest,
): Promise<FlowLogEntry[]> {
  switch (request.commandId) {
    case FLOW_HOST_COMMAND_IDS.listFlowLogs:
      return executeFlowHostCommand(pluginContext, request.commandId, request.payload);
    case FLOW_HOST_COMMAND_IDS.listFlowWarnings:
      return executeFlowHostCommand(pluginContext, request.commandId, request.payload);
    case FLOW_HOST_COMMAND_IDS.listFlowNodeLogs:
      return executeFlowHostCommand(pluginContext, request.commandId, request.payload);
    case FLOW_HOST_COMMAND_IDS.listFlowUserLogs:
      return executeFlowHostCommand(pluginContext, request.commandId, request.payload);
    default:
      return Promise.resolve([]);
  }
}

function executeCachedLogRequest(
  pluginContext: PluginContext | undefined,
  request: EnabledLogRequest,
): Promise<FlowLogEntry[]> {
  const existingRequest = logRequestInflight.get(request.cacheKey);
  if (existingRequest) {
    return existingRequest;
  }

  const nextRequest = executeLogRequest(pluginContext, request)
    .then((result) => (Array.isArray(result) ? result : []))
    .finally(() => {
      if (logRequestInflight.get(request.cacheKey) === nextRequest) {
        logRequestInflight.delete(request.cacheKey);
      }
    });
  logRequestInflight.set(request.cacheKey, nextRequest);
  return nextRequest;
}

function useLogFetch(pluginContext: PluginContext | undefined, request: LogRequest) {
  const [state, setState] = useState<LogState>({
    entries: [],
    loading: false,
    error: undefined,
  });

  useEffect(() => {
    if (!request.enabled) {
      setState({ entries: [], loading: false, error: undefined });
      return;
    }

    let cancelled = false;
    setState({ entries: [], loading: true, error: undefined });

    void executeCachedLogRequest(pluginContext, request)
      .then((result) => {
        if (!cancelled) {
          setState({
            entries: Array.isArray(result) ? result : [],
            loading: false,
            error: undefined,
          });
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setState({
            entries: [],
            loading: false,
            error: e instanceof Error ? e.message : '加载失败',
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pluginContext, request]);

  return state;
}

export function FlowLogsPanel({ context }: { context: InspectorTabRenderContext }) {
  const pluginContext = context.environment?.pluginContext;
  const inspectorState = useFlowInspectorState();
  const flowInstId = inspectorState.flowInstId;
  const { applicationId } = useFlowHostAdapter(pluginContext);
  const [activeTab, setActiveTab] = useState<LogTabKey>('flow');

  const tabItems = useMemo(
    () => [
      {
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <ListChecks size={12} />
            流程
          </span>
        ),
        key: 'flow',
      },
      {
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <AlertTriangle size={12} />
            预警
          </span>
        ),
        key: 'warning',
      },
      {
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <CircleDot size={12} />
            节点
          </span>
        ),
        key: 'node',
      },
      {
        label: (
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
            <Users size={12} />
            用户
          </span>
        ),
        key: 'user',
      },
    ],
    [],
  );

  const selectedNode = inspectorState.selectedNode;
  const hasSelectedNode = Boolean(selectedNode);
  const nodeInstId = selectedNode?.data?.instance?.records?.[0]?.nodeInstId ?? '';
  const userCode = selectedNode?.data?.instance?.records?.[0]?.userCode ?? '';

  const logRequest = useMemo<LogRequest>(() => {
    const normalizedFlowInstId = flowInstId?.trim();
    if (!normalizedFlowInstId) {
      return { enabled: false, cacheKey: 'empty' };
    }

    switch (activeTab) {
      case 'flow':
        return {
          enabled: true,
          commandId: FLOW_HOST_COMMAND_IDS.listFlowLogs,
          payload: { flowInstId: normalizedFlowInstId },
          cacheKey: `flow:${normalizedFlowInstId}`,
        };
      case 'warning':
        return {
          enabled: true,
          commandId: FLOW_HOST_COMMAND_IDS.listFlowWarnings,
          payload: { flowInstId: normalizedFlowInstId },
          cacheKey: `warning:${normalizedFlowInstId}`,
        };
      case 'node': {
        const normalizedNodeInstId = nodeInstId.trim();
        if (!hasSelectedNode) {
          return {
            enabled: false,
            cacheKey: `node:${normalizedFlowInstId}:unselected`,
            placeholder: '请选择画布节点查看节点操作日志',
          };
        }
        if (!normalizedNodeInstId) {
          return { enabled: false, cacheKey: `node:${normalizedFlowInstId}:empty` };
        }
        return {
          enabled: true,
          commandId: FLOW_HOST_COMMAND_IDS.listFlowNodeLogs,
          payload: { flowInstId: normalizedFlowInstId, nodeInstId: normalizedNodeInstId },
          cacheKey: `node:${normalizedFlowInstId}:${normalizedNodeInstId}`,
        };
      }
      case 'user': {
        const normalizedUserCode = userCode.trim();
        if (!hasSelectedNode) {
          return {
            enabled: false,
            cacheKey: `user:${normalizedFlowInstId}:unselected`,
            placeholder: '请选择画布节点查看用户操作日志',
          };
        }
        if (!normalizedUserCode) {
          return { enabled: false, cacheKey: `user:${normalizedFlowInstId}:empty` };
        }
        return {
          enabled: true,
          commandId: FLOW_HOST_COMMAND_IDS.listFlowUserLogs,
          payload: applicationId
            ? { userCode: normalizedUserCode, applicationId }
            : { userCode: normalizedUserCode },
          cacheKey: `user:${normalizedFlowInstId}:${normalizedUserCode}:${applicationId ?? ''}`,
        };
      }
      default:
        return { enabled: false, cacheKey: 'unknown' };
    }
  }, [activeTab, applicationId, flowInstId, hasSelectedNode, nodeInstId, userCode]);

  const logs = useLogFetch(pluginContext, logRequest);

  const renderContent = () => {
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
    if (!logRequest.enabled && logRequest.placeholder) {
      return (
        <div style={{ padding: 16 }}>
          <Empty description={logRequest.placeholder} image={Empty.PRESENTED_IMAGE_SIMPLE} />
        </div>
      );
    }
    if (logs.entries.length === 0) {
      const emptyTexts: Record<string, string> = {
        flow: '暂无流程操作日志',
        warning: '暂无预警日志',
        node: '暂无节点操作日志',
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
        <Tabs size="small" items={tabItems} tabBarStyle={{ padding: '0 8px', marginBottom: 0 }} />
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
        onChange={(key) => setActiveTab(key as LogTabKey)}
        items={tabItems}
        tabBarStyle={{ padding: '0 8px', marginBottom: 0 }}
      />
      <div style={{ maxHeight: 500, overflowY: 'auto', padding: '0 4px' }}>{renderContent()}</div>
    </div>
  );
}
