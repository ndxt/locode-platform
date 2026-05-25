import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, FileSliders } from 'lucide-react';
import { App, Button, Popconfirm, Select, Spin, TreeSelect } from 'antd';
import type { TreeSelectProps } from 'antd';
import { SwitchField } from '../components/FlowFields';
import {
  executeFlowHostCommand,
  FLOW_HOST_COMMAND_IDS,
} from '../flow-host-adapter';
import { useFlowInspectorState } from '../flow-store';
import type {
  FlowInstanceDetail,
  FlowUnitOption,
  FlowUserOption,
  InstanceConfigDraft,
  InstanceConfigPanelProps,
} from '../types';

function getString(value: unknown): string {
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function buildUserOptions(users: FlowUserOption[]): Array<{ value: string; label: string }> {
  return users
    .filter((u) => u.userCode)
    .map((u) => ({
      value: u.userCode!,
      label: `${u.userName ?? ''} (${u.loginName ?? u.userCode})`,
    }));
}

function buildUnitTree(rows: FlowUnitOption[]): FlowUnitOption[] {
  const map = new Map<string, FlowUnitOption>();
  const roots: FlowUnitOption[] = [];

  for (const row of rows) {
    const unitCode = getString(row.unitCode || row.value);
    if (!unitCode) continue;
    map.set(unitCode, {
      ...row,
      value: unitCode,
      label: getString(row.label || row.unitName || unitCode),
      unitCode,
      unitName: getString(row.unitName || row.label || unitCode),
      children: [],
    });
  }

  for (const item of map.values()) {
    const parentUnit = getString(item.parentUnit);
    const parent = parentUnit ? map.get(parentUnit) : undefined;
    if (parent && parent !== item) {
      parent.children = [...(parent.children ?? []), item];
    } else {
      roots.push(item);
    }
  }

  const stripEmptyChildren = (item: FlowUnitOption): FlowUnitOption => {
    const children = (item.children ?? []).map(stripEmptyChildren);
    const { children: _c, ...rest } = item;
    return children.length > 0 ? { ...rest, children } : rest;
  };

  return roots.map(stripEmptyChildren);
}

function toTreeData(
  units: FlowUnitOption[],
): NonNullable<TreeSelectProps['treeData']> {
  return units.map((u) => ({
    value: u.value,
    title: u.label,
    ...(u.children && u.children.length > 0 ? { children: toTreeData(u.children) } : {}),
  }));
}

function buildDraftFromDetail(detail: FlowInstanceDetail): InstanceConfigDraft {
  return {
    flowOptName: getString(detail.flowOptName),
    flowOptTag: getString(detail.flowOptTag),
    userCode: getString(detail.userCode),
    unitCode: getString(detail.unitCode),
    isSuspended: detail.instState === 'P',
    isPauseTimer: detail.timerStatus === 'P' || detail.timerStatus === 'pause',
  };
}

export function InstanceConfigPanel({ context }: InstanceConfigPanelProps) {
  const { message: msgApi } = App.useApp();
  const pluginContext = context.environment?.pluginContext;
  const inspectorState = useFlowInspectorState();
  const { flowInstId, instanceDetail, onInstanceRefresh } = inspectorState;
  const isInstanceMode = inspectorState.mode === 'instance';

  const [loading, setLoading] = useState(false);
  const [userOptions, setUserOptions] = useState<FlowUserOption[]>([]);
  const [unitTree, setUnitTree] = useState<NonNullable<TreeSelectProps['treeData']>>([]);
  const [draft, setDraft] = useState<InstanceConfigDraft | null>(null);
  const [exportingImage, setExportingImage] = useState(false);

  const pluginCtxRef = useRef(pluginContext);
  useEffect(() => {
    pluginCtxRef.current = pluginContext;
  }, [pluginContext]);

  // Load users and units
  useEffect(() => {
    if (!pluginContext || !isInstanceMode) return;
    setLoading(true);
    Promise.all([
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUsers, undefined),
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.listUnits, undefined),
    ])
      .then(([users, units]) => {
        setUserOptions(users ?? []);
        setUnitTree(toTreeData(buildUnitTree(units ?? [])));
      })
      .catch(() => { })
      .finally(() => setLoading(false));
  }, [pluginContext, isInstanceMode]);

  // Sync draft from instanceDetail
  useEffect(() => {
    if (instanceDetail) {
      setDraft(buildDraftFromDetail(instanceDetail));
    }
  }, [instanceDetail]);

  const userSelectOptions = useMemo(() => buildUserOptions(userOptions), [userOptions]);

  const handleSuspendToggle = useCallback(
    (checked: boolean) => {
      if (!pluginContext || !flowInstId) return;
      const cmd = checked
        ? FLOW_HOST_COMMAND_IDS.suspendInstance
        : FLOW_HOST_COMMAND_IDS.activateInstance;
      executeFlowHostCommand(pluginContext, cmd, { flowInstId })
        .then(async () => {
          setDraft((previous) =>
            previous ? { ...previous, isSuspended: checked } : previous,
          );
          await onInstanceRefresh?.();
          msgApi.success(checked ? '已暂停' : '已唤醒');
        })
        .catch((err) => msgApi.error(err instanceof Error ? err.message : '操作失败'));
    },
    [pluginContext, flowInstId, onInstanceRefresh, msgApi],
  );

  const handlePauseTimerToggle = useCallback(
    (checked: boolean) => {
      if (!pluginContext || !flowInstId) return;
      const payload = { flowInstId, timerStatus: checked ? 'P' : 'T' };
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateInstance, payload)
        .then(async () => {
          setDraft((previous) =>
            previous ? { ...previous, isPauseTimer: checked } : previous,
          );
          await onInstanceRefresh?.();
          msgApi.success(checked ? '已暂停计时' : '已恢复计时');
        })
        .catch((err) => msgApi.error(err instanceof Error ? err.message : '操作失败'));
    },
    [pluginContext, flowInstId, onInstanceRefresh, msgApi],
  );

  const handleForceEnd = useCallback(() => {
    if (!pluginContext || !flowInstId) return;
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.stopInstance, { flowInstId })
      .then(async () => {
        await onInstanceRefresh?.();
        msgApi.success('已强制结束');
      })
      .catch((err) => msgApi.error(err instanceof Error ? err.message : '操作失败'));
  }, [pluginContext, flowInstId, onInstanceRefresh, msgApi]);

  const handleExportImage = useCallback(() => {
    if (!inspectorState.onExportFlowImage) {
      msgApi.warning('实例画布尚未准备好');
      return;
    }
    setExportingImage(true);
    inspectorState
      .onExportFlowImage()
      .then(() => msgApi.success('图片已导出'))
      .catch((err) => msgApi.error(err instanceof Error ? err.message : '导出图片失败'))
      .finally(() => setExportingImage(false));
  }, [inspectorState, msgApi]);

  const handleExportJson = useCallback(() => {
    if (!inspectorState.onExportFlowJson) {
      msgApi.warning('实例数据尚未准备好');
      return;
    }
    try {
      inspectorState.onExportFlowJson();
      msgApi.success('JSON 已导出');
    } catch (err) {
      msgApi.error(err instanceof Error ? err.message : '导出 JSON 失败');
    }
  }, [inspectorState, msgApi]);

  if (!isInstanceMode || !instanceDetail) {
    return (
      <div className="flow-inspector">
        <div className="flow-inspector__empty">打开流程实例后显示实例属性。</div>
      </div>
    );
  }

  const isReady = draft !== null;

  return (
    <div className="flow-inspector">
      <div className="flow-inspector__header">
        <div className="flow-inspector__icon">
          <FileSliders size={14} color="#fff" />
        </div>
        <div className="flow-inspector__title">
          <span>实例配置</span>
          <small>WORKFLOW.INSTANCE</small>
        </div>
      </div>

      {loading ? (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : (
        <>
          {/* ---- 基本信息 ---- */}
          <div className="flow-inspector__section">
            <div className="flow-inspector__section-title">基本信息</div>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">流程实例号</span>
              <input
                className="flow-inspector__input"
                value={flowInstId ?? ''}
                readOnly
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">实例名称</span>
              <input
                className="flow-inspector__input"
                value={isReady ? draft.flowOptName : ''}
                readOnly
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">业务号</span>
              <input
                className="flow-inspector__input"
                value={isReady ? draft.flowOptTag : ''}
                readOnly
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">用户</span>
              <Select
                className="flow-inspector__select"
                style={{ width: '100%' }}
                value={isReady ? draft.userCode : undefined}
                disabled
                options={userSelectOptions}
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">机构</span>
              <TreeSelect
                className="flow-inspector__select"
                style={{ width: '100%' }}
                value={isReady ? draft.unitCode : undefined}
                disabled
                treeDefaultExpandAll
                treeData={unitTree}
              />
            </label>
          </div>
          <div className="flow-inspector__section">
            <div className="flow-inspector__section-title">状态管理</div>
            <SwitchField
              label="暂停"
              value={isReady && draft.isSuspended}
              onChange={handleSuspendToggle}
            />
            <SwitchField
              label="暂停计时"
              value={isReady && draft.isPauseTimer}
              onChange={handlePauseTimerToggle}
            />
            <div style={{ textAlign: 'right', marginTop: 8 }}>
              <Popconfirm
                title="确认强制结束该流程实例？"
                placement="topRight"
                okText="确认"
                cancelText="取消"
                onConfirm={handleForceEnd}
              >
                <Button danger size="small">
                  强制结束
                </Button>
              </Popconfirm>
            </div>
          </div>
          <div className="flow-inspector__section">
            <div className="flow-inspector__section-title">导出</div>
            <div className="flow-inspector__actions">
              <Button
                size="small"
                icon={<Download size={13} />}
                loading={exportingImage}
                disabled={!inspectorState.onExportFlowImage}
                onClick={handleExportImage}
              >
                导出图片
              </Button>
              <Button
                size="small"
                icon={<Download size={13} />}
                disabled={!inspectorState.onExportFlowJson}
                onClick={handleExportJson}
              >
                导出 JSON
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
