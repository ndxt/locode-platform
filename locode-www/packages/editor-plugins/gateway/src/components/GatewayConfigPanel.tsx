import React, { useCallback, useMemo } from 'react';
import {
  Code,
  GitBranch,
  GitCompare,
  ListTree,
  Play,
  Repeat,
  Search,
  Square,
  Variable,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { SetterPanel } from '@shenbi/editor-plugin-setter';
import type { EditorDiagnostic, PluginContext } from '@shenbi/editor-plugin-api';
import {
  getPresentedFileDiagnostics,
  isDiagnosticPresentationEnabled,
  useDiagnosticStore,
} from '@shenbi/editor-ui';
import { resolveContractPresentation, type SchemaNode } from '@shenbi/schema';
import { useCurrentLocale } from '@shenbi/i18n';
import { gatewayText } from '../i18n';
import type { GatewayNode, GatewayNodeKind } from '../types';
import { getBranchConditions, NODE_CONTRACTS } from '../types';
import { applyGatewayNodeConfigDefaults } from '../gateway-document';

export interface GatewayConfigPanelProps {
  fileId?: string | undefined;
  moduleId?: string | undefined;
  selectedNode: GatewayNode | null;
  onUpdateConfig: (
    nodeId: string,
    config: Record<string, unknown>,
    patch?: { label?: string },
  ) => void;
  onClose?: (() => void) | undefined;
  variant?: 'floating' | 'inspector' | undefined;
  pluginContext?: PluginContext | undefined;
  variableOptions?: React.ComponentProps<typeof SetterPanel>['variableOptions'];
  documentParams?: Record<string, unknown> | undefined;
  onDocumentParamsChange?: ((params: Record<string, unknown>) => void) | undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function mergeGatewayConfigPatches(
  currentConfig: Record<string, unknown>,
  ...patches: Array<Record<string, unknown>>
): Record<string, unknown> {
  const nextConfig = { ...currentConfig };
  for (const patch of patches) {
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) {
        delete nextConfig[key];
      } else {
        nextConfig[key] = value;
      }
    }
  }
  return nextConfig;
}

function areGatewayConfigValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function areGatewayConfigsEqual(
  left: Record<string, unknown>,
  right: Record<string, unknown>,
): boolean {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  return leftKeys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(right, key) &&
      areGatewayConfigValuesEqual(left[key], right[key]),
  );
}

function normalizeQueryParamsValue(value: unknown): unknown {
  if (isRecord(value) && value.__type__ === 'list-as-map' && Array.isArray(value.value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return {
      __type__: 'list-as-map',
      value,
    };
  }
  return value;
}

function normalizeBranchConditionsPatch(
  currentConfig: Record<string, unknown>,
  nextConditions: unknown,
): Record<string, unknown>[] {
  const existingConditions = getBranchConditions(currentConfig);
  const rawConditions = Array.isArray(nextConditions) ? nextConditions : [];

  return rawConditions
    .filter((condition): condition is Record<string, unknown> => isRecord(condition))
    .map((condition, index) => {
      const legacyStepOrder =
        typeof condition.stepOrder === 'string' && condition.stepOrder.trim()
          ? Number(condition.stepOrder)
          : condition.stepOrder;
      const order =
        typeof condition.order === 'number' && Number.isFinite(condition.order)
          ? condition.order
          : typeof legacyStepOrder === 'number' && Number.isFinite(legacyStepOrder)
            ? legacyStepOrder
            : index + 1;

      return {
        id:
          typeof condition.id === 'string' && condition.id.trim()
            ? condition.id.trim()
            : (existingConditions[index]?.id ?? `condition-${index + 1}`),
        name:
          typeof condition.name === 'string' && condition.name.trim()
            ? condition.name.trim()
            : `条件 ${index + 1}`,
        expression: typeof condition.expression === 'string' ? condition.expression : '',
        order,
      };
    });
}

function normalizeGatewayPatch(
  kind: GatewayNodeKind,
  currentConfig: Record<string, unknown>,
  patch: Record<string, unknown>,
): Record<string, unknown> {
  const nextPatch = { ...patch };

  if (kind === 'branch' && Object.prototype.hasOwnProperty.call(nextPatch, 'conditions')) {
    nextPatch.conditions = normalizeBranchConditionsPatch(currentConfig, nextPatch.conditions);
  }

  if (kind === 'loop-break') {
    nextPatch.endType = 'break';
  }

  if (kind === 'loop-continue') {
    nextPatch.endType = 'continue';
  }

  if (kind === 'query') {
    const nextQueryType =
      typeof nextPatch.queryType === 'string'
        ? nextPatch.queryType
        : typeof currentConfig.queryType === 'string'
          ? currentConfig.queryType
          : 'get';

    if (Object.prototype.hasOwnProperty.call(nextPatch, 'queryParams')) {
      nextPatch.queryParams = normalizeQueryParamsValue(nextPatch.queryParams);
    } else if (Array.isArray(currentConfig.queryParams)) {
      nextPatch.queryParams = normalizeQueryParamsValue(currentConfig.queryParams);
    }

    if (
      nextQueryType !== 'list' &&
      (Object.prototype.hasOwnProperty.call(nextPatch, 'queryType') ||
        Object.prototype.hasOwnProperty.call(nextPatch, 'isReturnPageInfo') ||
        currentConfig.isReturnPageInfo === true)
    ) {
      nextPatch.isReturnPageInfo = false;
    }
  }

  return nextPatch;
}

function buildFieldErrors(
  diagnostics: EditorDiagnostic[],
  nodeId?: string,
): Record<string, string> {
  if (!nodeId) {
    return {};
  }

  const next: Record<string, string> = {};
  for (const diagnostic of diagnostics) {
    if (diagnostic.level !== 'error') {
      continue;
    }
    if (diagnostic.anchors?.nodeId !== nodeId) {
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

const kindIcons: Partial<Record<GatewayNodeKind, LucideIcon>> = {
  start: Play,
  end: Square,
  branch: GitBranch,
  'data-definition': Variable,
  'define-data': Variable,
  'loop-start': Repeat,
  'loop-end': Repeat,
  'loop-break': Repeat,
  'loop-continue': Repeat,
  script: Code,
  'sql-analyze': Search,
  'schema-inspect': ListTree,
  'record-match': GitCompare,
};

export function GatewayConfigPanel({
  fileId,
  moduleId,
  selectedNode,
  onUpdateConfig,
  onClose,
  variant = 'floating',
  pluginContext,
  variableOptions,
  documentParams,
  onDocumentParamsChange,
}: GatewayConfigPanelProps) {
  const locale = useCurrentLocale();
  void documentParams;
  void onDocumentParamsChange;

  const kind = selectedNode?.data?.kind as GatewayNodeKind | undefined;
  const nodeId = selectedNode?.id;
  const config = (selectedNode?.data?.config ?? {}) as Record<string, unknown>;
  const contract = useMemo(() => {
    const source = kind ? NODE_CONTRACTS[kind] : undefined;
    if (!source?.props || kind !== 'create-flow') return source;
    return {
      ...source,
      props: source.props.map((entry) => {
        const setter = entry.prop.setter;
        if (typeof setter !== 'object' || setter.commandId !== 'locode.flow.listGatewayFlowOptions')
          return entry;
        return {
          ...entry,
          prop: {
            ...entry.prop,
            setter: {
              ...setter,
              commandPayload: { fileId, moduleId: moduleId?.trim() ?? '' },
            },
          },
        };
      }),
    };
  }, [fileId, kind, moduleId]);
  const presentation = contract
    ? resolveContractPresentation(contract, locale, 'gateway')
    : undefined;
  const diagnosticsVersion = useDiagnosticStore((state) =>
    fileId ? (state.files[fileId]?.updatedAt ?? 0) : 0,
  );
  const diagnostics = useMemo(
    () => (fileId ? getPresentedFileDiagnostics(fileId, 'api') : []),
    [diagnosticsVersion, fileId],
  );
  const fieldErrors = useMemo(() => buildFieldErrors(diagnostics, nodeId), [diagnostics, nodeId]);

  const setterNode = useMemo<SchemaNode | undefined>(() => {
    if (!selectedNode || !contract) {
      return undefined;
    }
    return {
      id: selectedNode.id,
      component: contract.componentType,
      props: {
        ...config,
        name: selectedNode.data.label,
      } as SchemaNode['props'] & Record<string, unknown>,
    };
  }, [config, contract, selectedNode]);

  const handlePatchProps = useCallback(
    (patch: Record<string, unknown>) => {
      if (!nodeId || !kind) {
        return;
      }
      const nextLabel =
        typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim() : undefined;
      const configPatch = { ...patch };
      delete configPatch.name;
      const normalizedPatch = normalizeGatewayPatch(kind, config, configPatch);
      const nextConfig = applyGatewayNodeConfigDefaults(
        kind,
        mergeGatewayConfigPatches(config, configPatch, normalizedPatch),
      );
      if (nextLabel) {
        onUpdateConfig(nodeId, nextConfig, { label: nextLabel });
        return;
      }
      if (areGatewayConfigsEqual(nextConfig, config)) {
        return;
      }
      onUpdateConfig(nodeId, nextConfig);
    },
    [config, kind, nodeId, onUpdateConfig],
  );

  if (!selectedNode || !contract || !setterNode) {
    return null;
  }

  const Icon = kind ? kindIcons[kind] : undefined;

  return (
    <div className={`gateway-config-panel gateway-config-panel--${variant}`}>
      <div className="gateway-config-panel__header">
        <div className="gateway-config-panel__title-row">
          {Icon ? (
            <div className="gateway-config-panel__icon" style={{ backgroundColor: contract.color }}>
              <Icon size={14} color="#fff" />
            </div>
          ) : null}
          <div className="gateway-config-panel__title">
            <div className="gateway-config-panel__name">{selectedNode.data.label}</div>
            <div className="gateway-config-panel__type">{presentation?.displayNameKey}</div>
          </div>
        </div>
        <div className="gateway-config-panel__header-actions">
          {onClose ? (
            <button
              type="button"
              className="gateway-config-panel__close"
              onClick={onClose}
              title={gatewayText('common.close')}
              aria-label={gatewayText('common.close')}
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="gateway-config-panel__body">
        <SetterPanel
          selectedNode={setterNode}
          contract={contract}
          fieldErrors={fieldErrors}
          showStaticDiagnostics={isDiagnosticPresentationEnabled('api')}
          onPatchProps={handlePatchProps}
          activeTab="props"
          {...(pluginContext ? { pluginContext } : {})}
          {...(variableOptions ? { variableOptions } : {})}
          {...(fileId ? { currentFileId: fileId } : {})}
          showLogicSection={false}
        />
      </div>
    </div>
  );
}
