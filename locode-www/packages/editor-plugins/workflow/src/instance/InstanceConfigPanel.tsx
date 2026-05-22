import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSliders } from 'lucide-react';
import { App, Button, Select, Spin, Switch, TreeSelect } from 'antd';
import type { TreeSelectProps } from 'antd';
import {
  executeFlowHostCommand,
  FLOW_HOST_COMMAND_IDS,
} from '../flow-host-adapter';
import { useFlowInspectorState } from '../flow-store';
import type {
  FlowInstanceDetail,
  FlowUnitOption,
  FlowUserOption,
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

interface InstanceDraft {
  flowOptName: string;
  flowOptTag: string;
  userCode: string;
  unitCode: string;
  isSuspended: boolean;
  isPauseTimer: boolean;
}

function buildDraftFromDetail(detail: FlowInstanceDetail): InstanceDraft {
  return {
    flowOptName: getString(detail.flowOptName),
    flowOptTag: getString(detail.flowOptTag),
    userCode: getString(detail.userCode),
    unitCode: getString(detail.unitCode),
    isSuspended: detail.instState === 'P',
    isPauseTimer: detail.timerStatus === 'pause',
  };
}

export function InstanceConfigPanel({ context }: InstanceConfigPanelProps) {
  const { message: msgApi } = App.useApp();
  const pluginContext = context.environment?.pluginContext;
  const inspectorState = useFlowInspectorState();
  const { flowInstId, instanceDetail } = inspectorState;
  const isInstanceMode = inspectorState.mode === 'instance';

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [userOptions, setUserOptions] = useState<FlowUserOption[]>([]);
  const [unitTree, setUnitTree] = useState<NonNullable<TreeSelectProps['treeData']>>([]);
  const [draft, setDraft] = useState<InstanceDraft | null>(null);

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

  const patchDraft = useCallback(
    (patch: Partial<InstanceDraft>) => {
      setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    },
    [],
  );

  const userSelectOptions = useMemo(() => buildUserOptions(userOptions), [userOptions]);

  const handleSave = useCallback(() => {
    if (!draft || !pluginContext || !flowInstId) return;
    setSaving(true);
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateInstance, {
      flowInstId,
      flowOptName: draft.flowOptName,
      flowOptTag: draft.flowOptTag,
      userCode: draft.userCode,
      unitCode: draft.unitCode,
    })
      .then(() => msgApi.success('保存成功'))
      .catch((err) => msgApi.error(err instanceof Error ? err.message : '保存失败'))
      .finally(() => setSaving(false));
  }, [draft, pluginContext, flowInstId, msgApi]);

  const handleSuspendToggle = useCallback(
    (checked: boolean) => {
      if (!pluginContext || !flowInstId) return;
      const cmd = checked
        ? FLOW_HOST_COMMAND_IDS.suspendInstance
        : FLOW_HOST_COMMAND_IDS.activateInstance;
      executeFlowHostCommand(pluginContext, cmd, { flowInstId })
        .then(() => msgApi.success(checked ? '已暂停' : '已唤醒'))
        .catch((err) => msgApi.error(err instanceof Error ? err.message : '操作失败'));
    },
    [pluginContext, flowInstId, msgApi],
  );

  const handlePauseTimerToggle = useCallback(
    (checked: boolean) => {
      if (!pluginContext || !flowInstId) return;
      const payload = { flowInstId, timerStatus: checked ? 'pause' : 'run' };
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateInstance, payload)
        .then(() => msgApi.success(checked ? '已暂停计时' : '已恢复计时'))
        .catch((err) => msgApi.error(err instanceof Error ? err.message : '操作失败'));
    },
    [pluginContext, flowInstId, msgApi],
  );

  const handleForceEnd = useCallback(() => {
    if (!pluginContext || !flowInstId) return;
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.stopInstance, { flowInstId })
      .then(() => msgApi.success('已强制结束'))
      .catch((err) => msgApi.error(err instanceof Error ? err.message : '操作失败'));
  }, [pluginContext, flowInstId, msgApi]);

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

            {/* 流程实例号 */}
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">流程实例号</span>
              <input
                className="flow-inspector__input"
                value={flowInstId ?? ''}
                readOnly
                style={{ backgroundColor: '#f5f5f5', cursor: 'default' }}
              />
            </label>

            {/* 实例名称 */}
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                <span className="flow-inspector__field-required">*</span>实例名称
              </span>
              <input
                className="flow-inspector__input"
                value={isReady ? draft.flowOptName : ''}
                disabled={!isReady}
                placeholder="请输入实例名称"
                onChange={(e) => patchDraft({ flowOptName: e.target.value })}
              />
            </label>

            {/* 业务号 */}
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                <span className="flow-inspector__field-required">*</span>业务号
              </span>
              <input
                className="flow-inspector__input"
                value={isReady ? draft.flowOptTag : ''}
                disabled={!isReady}
                placeholder="请输入业务号"
                onChange={(e) => patchDraft({ flowOptTag: e.target.value })}
              />
            </label>

            {/* 用户 */}
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                <span className="flow-inspector__field-required">*</span>用户
              </span>
              <Select
                className="flow-config__select"
                style={{ width: '100%' }}
                value={isReady ? draft.userCode : undefined}
                disabled={!isReady}
                showSearch
                allowClear
                placeholder="请选择用户"
                optionFilterProp="label"
                options={userSelectOptions}
                onChange={(value) => patchDraft({ userCode: value ?? '' })}
              />
            </label>

            {/* 机构 */}
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                <span className="flow-inspector__field-required">*</span>机构
              </span>
              <TreeSelect
                className="flow-config__select"
                style={{ width: '100%' }}
                value={isReady ? draft.unitCode : undefined}
                disabled={!isReady}
                showSearch
                allowClear
                treeDefaultExpandAll
                treeNodeFilterProp="title"
                treeData={unitTree}
                placeholder="请选择机构"
                onChange={(value) => patchDraft({ unitCode: value ?? '' })}
              />
            </label>

            {/* 保存 */}
            <div style={{ textAlign: 'right', marginTop: 8 }}>
              <Button type="primary" disabled={!isReady} loading={saving} onClick={handleSave}>
                保存
              </Button>
            </div>
          </div>

          {/* ---- 状态管理 ---- */}
          <div className="flow-inspector__section">
            <div className="flow-inspector__section-title">状态管理</div>

            <label className="flow-inspector__field" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="flow-inspector__field-label">暂停</span>
              <Switch
                size="small"
                checked={isReady && draft.isSuspended}
                disabled={!isReady}
                onChange={(checked) => handleSuspendToggle(checked)}
              />
            </label>

            <label className="flow-inspector__field" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="flow-inspector__field-label">暂停计时</span>
              <Switch
                size="small"
                checked={isReady && draft.isPauseTimer}
                disabled={!isReady}
                onChange={(checked) => handlePauseTimerToggle(checked)}
              />
            </label>

            <div style={{ textAlign: 'right', marginTop: 8 }}>
              <Button danger disabled={!isReady} onClick={handleForceEnd}>
                强制结束
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
