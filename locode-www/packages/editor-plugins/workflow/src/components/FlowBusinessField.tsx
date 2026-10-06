import { useCurrentLocale } from '@shenbi/i18n';
import { workflowText } from '../i18n';
import React from 'react';
import {
  getFileOptionRuntimeId,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import { SelectField } from './FlowFields';
import type {
  FlowBusinessFieldProps,
  FlowBusinessOption,
  FlowBusinessOptionsContextValue,
  FlowBusinessOptionsProviderProps,
  FlowBusinessSource,
} from '../types';

export const FlowBusinessOptionsContext = React.createContext<FlowBusinessOptionsContextValue>({});

const EMPTY_OPTION_LABEL_BY_SOURCE: Record<FlowBusinessSource, string> = {
  get page() {
    return workflowText('flowBusinessField.EMPTY_OPTION_LABEL_BY_SOURCE.page.selectAPage');
  },
  get api() {
    return workflowText('flowBusinessField.EMPTY_OPTION_LABEL_BY_SOURCE.api.selectAnApi');
  },
  get flow() {
    return workflowText('flowBusinessField.EMPTY_OPTION_LABEL_BY_SOURCE.flow.selectAWorkflow');
  },
};

function normalizeBusinessOption(option: unknown): FlowBusinessOption | undefined {
  if (!option || typeof option !== 'object') {
    return undefined;
  }

  const record = option as Record<string, unknown>;
  const rawValue = getFileOptionRuntimeId(record);
  if (typeof rawValue !== 'string' || !rawValue.trim()) {
    return undefined;
  }

  const normalizedValue = rawValue.trim();
  const rawLabel = record.label ?? record.name ?? record.fileName ?? normalizedValue;

  return {
    value: normalizedValue,
    label: typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel.trim() : normalizedValue,
  };
}

export function queryBusinessOptions(
  pluginContext: PluginContext | undefined,
  source: FlowBusinessSource,
  currentFlowId: string | undefined,
  currentFlowDocumentId: string | undefined,
): FlowBusinessOption[] {
  const excludedFlowIds = new Set(
    [currentFlowId, currentFlowDocumentId]
      .filter((value): value is string => typeof value === 'string' && Boolean(value.trim()))
      .map((value) => value.trim()),
  );

  const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;

  return (filesystem?.queryFileOptions?.(source) ?? [])
    .filter((option) => source !== 'flow' || !excludedFlowIds.has(option.rawValue ?? ''))
    .map((option: unknown) => normalizeBusinessOption(option))
    .filter(
      (option): option is FlowBusinessOption => Boolean(option?.value) && Boolean(option?.label),
    )
    .filter((option) => source !== 'flow' || !excludedFlowIds.has(option.value));
}

export function buildBusinessOptions(
  options: FlowBusinessOption[] | undefined,
  currentValue: unknown,
  source: FlowBusinessSource,
) {
  const normalizedOptions = Array.isArray(options) ? options.filter((option) => option.value) : [];
  const current = typeof currentValue === 'string' ? currentValue.trim() : '';
  const defaultOption = { value: '', label: EMPTY_OPTION_LABEL_BY_SOURCE[source] };
  const unspecifiedOption = {
    value: 'NO',
    get label() {
      return workflowText('flowBusinessField.unspecifiedOption.label.unspecified');
    },
  };
  const optionsWithUnspecified =
    source !== 'page' ||
    normalizedOptions.some((option) => option.value === unspecifiedOption.value)
      ? normalizedOptions
      : [unspecifiedOption, ...normalizedOptions];

  if (!current || optionsWithUnspecified.some((option) => option.value === current)) {
    return [defaultOption, ...optionsWithUnspecified];
  }

  return [defaultOption, { value: current, label: current }, ...optionsWithUnspecified];
}

export function FlowBusinessOptionsProvider({
  pluginContext,
  currentFlowId,
  currentFlowDocumentId,
  children,
}: FlowBusinessOptionsProviderProps) {
  const locale = useCurrentLocale();
  const contextValue = React.useMemo<FlowBusinessOptionsContextValue>(
    () => ({ pluginContext, currentFlowId, currentFlowDocumentId }),
    [currentFlowDocumentId, currentFlowId, pluginContext],
  );

  return (
    <FlowBusinessOptionsContext.Provider value={contextValue}>
      {children}
    </FlowBusinessOptionsContext.Provider>
  );
}

export function FlowBusinessField({
  label = workflowText('flowBusinessField.FlowBusinessField.businessOperation'),
  source,
  value,
  disabled,
  required,
  error,
  onChange,
}: FlowBusinessFieldProps) {
  const locale = useCurrentLocale();
  const { pluginContext, currentFlowId, currentFlowDocumentId } = React.useContext(
    FlowBusinessOptionsContext,
  );
  const options = queryBusinessOptions(pluginContext, source, currentFlowId, currentFlowDocumentId);
  const businessOptions = buildBusinessOptions(options, value, source);
  // 发布诊断（P2-5）：当前值不在工作区文件列表中——页面/接口/流程可能已被删除，
  // 警告但不阻断（外部 ID 也可能是合法的跨应用引用）
  const currentValue = typeof value === 'string' ? value.trim() : '';
  const isDangling =
    Boolean(currentValue) &&
    currentValue !== 'NO' &&
    options.length > 0 &&
    !options.some((option) => option.value === currentValue);

  return (
    <>
      <SelectField
        label={label}
        value={value}
        disabled={disabled}
        options={businessOptions}
        required={required}
        error={
          isDangling
            ? workflowText(
                'flowBusinessField.FlowBusinessField.error.thisReferenceIsMissingFromTheApplicationS',
              )
            : error
        }
        onChange={onChange}
      />
      {source === 'page' ? (
        <div style={{ color: 'var(--flow-field-hint, #98a2b3)', fontSize: 12 }}>
          {workflowText(
            'flowBusinessField.FlowBusinessField.pageConfigurationIsPassedToTheTaskList',
          )}
        </div>
      ) : null}
    </>
  );
}
