import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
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

function localizedEnumOption(value: string | number, key: string): ContractEnumOption {
  return {
    value,
    get label() {
      return gatewayText(key);
    },
  };
}

const gatewayTaskTypeOptions = [
  localizedEnumOption('G', 'meta.taskTypes.G'),
  localizedEnumOption('P', 'meta.taskTypes.P'),
  localizedEnumOption('U', 'meta.taskTypes.U'),
  localizedEnumOption('D', 'meta.taskTypes.D'),
  localizedEnumOption('T', 'meta.taskTypes.T'),
  localizedEnumOption('M', 'meta.taskTypes.M'),
  localizedEnumOption('S', 'meta.taskTypes.S'),
];

const gatewayLogLevelOptions = [
  localizedEnumOption(1, 'meta.logLevels.error'),
  localizedEnumOption(3, 'meta.logLevels.info'),
  localizedEnumOption(7, 'meta.logLevels.debug'),
];

const gatewayRequestBodyTypeOptions = [
  localizedEnumOption('obj', 'meta.bodyTypes.object'),
  localizedEnumOption('file', 'meta.bodyTypes.file'),
];

function buildContract(
  meta: GatewayDocumentMeta,
  modules: ContractEnumOption[],
): ComponentContract {
  const props: Record<string, ContractProp> = {
    moduleId: {
      type: 'enum',
      enum: modules,
      default: meta.moduleId ?? '',
      get description() {
        return gatewayText('meta.help.moduleId');
      },
    },
    taskType: {
      type: 'enum',
      enum: gatewayTaskTypeOptions,
      default: meta.taskType,
      get description() {
        return gatewayText('meta.help.taskType');
      },
      required: true,
    },
    optDesc: {
      type: 'string',
      default: meta.optDesc ?? '',
      get description() {
        return gatewayText('meta.help.optDesc');
      },
    },
    exitWhenError: {
      type: 'boolean',
      default: meta.exitWhenError ?? false,
      get description() {
        return gatewayText('meta.help.exitWhenError');
      },
    },
    logLevel: {
      type: 'enum',
      enum: gatewayLogLevelOptions,
      default: meta.logLevel ?? 1,
      get description() {
        return gatewayText('meta.help.logLevel');
      },
    },
    apiTag: {
      type: 'string',
      default: meta.apiTag ?? '',
      get description() {
        return gatewayText('meta.help.apiTag');
      },
    },
    fakeData: {
      type: 'any',
      default: meta.fakeData ?? '',
      get description() {
        return gatewayText('meta.help.fakeData');
      },
    },
  };

  if (meta.taskType === 'T') {
    props.taskCron = {
      type: 'string',
      default: meta.taskCron ?? '',
      get description() {
        return gatewayText('meta.help.taskCron');
      },
    };
    // 数据中台作业配置（写入 extProps.job，后端 JobConfig 读取；详见阶段0计划）
    props.jobUpstreamDeps = {
      type: 'string',
      default: meta.jobUpstreamDeps ?? '',
      get description() {
        return gatewayText('meta.help.jobUpstreamDeps');
      },
    };
    props.jobBusinessDateExpr = {
      type: 'string',
      default: meta.jobBusinessDateExpr ?? '',
      get description() {
        return gatewayText('meta.help.jobBusinessDateExpr');
      },
    };
    props.jobRetryCount = {
      type: 'string',
      default: meta.jobRetryCount ?? '',
      get description() {
        return gatewayText('meta.help.jobRetryCount');
      },
    };
    props.jobRetryIntervalSeconds = {
      type: 'string',
      default: meta.jobRetryIntervalSeconds ?? '',
      get description() {
        return gatewayText('meta.help.jobRetryIntervalSeconds');
      },
    };
    props.jobTimeoutSeconds = {
      type: 'string',
      default: meta.jobTimeoutSeconds ?? '',
      get description() {
        return gatewayText('meta.help.jobTimeoutSeconds');
      },
    };
    props.jobAlertTargets = {
      type: 'string',
      default: meta.jobAlertTargets ?? '',
      get description() {
        return gatewayText('meta.help.jobAlertTargets');
      },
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
      get description() {
        return gatewayText('meta.help.routeUrl');
      },
      required: true,
    };
    props.requestBodyType = {
      type: 'enum',
      enum: gatewayRequestBodyTypeOptions,
      default: meta.requestBodyType ?? 'obj',
      get description() {
        return gatewayText('meta.help.requestBodyType');
      },
      required: true,
    };
  }

  return {
    componentType: 'Gateway.ApiMeta',
    get displayNameKey() {
      return gatewayText('meta.title');
    },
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
  useCurrentLocale();
  const [modules, setModules] = useState<ContractEnumOption[]>([
    localizedEnumOption('', 'meta.commonModule'),
  ]);
  const [commonModuleId, setCommonModuleId] = useState('');
  const [moduleError, setModuleError] = useState('');
  useEffect(() => {
    let active = true;
    const backend = pluginContext?.backend;
    setModules([localizedEnumOption('', 'meta.commonModule')]);
    setCommonModuleId('');
    setModuleError('');
    if (!backend?.request || !backend.applicationId) return;
    void backend
      .request<unknown>(`/app/module/list/${encodeURIComponent(backend.applicationId)}`)
      .then((payload) => {
        const rows = Array.isArray(payload) ? payload : (payload as { data?: unknown })?.data;
        if (!Array.isArray(rows)) throw new Error(gatewayText('meta.invalidModules'));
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
            throw new Error(gatewayText('meta.duplicateModule'));
          const common = currentModules.filter((row) => row.moduleType === 'C');
          if (common.length > 1) throw new Error(gatewayText('meta.duplicateCommonModule'));
          const options = currentModules.map((row) => enumOption(row.moduleId, row.moduleName));
          setCommonModuleId(common[0]?.moduleId ?? '');
          setModules(
            common.length === 1
              ? options
              : [localizedEnumOption('', 'meta.selectModule'), ...options],
          );
          setModuleError('');
        }
      })
      .catch(() => {
        if (active) setModuleError('meta.loadModuleFailed');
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
      {moduleError && <p role="alert">{gatewayText(moduleError)}</p>}
      <div className="gateway-config-panel__header">
        <div className="gateway-config-panel__title-row">
          <div className="gateway-config-panel__icon" style={{ backgroundColor: '#334155' }}>
            <Settings2 size={14} color="#fff" />
          </div>
          <div className="gateway-config-panel__title">
            <div className="gateway-config-panel__name">{gatewayText('meta.title')}</div>
            <div className="gateway-config-panel__type">Gateway.API</div>
            {fileId ? (
              <div className="gateway-config-panel__file-id" title={fileId}>
                <span className="gateway-config-panel__file-id-label">
                  {gatewayText('meta.fileId')}
                </span>
                <span className="gateway-config-panel__file-id-value">{fileId}</span>
                <button
                  type="button"
                  className="gateway-config-panel__file-id-copy"
                  onClick={() => void handleCopyFileId()}
                  title={gatewayText(fileIdCopied ? 'meta.copied' : 'meta.copyFileId')}
                  aria-label={gatewayText(fileIdCopied ? 'meta.copied' : 'meta.copyFileId')}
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
