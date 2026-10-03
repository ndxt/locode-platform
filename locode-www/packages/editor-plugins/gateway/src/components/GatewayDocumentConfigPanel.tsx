import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, Settings2 } from 'lucide-react';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import type { EditorDiagnostic, PluginContext } from '@shenbi/editor-plugin-api';
import {
  getPresentedFileDiagnostics,
  isDiagnosticPresentationEnabled,
  useDiagnosticStore,
} from '@shenbi/editor-ui';
import {
  COMPONENT_CONTRACT_V1_VERSION,
  defineContractProps,
  type ComponentContract,
  type ContractEnumOption,
  type ContractProp,
  type SchemaNode,
} from '@shenbi/schema';
import type { GatewayDocumentMeta } from '../types';
import { getGatewayDefaultMeta } from '../types';

export interface GatewayDocumentConfigPanelProps {
  fileId?: string | undefined;
  pluginContext?: PluginContext | undefined;
  meta?: GatewayDocumentMeta | undefined;
  onChange: (meta: GatewayDocumentMeta) => void;
}

function normalizeMeta(meta?: GatewayDocumentMeta): GatewayDocumentMeta {
  return getGatewayDefaultMeta(meta);
}

function normalizePatchedMeta(
  meta: GatewayDocumentMeta,
  patch: Record<string, unknown>,
): GatewayDocumentMeta {
  const nextMeta = {
    ...meta,
    ...patch,
  } as GatewayDocumentMeta;

  const rawLogLevel = patch.logLevel;
  if (typeof rawLogLevel === 'string' && rawLogLevel.trim()) {
    const parsed = Number(rawLogLevel);
    if (!Number.isNaN(parsed)) {
      nextMeta.logLevel = parsed;
    }
  }

  if (typeof nextMeta.routeUrl === 'string' && !nextMeta.routeUrl.trim()) {
    nextMeta.routeUrl = '/';
  }

  return normalizeMeta(nextMeta);
}

function enumOption(value: string | number, label: string): ContractEnumOption {
  return { value, label };
}

function buildMetaFieldErrors(diagnostics: EditorDiagnostic[]): Record<string, string> {
  const next: Record<string, string> = {};
  for (const diagnostic of diagnostics) {
    if (diagnostic.level !== 'error') {
      continue;
    }
    if (diagnostic.anchors?.nodeId) {
      continue;
    }
    const fieldKey = diagnostic.anchors?.fieldKey;
    if (!fieldKey || next[fieldKey]) {
      continue;
    }
    next[fieldKey] = diagnostic.message;
  }
  return next;
}

const gatewayTaskTypeOptions = [
  enumOption('G', 'GET Request'),
  enumOption('P', 'POST Request'),
  enumOption('U', 'PUT Request'),
  enumOption('D', 'DELETE Request'),
  enumOption('T', 'Timer Task'),
  enumOption('M', 'Message Trigger'),
  enumOption('S', 'Sub Route'),
];

const gatewayLogLevelOptions = [
  enumOption(1, 'Error'),
  enumOption(3, 'Info'),
  enumOption(7, 'Debug'),
];

const gatewayRequestBodyTypeOptions = [enumOption('obj', 'Object'), enumOption('file', 'File')];

function buildContract(
  meta: GatewayDocumentMeta,
  modules: ContractEnumOption[],
): ComponentContract {
  const props: Record<string, ContractProp> = {
    moduleId: {
      type: 'enum',
      enum: modules,
      default: meta.moduleId ?? '',
      description: '归属模块',
    },
    taskType: {
      type: 'enum',
      enum: gatewayTaskTypeOptions,
      default: meta.taskType,
      description: '接口类型',
      required: true,
    },
    optDesc: {
      type: 'string',
      default: meta.optDesc ?? '',
      description: '接口说明',
    },
    exitWhenError: {
      type: 'boolean',
      default: meta.exitWhenError ?? false,
      description: '执行出错时是否立即中断',
    },
    logLevel: {
      type: 'enum',
      enum: gatewayLogLevelOptions,
      default: meta.logLevel ?? 1,
      description: '日志级别：1=ERROR, 3=INFO, 7=DEBUG',
    },
    apiTag: {
      type: 'string',
      default: meta.apiTag ?? '',
      description: '接口标签',
    },
    fakeData: {
      type: 'any',
      default: meta.fakeData ?? '',
      description: '桩数据，支持 JSON 或字符串',
    },
  };

  if (meta.taskType === 'T') {
    props.taskCron = {
      type: 'string',
      default: meta.taskCron ?? '',
      description: '定时任务 Cron 表达式',
    };
    // 数据中台作业配置（写入 extProps.job，后端 JobConfig 读取；详见阶段0计划）
    props.jobUpstreamDeps = {
      type: 'string',
      default: meta.jobUpstreamDeps ?? '',
      description: '上游作业ID列表（逗号分隔，DAG 依赖）',
    };
    props.jobBusinessDateExpr = {
      type: 'string',
      default: meta.jobBusinessDateExpr ?? '',
      description: '业务日期表达式（如 T-1）',
    };
    props.jobRetryCount = {
      type: 'string',
      default: meta.jobRetryCount ?? '',
      description: '失败重试次数（0=不重试）',
    };
    props.jobRetryIntervalSeconds = {
      type: 'string',
      default: meta.jobRetryIntervalSeconds ?? '',
      description: '重试间隔秒（默认 300）',
    };
    props.jobTimeoutSeconds = {
      type: 'string',
      default: meta.jobTimeoutSeconds ?? '',
      description: '作业超时秒（<=0 不限时）',
    };
    props.jobAlertTargets = {
      type: 'string',
      default: meta.jobAlertTargets ?? '',
      description: '告警目标（逗号分隔，用户/角色 code）',
    };
  }

  if (
    meta.taskType === 'G' ||
    meta.taskType === 'P' ||
    meta.taskType === 'U' ||
    meta.taskType === 'D'
  ) {
    props.routeUrl = {
      type: 'string',
      default: meta.routeUrl,
      description: '接口路由地址',
      required: true,
    };
    props.requestBodyType = {
      type: 'enum',
      enum: gatewayRequestBodyTypeOptions,
      default: meta.requestBodyType ?? 'obj',
      description: '请求体类型',
      required: true,
    };
  }

  return {
    componentType: 'Gateway.ApiMeta',
    displayNameKey: '接口配置',
    version: COMPONENT_CONTRACT_V1_VERSION,
    props: defineContractProps(props),
  };
}

export function GatewayDocumentConfigPanel({
  fileId,
  pluginContext,
  meta,
  onChange,
}: GatewayDocumentConfigPanelProps) {
  const [modules, setModules] = useState<ContractEnumOption[]>([
    enumOption('', '通用模块（默认）'),
  ]);
  const [commonModuleId, setCommonModuleId] = useState('');
  const [moduleError, setModuleError] = useState('');
  useEffect(() => {
    let active = true;
    const backend = pluginContext?.backend;
    setModules([enumOption('', '通用模块（默认）')]);
    setCommonModuleId('');
    setModuleError('');
    if (!backend?.request || !backend.applicationId) return;
    void backend
      .request<unknown>(`/app/module/list/${encodeURIComponent(backend.applicationId)}`)
      .then((payload) => {
        const rows = Array.isArray(payload) ? payload : (payload as { data?: unknown })?.data;
        if (!Array.isArray(rows)) throw new Error('模块清单格式错误');
        if (active) {
          const currentModules = rows.filter(
            (row) =>
              row &&
              row.applicationId === backend.applicationId &&
              typeof row.moduleId === 'string' &&
              row.moduleId.trim() &&
              typeof row.moduleName === 'string' &&
              row.moduleName.trim(),
          );
          if (new Set(currentModules.map((row) => row.moduleId)).size !== currentModules.length)
            throw new Error('模块身份重复');
          const common = currentModules.filter((row) => row.moduleType === 'C');
          if (common.length > 1) throw new Error('当前应用通用模块身份不唯一');
          const options = currentModules.map((row) => enumOption(row.moduleId, row.moduleName));
          setCommonModuleId(common[0]?.moduleId ?? '');
          setModules(common.length === 1 ? options : [enumOption('', '请选择模块'), ...options]);
          setModuleError('');
        }
      })
      .catch(() => {
        if (active) setModuleError('归属模块加载失败，请重新打开接口配置。');
      });
    return () => {
      active = false;
    };
  }, [pluginContext]);
  const normalizedMeta = useMemo(() => normalizeMeta(meta), [meta]);
  const diagnosticsVersion = useDiagnosticStore((state) =>
    fileId ? (state.files[fileId]?.updatedAt ?? 0) : 0,
  );
  const diagnostics = useMemo(
    () => (fileId ? getPresentedFileDiagnostics(fileId, 'api') : []),
    [diagnosticsVersion, fileId],
  );
  const fieldErrors = useMemo(() => buildMetaFieldErrors(diagnostics), [diagnostics]);
  const contract = useMemo(() => buildContract(normalizedMeta, modules), [normalizedMeta, modules]);
  const [fileIdCopied, setFileIdCopied] = useState(false);
  const handleCopyFileId = useCallback(async () => {
    if (!fileId || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(fileId);
      setFileIdCopied(true);
      window.setTimeout(() => setFileIdCopied(false), 2000);
    } catch {
      // 复制失败：静默，用户可重试
    }
  }, [fileId]);
  const selectedNode = useMemo<SchemaNode>(
    () => ({
      id: 'gateway-api-meta',
      component: 'Gateway.ApiMeta',
      props: {
        ...normalizedMeta,
        moduleId: normalizedMeta.moduleId || commonModuleId,
      } as unknown as SchemaNode['props'] & Record<string, unknown>,
    }),
    [normalizedMeta, commonModuleId],
  );

  return (
    <div className="gateway-config-panel gateway-config-panel--inspector">
      {moduleError && <p role="alert">{moduleError}</p>}
      <div className="gateway-config-panel__header">
        <div className="gateway-config-panel__title-row">
          <div className="gateway-config-panel__icon" style={{ backgroundColor: '#334155' }}>
            <Settings2 size={14} color="#fff" />
          </div>
          <div className="gateway-config-panel__title">
            <div className="gateway-config-panel__name">接口配置</div>
            <div className="gateway-config-panel__type">Gateway.API</div>
            {fileId ? (
              <div className="gateway-config-panel__file-id" title={fileId}>
                <span className="gateway-config-panel__file-id-label">文件ID</span>
                <span className="gateway-config-panel__file-id-value">{fileId}</span>
                <button
                  type="button"
                  className="gateway-config-panel__file-id-copy"
                  onClick={() => void handleCopyFileId()}
                  title={fileIdCopied ? '已复制' : '复制文件ID'}
                  aria-label={fileIdCopied ? '已复制' : '复制文件ID'}
                >
                  {fileIdCopied ? <Check size={12} /> : <Copy size={12} />}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="gateway-config-panel__body">
        <SetterPanel
          selectedNode={selectedNode}
          contract={contract}
          fieldErrors={fieldErrors}
          showStaticDiagnostics={isDiagnosticPresentationEnabled('api')}
          onPatchProps={(patch) => onChange(normalizePatchedMeta(normalizedMeta, patch))}
          activeTab="props"
          showLogicSection={false}
        />
      </div>
    </div>
  );
}
