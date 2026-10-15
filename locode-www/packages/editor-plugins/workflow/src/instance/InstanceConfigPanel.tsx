import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSliders } from 'lucide-react';
import { App, Button, Popconfirm, Select, Spin, TreeSelect } from 'antd';
import type { TreeSelectProps } from 'antd';
import { SwitchField } from '../components/FlowFields';
import { executeFlowHostCommand, FLOW_HOST_COMMAND_IDS } from '../flow-host-adapter';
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

function toTreeData(units: FlowUnitOption[]): NonNullable<TreeSelectProps['treeData']> {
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
  const locale = useCurrentLocale();
  const { message: msgApi } = App.useApp();
  const pluginContext = context.environment?.pluginContext;
  const inspectorState = useFlowInspectorState();
  const { flowInstId, instanceDetail, onInstanceRefresh } = inspectorState;
  const isInstanceMode = inspectorState.mode === 'instance';

  const [loading, setLoading] = useState(false);
  const [userOptions, setUserOptions] = useState<FlowUserOption[]>([]);
  const [unitTree, setUnitTree] = useState<NonNullable<TreeSelectProps['treeData']>>([]);
  const [draft, setDraft] = useState<InstanceConfigDraft | null>(null);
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
      .catch(() => {})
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
          setDraft((previous) => (previous ? { ...previous, isSuspended: checked } : previous));
          await onInstanceRefresh?.();
          msgApi.success(
            checked
              ? workflowText('instanceConfigPanel.handleSuspendToggle.paused')
              : workflowText('instanceConfigPanel.handleSuspendToggle.resumed'),
          );
        })
        .catch((err) =>
          msgApi.error(
            err instanceof Error
              ? err.message
              : workflowText('instanceConfigPanel.handleSuspendToggle.operationFailed'),
          ),
        );
    },
    [pluginContext, flowInstId, onInstanceRefresh, msgApi],
  );

  const handlePauseTimerToggle = useCallback(
    (checked: boolean) => {
      if (!pluginContext || !flowInstId) return;
      const payload = { flowInstId, timerStatus: checked ? 'P' : 'T' };
      executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.updateInstance, payload)
        .then(async () => {
          setDraft((previous) => (previous ? { ...previous, isPauseTimer: checked } : previous));
          await onInstanceRefresh?.();
          msgApi.success(
            checked
              ? workflowText('instanceConfigPanel.handlePauseTimerToggle.timerPaused')
              : workflowText('instanceConfigPanel.handlePauseTimerToggle.timerResumed'),
          );
        })
        .catch((err) =>
          msgApi.error(
            err instanceof Error
              ? err.message
              : workflowText('instanceConfigPanel.handlePauseTimerToggle.operationFailed'),
          ),
        );
    },
    [pluginContext, flowInstId, onInstanceRefresh, msgApi],
  );

  const handleForceEnd = useCallback(() => {
    if (!pluginContext || !flowInstId) return;
    executeFlowHostCommand(pluginContext, FLOW_HOST_COMMAND_IDS.stopInstance, { flowInstId })
      .then(async () => {
        await onInstanceRefresh?.();
        msgApi.success(workflowText('instanceConfigPanel.handleForceEnd.forciblyEnded'));
      })
      .catch((err) =>
        msgApi.error(
          err instanceof Error
            ? err.message
            : workflowText('instanceConfigPanel.handleForceEnd.operationFailed'),
        ),
      );
  }, [pluginContext, flowInstId, onInstanceRefresh, msgApi]);

  if (!isInstanceMode || !instanceDetail) {
    return (
      <div className="flow-inspector">
        <div className="flow-inspector__empty">
          {workflowText(
            'instanceConfigPanel.InstanceConfigPanel.openAWorkflowInstanceToViewItsProperties',
          )}
        </div>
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
          <span>
            {workflowText('instanceConfigPanel.InstanceConfigPanel.instanceConfiguration')}
          </span>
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
            <div className="flow-inspector__section-title">
              {workflowText('instanceConfigPanel.InstanceConfigPanel.basicInformation')}
            </div>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                {workflowText('instanceConfigPanel.InstanceConfigPanel.workflowInstanceId')}
              </span>
              <input className="flow-inspector__input" value={flowInstId ?? ''} readOnly />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                {workflowText('instanceConfigPanel.InstanceConfigPanel.instanceName')}
              </span>
              <input
                className="flow-inspector__input"
                value={isReady ? draft.flowOptName : ''}
                readOnly
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                {workflowText('instanceConfigPanel.InstanceConfigPanel.businessId')}
              </span>
              <input
                className="flow-inspector__input"
                value={isReady ? draft.flowOptTag : ''}
                readOnly
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                {workflowText('instanceListView.columns.title.flowVersion')}
              </span>
              <input
                className="flow-inspector__input"
                value={
                  instanceDetail?.flowVersion == null
                    ? '-'
                    : `v${instanceDetail.flowVersion}_${instanceDetail.flowPublishTime || '-'}`
                }
                readOnly
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                {workflowText('instanceConfigPanel.InstanceConfigPanel.users')}
              </span>
              <Select
                className="flow-inspector__select"
                style={{ width: '100%' }}
                value={isReady ? draft.userCode : undefined}
                disabled
                options={userSelectOptions}
              />
            </label>
            <label className="flow-inspector__field">
              <span className="flow-inspector__field-label">
                {workflowText('instanceConfigPanel.InstanceConfigPanel.organization')}
              </span>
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
            <div className="flow-inspector__section-title">
              {workflowText('instanceConfigPanel.InstanceConfigPanel.stateManagement')}
            </div>
            <SwitchField
              label={workflowText('instanceConfigPanel.InstanceConfigPanel.label.paused')}
              value={isReady && draft.isSuspended}
              onChange={handleSuspendToggle}
            />
            <SwitchField
              label={workflowText('instanceConfigPanel.InstanceConfigPanel.label.pauseTimer')}
              value={isReady && draft.isPauseTimer}
              onChange={handlePauseTimerToggle}
            />
            <div style={{ textAlign: 'right', marginTop: 8 }}>
              <Popconfirm
                title={workflowText(
                  'instanceConfigPanel.InstanceConfigPanel.title.forciblyEndThisWorkflowInstance',
                )}
                placement="topRight"
                okText={workflowText('confirm')}
                cancelText={workflowText('cancel')}
                onConfirm={handleForceEnd}
              >
                <Button danger size="small">
                  {workflowText('instanceConfigPanel.InstanceConfigPanel.forceEnd')}
                </Button>
              </Popconfirm>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
