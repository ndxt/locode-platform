import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  type ActionChain,
  type ColumnSchema,
  type ComponentContract,
  type ContractCommandEnumOption,
  type ContractCommandEnumResult,
  type ContractEnumOption,
  type ContractProp,
  type ContractPropSetterConfig,
  type ContractPropVisibilityContext,
  type ContractSetterGroup,
  type ContractSetterGroupCategory,
  type ContractTypedValueKind,
  type LifecycleDef,
  type LifecycleMetaDef,
  type LoopDirective,
  type PageSchema,
  type SchemaNode,
  type WatcherDef,
  antdIconNameOptions,
  contractPropsToRecord,
  getContractPropEntries,
  isContractEnumOptionVisible,
  isContractPropVisible,
  resolveContractPresentation,
} from '@shenbi/schema';
import type {
  EventAssistNavigateTarget,
  EventAssistOpenRequest,
  PluginContext,
} from '@shenbi/editor-plugin-api';
import { i18n, useCurrentLocale, useTranslation } from '@shenbi/i18n';
import './i18n';
import { ExpressionInput, MethodBindInput, VariableSelectInput } from '@shenbi/expression-input';
import type { VariableCategory, VariableOption } from '@shenbi/expression-input';
import {
  getFileOptionRuntimeId,
  getPluginDocumentAccess,
  getPluginFeedbackAccess,
  getPluginStorageAccess,
} from '@shenbi/editor-plugin-api';
import { formatCode, MonacoDialog } from '@shenbi/monaco-tools';
import {
  ArrowRight,
  ArrowUpDown,
  Box,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  Code,
  Columns3,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Link2,
  MessageSquare,
  MousePointer2,
  Palette,
  Plus,
  RotateCcw,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CompactObjectListField,
  type CompactObjectListFieldAdapter,
  type CompactObjectListRow,
} from './CompactObjectListField';
import {
  getEventAssists,
  type EventAssist,
  type EventAssistApplyResult,
  type EventAssistCategory,
  type EventAssistDraft,
  type EventAssistOpenTarget,
  type EventAssistValidationIssue,
} from './event-assists';
import {
  applyAttendanceCalendarPreset,
  createAttendanceCalendarNode,
  isAttendanceCalendarTemplate,
} from './calendar-attendance-preset';
import './SetterPanel.css';

function setterText(key: string, options?: Record<string, unknown>): string {
  return i18n.t(key, { ns: 'pluginSetter', ...options });
}

function SetterHelpTooltip({
  propName,
  description,
}: {
  propName: string;
  description?: React.ReactNode;
}) {
  const tooltipId = React.useId();
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  const showTooltip = (target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    setPosition({ left: rect.left + rect.width / 2, top: rect.bottom + 8 });
  };

  return (
    <>
      <span
        tabIndex={0}
        aria-describedby={position ? tooltipId : undefined}
        title={typeof description === 'string' ? description : undefined}
        onFocus={(event) => showTooltip(event.currentTarget)}
        onBlur={() => setPosition(null)}
        onMouseEnter={(event) => showTooltip(event.currentTarget)}
        onMouseLeave={() => setPosition(null)}
        className="shrink-0 cursor-help text-text-muted"
      >
        <CircleHelp size={10} />
      </span>
      {position && typeof document !== 'undefined'
        ? createPortal(
            <div
              id={tooltipId}
              role="tooltip"
              className="pointer-events-none fixed z-[1200] max-w-[280px] rounded border border-border-ide bg-bg-panel px-2 py-1.5 text-[12px] leading-5 text-text-primary shadow-md"
              style={{
                left: position.left,
                top: position.top,
                transform: 'translateX(-50%)',
                whiteSpace: 'normal',
              }}
            >
              <div>
                {setterText('ui.propertyPrefix')}
                {propName}
              </div>
              {description ? (
                <div>
                  {setterText('ui.descriptionPrefix')}
                  {description}
                </div>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/** Host-only presentation context; parsing and command failures stay visible. */
export const SetterDiagnosticPresentationContext = React.createContext(true);

export interface SetterPanelProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  schema?: PageSchema;
  fieldErrors?: Record<string, string | undefined>;
  showStaticDiagnostics?: boolean;
  onPatchSchema?: (patch: Partial<PageSchema>) => void;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchChildren?: (children: unknown) => void;
  onPatchColumns?: (columns: unknown[]) => void;
  onPatchStyle?: (patch: Record<string, unknown>) => void;
  onPatchEvents?: (patch: Record<string, unknown>) => void;
  onPatchEventMeta?: (patch: Record<string, unknown>) => void;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
  activeTab?: 'props' | 'style' | 'events' | 'logic';
  logicPanelMode?: 'full' | 'props-json-only';
  pluginContext?: PluginContext;
  variableOptions?: VariableOption[] | undefined;
  currentFileId?: string;
  showLogicSection?: boolean;
  selectedNodeTreeId?: string | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  onEventAssistNavigate?: (target: EventAssistNavigateTarget) => void;
  eventAssistOpenRequest?: EventAssistOpenRequest | undefined;
}

export function SetterPanel({
  selectedNode,
  contract,
  schema,
  fieldErrors,
  showStaticDiagnostics,
  onPatchSchema,
  onPatchProps,
  onPatchChildren,
  onPatchColumns,
  onPatchStyle,
  onPatchEvents,
  onPatchEventMeta,
  onPatchLogic,
  activeTab = 'props',
  logicPanelMode = 'full',
  pluginContext,
  variableOptions,
  currentFileId,
  showLogicSection = true,
  selectedNodeTreeId,
  onSelectNode,
  onEventAssistNavigate,
  eventAssistOpenRequest,
}: SetterPanelProps) {
  const locale = useCurrentLocale();
  const displayDomain = contract?.componentType.startsWith('Gateway.')
    ? 'gateway'
    : contract?.runtimeType?.startsWith('antdMobile.')
      ? 'mobile'
      : (schema?.surface ?? 'page');
  const presentationContract = useMemo(
    () => (contract ? resolveContractPresentation(contract, locale, displayDomain) : undefined),
    [contract, displayDomain, locale],
  );
  const inheritedPresentation = React.useContext(SetterDiagnosticPresentationContext);
  let panel: React.ReactNode = null;

  if (activeTab === 'props') {
    panel = (
      <PropsSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(contract ? { contract } : {})}
        {...(presentationContract ? { presentationContract } : {})}
        {...(schema ? { schema } : {})}
        {...(fieldErrors ? { fieldErrors } : {})}
        {...(onPatchSchema ? { onPatchSchema } : {})}
        {...(onPatchProps ? { onPatchProps } : {})}
        {...(onPatchChildren ? { onPatchChildren } : {})}
        {...(onPatchColumns ? { onPatchColumns } : {})}
        {...(onPatchEvents ? { onPatchEvents } : {})}
        {...(onSelectNode ? { onSelectNode } : {})}
        {...(pluginContext ? { pluginContext } : {})}
        {...(variableOptions ? { variableOptions } : {})}
        {...(currentFileId ? { currentFileId } : {})}
      />
    );
  } else if (activeTab === 'style') {
    panel = (
      <StyleSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(presentationContract ? { contract: presentationContract } : {})}
        {...(schema ? { schema } : {})}
        {...(onPatchProps ? { onPatchProps } : {})}
        {...(onPatchStyle ? { onPatchStyle } : {})}
      />
    );
  } else if (activeTab === 'events') {
    panel = (
      <EventSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(contract ? { contract } : {})}
        {...(presentationContract ? { presentationContract } : {})}
        {...(schema ? { schema } : {})}
        {...(onPatchSchema ? { onPatchSchema } : {})}
        {...(onPatchProps ? { onPatchProps } : {})}
        {...(onPatchEvents ? { onPatchEvents } : {})}
        {...(onPatchEventMeta ? { onPatchEventMeta } : {})}
        {...(pluginContext ? { pluginContext } : {})}
        {...(selectedNodeTreeId ? { selectedNodeTreeId } : {})}
        {...(onEventAssistNavigate ? { onEventAssistNavigate } : {})}
        {...(eventAssistOpenRequest ? { eventAssistOpenRequest } : {})}
      />
    );
  } else if (activeTab === 'logic' && showLogicSection) {
    panel = (
      <LogicSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(schema ? { schema } : {})}
        {...(onPatchLogic ? { onPatchLogic } : {})}
        {...(onPatchProps ? { onPatchProps } : {})}
        {...(onPatchColumns ? { onPatchColumns } : {})}
        mode={logicPanelMode}
      />
    );
  }

  return panel ? (
    <SetterDiagnosticPresentationContext.Provider
      value={showStaticDiagnostics ?? inheritedPresentation}
    >
      <div className="shenbi-setter-panel h-full min-h-0">{panel}</div>
    </SetterDiagnosticPresentationContext.Provider>
  ) : null;
}

function formatValue(value: unknown, fallback: unknown): string {
  const candidate = value ?? fallback;
  if (candidate === undefined) {
    return '';
  }
  if (typeof candidate === 'string') {
    return candidate;
  }
  try {
    return JSON.stringify(candidate);
  } catch {
    return String(candidate);
  }
}

function formatChildrenValue(value: unknown, fallback: unknown): string {
  if (Array.isArray(value) && value.length === 0) {
    return formatValue(fallback, '');
  }
  return formatValue(value, fallback);
}

function isEditableChildrenValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    (Array.isArray(value) && value.length === 0)
  );
}

function shouldShowChildrenField(selectedNode: SchemaNode, contract: ComponentContract): boolean {
  if (!contract.children) {
    return false;
  }
  if (contract.children.type === 'text') {
    return true;
  }
  return (
    (contract.componentType === 'Button' || contract.componentType === 'Descriptions.Item') &&
    contract.children.type === 'mixed' &&
    isEditableChildrenValue(selectedNode.children)
  );
}

function isExpressionLiteral(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.startsWith('{{') && trimmed.endsWith('}}');
}

function isSameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function parseValueByContractType(raw: unknown, contractProp: ContractProp): unknown {
  if (
    isRecord(raw) &&
    raw.__type__ === 'template' &&
    typeof raw.value === 'string' &&
    ['object', 'array', 'any'].includes(contractProp.type)
  ) {
    const trimmed = raw.value.trim();
    if (!isExpressionLiteral(trimmed) && (trimmed.startsWith('{') || trimmed.startsWith('['))) {
      return {
        ...raw,
        value: parseValueByContractType(raw.value, {
          ...contractProp,
          type: trimmed.startsWith('[') ? 'array' : 'object',
        }),
      };
    }
  }
  if (typeof raw === 'string' && contractProp.allowExpression && isExpressionLiteral(raw)) {
    return raw;
  }
  if (contractProp.type === 'boolean') {
    if (typeof raw === 'boolean') {
      return raw;
    }
    if (typeof raw === 'string') {
      return raw.trim().toLowerCase() === 'true';
    }
    return Boolean(raw);
  }
  if (contractProp.type === 'number') {
    if (typeof raw === 'number') {
      return raw;
    }
    if (typeof raw === 'string') {
      const parsed = Number(raw);
      return Number.isNaN(parsed) ? raw : parsed;
    }
    return raw;
  }
  if (contractProp.type === 'object' || contractProp.type === 'array') {
    if (typeof raw !== 'string') {
      return raw;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return trimmed;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      throw new Error(
        i18n.t('pluginSetter:errors.mustBeArrayJsonForType', { type: contractProp.type }),
      );
    }
    if (contractProp.type === 'array' && !Array.isArray(parsed)) {
      throw new Error(i18n.t('pluginSetter:errors.mustBeArrayJson'));
    }
    if (
      contractProp.type === 'object' &&
      (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    ) {
      throw new Error(i18n.t('pluginSetter:errors.mustBeObjectJson'));
    }
    return parsed;
  }
  if (contractProp.type === 'SchemaNode' && typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return trimmed;
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return raw;
      }
    }
    return raw;
  }
  if (contractProp.type === 'any' && typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return trimmed;
    }
    if (trimmed === 'true') {
      return true;
    }
    if (trimmed === 'false') {
      return false;
    }
    if (trimmed === 'null') {
      return null;
    }
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return raw;
      }
    }
  }
  return raw;
}

type PropControlType =
  | 'input'
  | 'select'
  | 'number'
  | 'checkbox'
  | 'textarea'
  | 'enumList'
  | 'code';
type PropEntry = [string, ContractProp];
type RuleObject = Record<string, unknown>;
type EnumPrimitiveValue = string | number | boolean;
type EnumListSelectionMode = NonNullable<ContractPropSetterConfig['enumListSelectionMode']>;
type ContractStructuredColumn = NonNullable<ContractPropSetterConfig['columns']>[number];
type SetterGroupFilter = 'all' | ContractSetterGroupCategory;

interface ResolvedSetterGroup {
  group: ContractSetterGroup;
  entries: PropEntry[];
}

interface SetterGroupToggleControl {
  propName: string;
  propMeta: ContractProp;
  enabled: boolean;
  toggleDefaultValue: unknown;
  toggleOffValue: unknown;
  hasToggleOffValue: boolean;
}

const EMPTY_CONTRACT_PROPS: Record<string, ContractProp> = {};
const SETTER_CONTROL_CLASS =
  'h-6 rounded border px-2 text-[12px] font-normal leading-4 text-text-primary focus:outline-none focus:ring-1';
const SETTER_TEXT_CONTROL_CLASS = `${SETTER_CONTROL_CLASS} bg-bg-canvas`;
const SETTER_SELECT_CONTROL_CLASS = `${SETTER_CONTROL_CLASS} bg-bg-canvas appearance-none`;
const SETTER_EXPRESSION_FOCUS_EXPAND_CLASS =
  'expression-editor--expand-on-focus setter-expression-input--focus-expand';
const SETTER_GROUP_FILTERS: Array<{ key: SetterGroupFilter; labelKey: string; icon: string }> = [
  { key: 'all', labelKey: 'ui.group.all', icon: 'SlidersHorizontal' },
  { key: 'data', labelKey: 'ui.group.data', icon: 'Box' },
  { key: 'style', labelKey: 'ui.group.style', icon: 'Palette' },
  { key: 'interaction', labelKey: 'ui.group.interaction', icon: 'MousePointer2' },
  { key: 'advanced', labelKey: 'ui.group.advanced', icon: 'Shield' },
];
const TABLE_VISUAL_STYLE_KEYS = new Set([
  'bordered',
  'size',
  'showHeader',
  'rowHoverable',
  'tableLayout',
]);
const TABLE_VISUAL_SWITCH_KEYS = new Set(['bordered', 'showHeader', 'rowHoverable']);
const TABLE_VISUAL_SEGMENTED_KEYS = new Set(['size', 'tableLayout']);
const DESCRIPTIONS_ITEM_COMPONENT = 'Descriptions.Item';
const DESCRIPTIONS_ITEM_ROW_ID_KEY = '__nodeId';
const COMPONENT_STYLE_PROP_KEYS = new Set([
  'className',
  'rootClassName',
  'classNames',
  'styles',
  'style',
]);
const BUTTON_BUTTON_GROUP_PROP_KEYS = new Set([
  'type',
  'variant',
  'size',
  'shape',
  'htmlType',
  'target',
  'iconPlacement',
]);

function getContractStylePropEntries(contract: ComponentContract | undefined): PropEntry[] {
  const entries = getContractPropEntries(contract);
  if (!contract) {
    return [];
  }
  const hasSemanticStyleProp = entries.some(
    ({ key }) =>
      key === 'className' || key === 'rootClassName' || key === 'classNames' || key === 'styles',
  );
  const runtimeType = contract.runtimeType ?? '';
  const isVisualRuntimeComponent =
    runtimeType.startsWith('antd.') || runtimeType.startsWith('antdMobile.');

  if (!hasSemanticStyleProp && !isVisualRuntimeComponent) {
    return [];
  }

  return entries
    .filter(({ key }) => COMPONENT_STYLE_PROP_KEYS.has(key))
    .map(({ key, prop }) => [key, prop] as PropEntry);
}
const BUTTON_INLINE_BOOLEAN_PROP_KEYS = new Set(['danger', 'ghost', 'block', 'autoInsertSpace']);
const BUTTON_COLOR_SWATCHES: Record<string, string> = {
  primary: '#1677ff',
  danger: '#ff4d4f',
  blue: '#1677ff',
  purple: '#722ed1',
  cyan: '#13c2c2',
  green: '#52c41a',
  magenta: '#eb2f96',
  pink: '#eb2f96',
  red: '#f5222d',
  orange: '#fa8c16',
  yellow: '#fadb14',
  volcano: '#fa541c',
  geekblue: '#2f54eb',
  lime: '#a0d911',
  gold: '#faad14',
};

function BooleanSwitch({
  ariaLabel,
  checked,
  disabled = false,
  hasError = false,
  onChange,
}: {
  ariaLabel: string;
  checked: boolean;
  disabled?: boolean;
  hasError?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={setterText(checked ? 'ui.enabled' : 'ui.disabled')}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
        checked
          ? 'border-primary bg-primary'
          : 'border-border-ide bg-bg-sidebar hover:border-primary/40'
      } ${hasError ? 'ring-1 ring-red-400' : ''} disabled:cursor-not-allowed disabled:opacity-60`}
      onClick={() => {
        if (!disabled) {
          onChange(!checked);
        }
      }}
    >
      <span
        className={`size-4 rounded-full shadow-sm ring-1 ring-black/5 transition-transform ${
          checked ? 'translate-x-4 bg-white' : 'translate-x-0.5 bg-text-muted/70'
        }`}
      />
    </button>
  );
}

type HiddenResetAction = { type: 'set'; value: unknown } | { type: 'remove' };

interface SelectOption {
  domValue: string;
  rawValue: EnumPrimitiveValue;
  label: string;
  groupLabel?: string;
  disabled?: boolean;
}

function isEnumPrimitiveValue(value: unknown): value is EnumPrimitiveValue {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

function isContractEnumOption(value: unknown): value is ContractEnumOption {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'value' in value &&
    isEnumPrimitiveValue((value as { value?: unknown }).value),
  );
}

function isCommandEnumOption(value: unknown): value is ContractCommandEnumOption {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'value' in value &&
    isEnumPrimitiveValue((value as { value?: unknown }).value) &&
    typeof (value as { label?: unknown }).label === 'string',
  );
}

function normalizeCommandEnumResult(value: unknown): ContractCommandEnumResult {
  if (
    !value ||
    typeof value !== 'object' ||
    !Array.isArray((value as { options?: unknown[] }).options)
  ) {
    throw new Error(i18n.t('errors.commandEnumInvalidResult'));
  }
  return {
    options: (value as { options: unknown[] }).options
      .filter((option): option is ContractCommandEnumOption => isCommandEnumOption(option))
      .map((option) => ({
        value: option.value,
        label: option.label,
        ...(typeof option.groupLabel === 'string' && option.groupLabel.trim()
          ? { groupLabel: option.groupLabel.trim() }
          : {}),
        ...(option.disabled === true ? { disabled: true } : {}),
      })),
  };
}

const commandEnumResultCache = new Map<string, ContractCommandEnumResult>();

function createCommandEnumCacheKey(commandId: string | undefined, commandPayloadKey: string) {
  return commandId ? `${commandId}\n${commandPayloadKey}` : '';
}

export function __clearCommandEnumResultCacheForTests() {
  commandEnumResultCache.clear();
}

function encodeEnumDomValue(value: EnumPrimitiveValue): string {
  return `${typeof value}:${String(value)}`;
}

function areEnumValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (isEnumPrimitiveValue(left) && isEnumPrimitiveValue(right)) {
    return String(left) === String(right);
  }
  return false;
}

function normalizeStaticSelectOptions(
  t: ReturnType<typeof useTranslation>['t'],
  labelKey: string,
  options: ContractProp['enum'] | undefined,
  visibilityContext?: ContractPropVisibilityContext | undefined,
  domValueFormatter: (value: EnumPrimitiveValue) => string = encodeEnumDomValue,
  translateLabel = true,
): SelectOption[] {
  return Array.isArray(options)
    ? options.flatMap((item) => {
        if (isContractEnumOption(item)) {
          if (visibilityContext && !isContractEnumOptionVisible(item, visibilityContext)) {
            return [];
          }
          const rawValue = item.value;
          const fallbackLabel = item.label ?? String(rawValue);
          return [
            {
              domValue: domValueFormatter(rawValue),
              rawValue,
              label: translateLabel
                ? t(`propEnumLabels.${labelKey}.${String(rawValue)}`, fallbackLabel)
                : fallbackLabel,
              ...(item.groupLabel ? { groupLabel: item.groupLabel } : {}),
              ...(item.disabled === true ? { disabled: true } : {}),
            },
          ];
        }
        if (isEnumPrimitiveValue(item)) {
          return [
            {
              domValue: domValueFormatter(item),
              rawValue: item,
              label: translateLabel
                ? t(`propEnumLabels.${labelKey}.${String(item)}`, String(item))
                : String(item),
            },
          ];
        }
        return [];
      })
    : [];
}

function isHiddenStaticEnumValue(
  value: unknown,
  options: ContractProp['enum'] | undefined,
  visibilityContext?: ContractPropVisibilityContext | undefined,
): boolean {
  if (!visibilityContext || !isEnumPrimitiveValue(value) || !Array.isArray(options)) {
    return false;
  }
  return options.some(
    (item) =>
      isContractEnumOption(item) &&
      areEnumValuesEqual(item.value, value) &&
      !isContractEnumOptionVisible(item, visibilityContext),
  );
}

function normalizeSetterConfig(contractProp: ContractProp): ContractPropSetterConfig | undefined {
  if (!contractProp.setter) {
    return undefined;
  }
  if (typeof contractProp.setter === 'string') {
    return { type: contractProp.setter };
  }
  return contractProp.setter;
}

function resolveEnumListSelectionMode(contractProp: ContractProp): EnumListSelectionMode {
  const setter = normalizeSetterConfig(contractProp);
  return setter?.enumListSelectionMode === 'singlePerGroup' ? 'singlePerGroup' : 'multiple';
}

function resolveEnumListNextValues(
  selectedValues: EnumPrimitiveValue[],
  option: SelectOption,
  checked: boolean,
  options: SelectOption[],
  selectionMode: EnumListSelectionMode,
): EnumPrimitiveValue[] {
  if (!checked) {
    return selectedValues.filter((item) => !areEnumValuesEqual(item, option.rawValue));
  }
  if (areEnumValuesEqual(option.rawValue, 'none')) {
    return [option.rawValue];
  }

  let nextValues = selectedValues.filter((item) => !areEnumValuesEqual(item, 'none'));
  if (selectionMode === 'singlePerGroup' && option.groupLabel) {
    nextValues = nextValues.filter(
      (item) =>
        !options.some(
          (candidate) =>
            candidate.groupLabel === option.groupLabel &&
            areEnumValuesEqual(candidate.rawValue, item),
        ),
    );
  }
  return nextValues.some((item) => areEnumValuesEqual(item, option.rawValue))
    ? nextValues
    : [...nextValues, option.rawValue];
}

function shouldUseExpressionEditor(contractProp: ContractProp, currentValue: unknown): boolean {
  const setter = normalizeSetterConfig(contractProp);
  if (setter?.type === 'expression' || setter?.type === 'leftValue') {
    return true;
  }
  return Boolean(
    contractProp.allowExpression &&
    typeof currentValue === 'string' &&
    isExpressionLiteral(currentValue),
  );
}

function shouldShowPropResetAction(contractProp: ContractProp, currentValue: unknown): boolean {
  const setter = normalizeSetterConfig(contractProp);
  if (setter?.type === 'expression') {
    return false;
  }
  return contractProp.default !== undefined && !isSameValue(currentValue, contractProp.default);
}

function resolvePropControlType(
  contractProp: ContractProp,
  currentValue: unknown,
): PropControlType {
  const setter = normalizeSetterConfig(contractProp);
  if (setter?.type === 'code') {
    return 'code';
  }
  if (shouldUseExpressionEditor(contractProp, currentValue)) {
    return 'input';
  }
  if (setter?.type === 'enumList') {
    return 'enumList';
  }
  if (setter?.type === 'enum' || setter?.type === 'commandEnum') {
    return 'select';
  }
  if (setter?.type === 'textarea' || setter?.type === 'json') {
    return 'textarea';
  }
  if (
    setter?.type === 'text' ||
    setter?.type === 'expression' ||
    setter?.type === 'variable' ||
    setter?.type === 'leftValue'
  ) {
    return 'input';
  }
  if (
    contractProp.type === 'enum' &&
    Array.isArray(contractProp.enum) &&
    contractProp.enum.length > 0
  ) {
    return 'select';
  }
  if (contractProp.type === 'boolean') {
    return 'checkbox';
  }
  if (contractProp.type === 'number') {
    return 'number';
  }
  if (contractProp.type === 'object' || contractProp.type === 'array') {
    return 'textarea';
  }
  return 'input';
}

function isCustomStructuredSetter(contractProp: ContractProp): boolean {
  const setterType = normalizeSetterConfig(contractProp)?.type;
  return (
    setterType === 'typedValue' ||
    setterType === 'file' ||
    setterType === 'variable' ||
    setterType === 'leftValue' ||
    setterType === 'object' ||
    setterType === 'keyValueList' ||
    setterType === 'objectList' ||
    setterType === 'mapTable' ||
    setterType === 'stringList'
  );
}

function getNodePropCurrentValue(node: SchemaNode, propName: string, fallback: unknown): unknown {
  if (node.component === 'Table' && propName === 'columns') {
    return node.columns ?? node.props?.columns ?? fallback;
  }
  return node.props?.[propName] ?? fallback;
}

function getNodePropsForVisibility(node: SchemaNode | undefined): Record<string, unknown> {
  const props: Record<string, unknown> = {
    ...(node?.props ?? {}),
  };
  if (node?.component === 'Table' && Array.isArray(node.columns)) {
    props.columns = node.columns;
  }
  return props;
}

function getNodePropExplicitValue(
  node: SchemaNode,
  propName: string,
): { exists: boolean; value: unknown } {
  if (node.component === 'Table' && propName === 'columns' && Array.isArray(node.columns)) {
    return { exists: true, value: node.columns };
  }
  if (node.props && Object.prototype.hasOwnProperty.call(node.props, propName)) {
    return { exists: true, value: node.props[propName] };
  }
  return { exists: false, value: undefined };
}

function isEmptyConfigurationValue(value: unknown): boolean {
  if (value === undefined || value === null || value === '') {
    return true;
  }
  if (Array.isArray(value)) {
    return value.length === 0;
  }
  if (isRecord(value)) {
    return Object.keys(value).length === 0;
  }
  return false;
}

function isPropConfigured(node: SchemaNode, propName: string, propMeta: ContractProp): boolean {
  if (node.component === 'Descriptions' && propName === 'items') {
    return getDescriptionsItemChildren(node).length > 0;
  }
  const explicitValue = getNodePropExplicitValue(node, propName);
  if (explicitValue.exists) {
    return !isEmptyConfigurationValue(explicitValue.value);
  }
  const currentValue = getNodePropCurrentValue(node, propName, propMeta.default);
  if (isEmptyConfigurationValue(currentValue)) {
    return false;
  }
  if (propMeta.default !== undefined && isSameValue(currentValue, propMeta.default)) {
    return false;
  }
  return true;
}

function getPropSearchLabel(t: ReturnType<typeof useTranslation>['t'], propName: string): string {
  return t(`propLabels.${propName}`, propName);
}

function doesPropMatchSearch(
  t: ReturnType<typeof useTranslation>['t'],
  entry: PropEntry,
  group: ContractSetterGroup,
  query: string,
): boolean {
  if (!query) {
    return true;
  }
  const [propName, propMeta] = entry;
  const haystack = [
    propName,
    getPropSearchLabel(t, propName),
    propMeta.description,
    group.key,
    group.label,
    group.category,
  ]
    .filter((item): item is string => Boolean(item))
    .join(' ')
    .toLowerCase();
  return haystack.includes(query);
}

function buildResolvedSetterGroups(
  contract: ComponentContract,
  entries: PropEntry[],
  fallbackLabel: string,
): ResolvedSetterGroup[] {
  const configuredGroups = [...(contract.setterGroups ?? [])].sort(
    (left, right) => (left.order ?? 0) - (right.order ?? 0),
  );
  const groupMap = new Map(configuredGroups.map((group) => [group.key, group]));
  const buckets = new Map<string, PropEntry[]>();
  const fallbackGroup: ContractSetterGroup = {
    key: '__ungrouped__',
    label: fallbackLabel,
    category: 'advanced',
    defaultOpen: true,
    order: 999,
  };

  entries.forEach((entry) => {
    const [, propMeta] = entry;
    const groupKey =
      propMeta.setterGroup && groupMap.has(propMeta.setterGroup)
        ? propMeta.setterGroup
        : fallbackGroup.key;
    buckets.set(groupKey, [...(buckets.get(groupKey) ?? []), entry]);
  });

  const resolved = configuredGroups
    .map((group) => ({ group, entries: buckets.get(group.key) ?? [] }))
    .filter((item) => item.entries.length > 0);
  const fallbackEntries = buckets.get(fallbackGroup.key) ?? [];
  if (fallbackEntries.length > 0) {
    resolved.push({ group: fallbackGroup, entries: fallbackEntries });
  }
  return resolved;
}

function getSetterGroupIcon(icon: string | undefined) {
  switch (icon) {
    case 'ArrowUpDown':
      return ArrowUpDown;
    case 'ArrowRight':
      return ArrowRight;
    case 'Box':
      return Box;
    case 'Columns3':
      return Columns3;
    case 'MousePointer2':
      return MousePointer2;
    case 'Palette':
      return Palette;
    case 'Shield':
      return Shield;
    case 'SlidersHorizontal':
      return SlidersHorizontal;
    default:
      return Box;
  }
}

function getSetterGroupSummary(
  node: SchemaNode,
  group: ContractSetterGroup,
  entries: PropEntry[],
): string | undefined {
  if (node.component === 'Table' && group.key === 'columns') {
    const columns = getNodePropCurrentValue(node, 'columns', []);
    return setterText('ui.columnCount', { count: Array.isArray(columns) ? columns.length : 0 });
  }
  if (node.component === 'Descriptions' && group.key === 'items') {
    return setterText('ui.itemCount', { count: getDescriptionsItemChildren(node).length });
  }
  const configuredCount = entries.filter(([propName, propMeta]) =>
    isPropConfigured(node, propName, propMeta),
  ).length;
  return configuredCount > 0 ? setterText('ui.itemCount', { count: configuredCount }) : undefined;
}

function appendSetterGroupSummaryCount(summary: string | undefined, count: number): string {
  const current = summary?.match(/^(\d+)/)?.[1];
  return setterText('ui.itemCount', { count: (current ? Number(current) : 0) + count });
}

function getSetterGroupToggleControl(
  node: SchemaNode,
  entries: PropEntry[],
): SetterGroupToggleControl | undefined {
  if (entries.length !== 1) {
    return undefined;
  }
  const [propName, propMeta] = entries[0]!;
  const setter = normalizeSetterConfig(propMeta);
  if (
    setter?.type !== 'object' ||
    setter.layout !== 'compactObject' ||
    setter.toggleable !== true
  ) {
    return undefined;
  }
  const currentValue = getNodePropCurrentValue(node, propName, propMeta.default);
  const hasToggleOffValue = Object.prototype.hasOwnProperty.call(setter, 'toggleOffValue');
  return {
    propName,
    propMeta,
    enabled:
      currentValue !== undefined &&
      !(hasToggleOffValue && isSameValue(currentValue, setter.toggleOffValue)),
    toggleDefaultValue: setter.toggleDefaultValue,
    toggleOffValue: setter.toggleOffValue,
    hasToggleOffValue,
  };
}

function resolveHiddenResetAction(propMeta: ContractProp): HiddenResetAction | undefined {
  if (propMeta.resetOnHidden === undefined || propMeta.resetOnHidden === false) {
    return undefined;
  }
  if (propMeta.resetOnHidden === 'remove') {
    return { type: 'remove' };
  }
  if (Object.prototype.hasOwnProperty.call(propMeta, 'default')) {
    return { type: 'set', value: propMeta.default };
  }
  return { type: 'remove' };
}

function buildHiddenResetPatch(
  entries: PropEntry[],
  node: SchemaNode,
  visibilityContext: ContractPropVisibilityContext,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [propName, propMeta] of entries) {
    if (isContractPropVisible(propMeta, visibilityContext)) {
      continue;
    }
    const resetAction = resolveHiddenResetAction(propMeta);
    if (!resetAction) {
      continue;
    }
    const current = getNodePropExplicitValue(node, propName);
    if (!current.exists) {
      continue;
    }
    if (resetAction.type === 'remove') {
      patch[propName] = undefined;
      continue;
    }
    if (!isSameValue(current.value, resetAction.value)) {
      patch[propName] = resetAction.value;
    }
  }
  return patch;
}

function buildHiddenEnumOptionResetPatch(
  entries: PropEntry[],
  node: SchemaNode,
  visibilityContext: ContractPropVisibilityContext,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const [propName, propMeta] of entries) {
    if (!isContractPropVisible(propMeta, visibilityContext)) {
      continue;
    }
    const current = getNodePropExplicitValue(node, propName);
    if (
      !current.exists ||
      !isHiddenStaticEnumValue(current.value, propMeta.enum, visibilityContext)
    ) {
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(propMeta, 'default')) {
      if (!isSameValue(current.value, propMeta.default)) {
        patch[propName] = propMeta.default;
      }
      continue;
    }
    patch[propName] = undefined;
  }
  return patch;
}

function formatFormItemName(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join('.');
  }
  return formatValue(value, '');
}

function parseFormItemName(raw: string, previousValue: unknown): string | string[] {
  if (isExpressionLiteral(raw)) {
    return raw;
  }
  if (Array.isArray(previousValue)) {
    return raw
      .split('.')
      .map((token) => token.trim())
      .filter((token) => token.length > 0);
  }
  return raw;
}

function parsePropsPatch(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }
  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(i18n.t('pluginSetter:errors.propsMustBeObject'));
  }
  return parsed as Record<string, unknown>;
}

function normalizeRules(value: unknown): RuleObject[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is RuleObject => isRecord(item)).map((item) => ({ ...item }));
}

function hasRequiredRule(rulesValue: unknown): boolean {
  return normalizeRules(rulesValue).some((rule) => rule.required === true);
}

function getRequiredRuleMessage(rulesValue: unknown): string {
  const requiredRule = normalizeRules(rulesValue).find((rule) => rule.required === true);
  return typeof requiredRule?.message === 'string' ? requiredRule.message : '';
}

function updateRulesRequired(
  rulesValue: unknown,
  required: boolean,
  requiredMessage?: string,
): RuleObject[] {
  const rules = normalizeRules(rulesValue);
  if (required) {
    if (rules.some((rule) => rule.required === true)) {
      return rules;
    }
    const message =
      requiredMessage?.trim() || i18n.t('pluginSetter:validation.requiredDefaultMessage');
    return [{ required: true, message }, ...rules];
  }

  const nextRules: RuleObject[] = [];
  for (const rule of rules) {
    if (rule.required === true) {
      const nextRule = { ...rule };
      delete nextRule.required;
      const keys = Object.keys(nextRule);
      if (keys.length === 0 || (keys.length === 1 && keys[0] === 'message')) {
        continue;
      }
      nextRules.push(nextRule);
      continue;
    }
    nextRules.push(rule);
  }
  return nextRules;
}

function updateRulesRequiredMessage(rulesValue: unknown, message: string): RuleObject[] {
  const rules = normalizeRules(rulesValue);
  const trimmed = message.trim();
  return rules.map((rule) => {
    if (rule.required !== true) {
      return rule;
    }
    if (!trimmed) {
      const next = { ...rule };
      delete next.message;
      return next;
    }
    return { ...rule, message: trimmed };
  });
}

interface CalendarTemplateFieldProps {
  selectedNode: SchemaNode;
  schema?: PageSchema | undefined;
  onPatchSchema?: ((patch: Partial<PageSchema>) => void) | undefined;
  onPatchProps?: ((patch: Record<string, unknown>) => void) | undefined;
  onPatchChildren?: ((children: unknown) => void) | undefined;
  onPatchEvents?: ((patch: Record<string, unknown>) => void) | undefined;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  pluginContext?: PluginContext | undefined;
}

function getFirstTemplateNode(children: unknown): SchemaNode | undefined {
  if (!Array.isArray(children)) {
    return undefined;
  }
  return children.find(
    (child): child is SchemaNode =>
      Boolean(child) &&
      typeof child === 'object' &&
      !Array.isArray(child) &&
      typeof (child as SchemaNode).component === 'string',
  );
}

function CalendarTemplateField({
  selectedNode,
  schema,
  onPatchSchema,
  onPatchProps,
  onPatchChildren,
  onPatchEvents,
  onSelectNode,
  pluginContext,
}: CalendarTemplateFieldProps) {
  const { t } = useTranslation('pluginSetter');
  const templateRoot = getFirstTemplateNode(selectedNode.children);
  const hasTemplate = Boolean(templateRoot);
  const isAttendanceTemplate = isAttendanceCalendarTemplate(selectedNode.children);
  const feedback = pluginContext ? getPluginFeedbackAccess(pluginContext) : undefined;

  const confirmDestructiveChange = async (message: string): Promise<boolean> => {
    if (feedback?.dialogs?.confirm) {
      return feedback.dialogs.confirm(message);
    }
    feedback?.notifications?.warning?.(t('calendarTemplate.confirmUnavailable'));
    return false;
  };

  const handleApplyPreset = async () => {
    if (hasTemplate && !isAttendanceTemplate) {
      const confirmed = await confirmDestructiveChange(t('calendarTemplate.replaceConfirm'));
      if (!confirmed) {
        return;
      }
    }
    if (!schema) {
      feedback?.notifications?.warning?.(t('calendarTemplate.schemaUnavailable'));
      return;
    }
    const nextSchema = applyAttendanceCalendarPreset(schema, selectedNode);
    if (!nextSchema) {
      feedback?.notifications?.warning?.(t('calendarTemplate.nodeUnavailable'));
      return;
    }

    if (onPatchSchema) {
      onPatchSchema(nextSchema);
    } else if (pluginContext && getPluginDocumentAccess(pluginContext).replaceSchema(nextSchema)) {
      // The document service applied the complete node + state update atomically.
    } else {
      const replacement = createAttendanceCalendarNode(selectedNode);
      const removalPatch = {
        cellRender: undefined,
        fullCellRender: undefined,
        dateCellRender: undefined,
        dateFullCellRender: undefined,
        monthCellRender: undefined,
        monthFullCellRender: undefined,
        defaultValue: undefined,
      };
      onPatchProps?.({ ...removalPatch, ...(replacement.props ?? {}) });
      onPatchChildren?.(replacement.children ?? []);
      onPatchEvents?.(replacement.events ?? {});
      feedback?.notifications?.warning?.(t('calendarTemplate.stateUpdateUnavailable'));
      return;
    }
    feedback?.notifications?.success?.(t('calendarTemplate.applied'));
  };

  const handleClearTemplate = async () => {
    if (!hasTemplate) {
      return;
    }
    const confirmed = await confirmDestructiveChange(t('calendarTemplate.clearConfirm'));
    if (!confirmed) {
      return;
    }
    onPatchChildren?.([]);
    feedback?.notifications?.success?.(t('calendarTemplate.cleared'));
  };

  return (
    <section
      aria-label={t('calendarTemplate.title')}
      className="overflow-hidden rounded border border-border-ide bg-bg-canvas"
    >
      <div className="flex items-center gap-2 border-b border-border-ide/60 px-2 py-2">
        <CalendarDays size={14} className="shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold text-text-primary">
            {t('calendarTemplate.title')}
          </div>
          <div className="mt-0.5 truncate text-[10px] text-text-secondary">
            {hasTemplate
              ? isAttendanceTemplate
                ? t('calendarTemplate.attendanceConfigured')
                : t('calendarTemplate.customConfigured')
              : t('calendarTemplate.empty')}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1.5 p-2">
        <button
          type="button"
          className="col-span-2 inline-flex h-7 items-center justify-center gap-1.5 rounded bg-primary px-2 text-[11px] font-medium text-white hover:bg-primary/90"
          onClick={() => void handleApplyPreset()}
        >
          <CalendarDays size={12} />
          {t('calendarTemplate.applyAttendance')}
        </button>
        <button
          type="button"
          disabled={!templateRoot?.id || !onSelectNode}
          className="inline-flex h-7 items-center justify-center gap-1 rounded border border-border-ide bg-bg-sidebar px-2 text-[11px] text-text-primary hover:border-primary/40 disabled:cursor-not-allowed disabled:opacity-45"
          onClick={() => {
            if (templateRoot?.id) {
              onSelectNode?.(templateRoot.id);
            }
          }}
        >
          <MousePointer2 size={12} />
          {t('calendarTemplate.selectRoot')}
        </button>
        <button
          type="button"
          disabled={!hasTemplate || !onPatchChildren}
          className="inline-flex h-7 items-center justify-center gap-1 rounded border border-border-ide bg-bg-sidebar px-2 text-[11px] text-red-500 hover:border-red-400/60 disabled:cursor-not-allowed disabled:opacity-45"
          onClick={() => void handleClearTemplate()}
        >
          <Trash2 size={12} />
          {t('calendarTemplate.clear')}
        </button>
      </div>
      <div className="border-t border-border-ide/60 px-2 py-1.5 text-[10px] leading-4 text-text-secondary">
        {t('calendarTemplate.contextHint')}
      </div>
    </section>
  );
}

interface PropsSetterProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  presentationContract?: ComponentContract;
  schema?: PageSchema | undefined;
  fieldErrors?: Record<string, string | undefined>;
  onPatchSchema?: (patch: Partial<PageSchema>) => void;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchChildren?: (children: unknown) => void;
  onPatchColumns?: (columns: unknown[]) => void;
  onPatchEvents?: (patch: Record<string, unknown>) => void;
  onSelectNode?: ((nodeId: string) => void) | undefined;
  pluginContext?: PluginContext | undefined;
  variableOptions?: VariableOption[] | undefined;
  currentFileId?: string;
}

function PropsSetter({
  selectedNode,
  contract,
  presentationContract,
  schema,
  fieldErrors = {},
  onPatchSchema,
  onPatchProps,
  onPatchChildren,
  onPatchColumns,
  onPatchEvents,
  onSelectNode,
  pluginContext,
  variableOptions,
  currentFileId,
}: PropsSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [groupSearch, setGroupSearch] = useState('');
  const [activeGroupFilter, setActiveGroupFilter] = useState<SetterGroupFilter>('all');
  const [configuredOnly, setConfiguredOnly] = useState(false);
  const [openGroupKeys, setOpenGroupKeys] = useState<Record<string, boolean>>({});
  const propsRecord = useMemo(
    () => contractPropsToRecord(contract?.props) ?? EMPTY_CONTRACT_PROPS,
    [contract?.props],
  );
  const presentationProps = useMemo(
    () => contractPropsToRecord(presentationContract?.props),
    [presentationContract?.props],
  );

  useEffect(() => {
    setDrafts({});
    setErrors({});
    setGroupSearch('');
    setActiveGroupFilter('all');
    setConfiguredOnly(false);
  }, [selectedNode?.id, contract?.componentType]);

  useEffect(() => {
    const nextOpenKeys: Record<string, boolean> = {};
    for (const group of contract?.setterGroups ?? []) {
      nextOpenKeys[group.key] = Boolean(group.defaultOpen);
    }
    setOpenGroupKeys(nextOpenKeys);
  }, [selectedNode?.id, contract?.componentType, contract?.setterGroups]);

  const orderedPropEntries = useMemo(
    () => getContractPropEntries(contract).map(({ key, prop }) => [key, prop] as PropEntry),
    [contract],
  );

  const propsForVisibility = useMemo(() => getNodePropsForVisibility(selectedNode), [selectedNode]);

  const propVisibilityContext = useMemo<ContractPropVisibilityContext>(
    () => ({
      props: propsForVisibility,
      propsMeta: propsRecord,
      defaultScope: 'props',
      ...(schema ? { document: schema as unknown as Record<string, unknown> } : {}),
    }),
    [propsForVisibility, propsRecord, schema],
  );

  const visiblePropEntries = useMemo(
    () =>
      orderedPropEntries.filter(([, propMeta]) =>
        isContractPropVisible(propMeta, propVisibilityContext),
      ),
    [propVisibilityContext, orderedPropEntries],
  );

  useEffect(() => {
    if (!selectedNode || !onPatchProps) {
      return;
    }
    const hiddenFieldResetPatch = buildHiddenResetPatch(
      orderedPropEntries,
      selectedNode,
      propVisibilityContext,
    );
    const hiddenEnumOptionResetPatch = buildHiddenEnumOptionResetPatch(
      orderedPropEntries,
      selectedNode,
      propVisibilityContext,
    );
    const resetPatch = {
      ...hiddenFieldResetPatch,
      ...hiddenEnumOptionResetPatch,
    };
    if (Object.keys(resetPatch).length > 0) {
      onPatchProps(resetPatch);
    }
  }, [onPatchProps, propVisibilityContext, selectedNode, orderedPropEntries]);

  const propEntriesForRender = useMemo(() => {
    const entries: PropEntry[] = [];
    const stylePropNames = new Set(getContractStylePropEntries(contract).map(([key]) => key));
    for (const entry of visiblePropEntries) {
      const [propName] = entry;
      if (selectedNode?.component === 'Form.Item' && propName === 'required') {
        continue;
      }
      if (stylePropNames.has(propName)) {
        continue;
      }
      entries.push([propName, presentationProps[propName] ?? entry[1]]);
    }
    return entries;
  }, [contract, presentationProps, selectedNode?.component, visiblePropEntries]);

  const hasSetterGroups = Boolean(contract?.setterGroups?.length);
  const groupedPropEntries = useMemo(
    () =>
      contract
        ? buildResolvedSetterGroups(
            presentationContract ?? contract,
            propEntriesForRender,
            t('panel.basicProps'),
          )
        : [],
    [contract, presentationContract, propEntriesForRender, t],
  );
  const normalizedGroupSearch = groupSearch.trim().toLowerCase();
  const visibleGroupedPropEntries = useMemo(() => {
    if (!selectedNode) {
      return [];
    }
    return groupedPropEntries
      .filter(({ group }) => activeGroupFilter === 'all' || group.category === activeGroupFilter)
      .map(({ group, entries }) => {
        const groupMatchesSearch =
          normalizedGroupSearch.length > 0 &&
          [group.key, group.label, group.category]
            .join(' ')
            .toLowerCase()
            .includes(normalizedGroupSearch);
        const nextEntries = entries.filter((entry) => {
          const [propName, propMeta] = entry;
          if (configuredOnly && !isPropConfigured(selectedNode, propName, propMeta)) {
            return false;
          }
          return groupMatchesSearch || doesPropMatchSearch(t, entry, group, normalizedGroupSearch);
        });
        return { group, entries: nextEntries };
      })
      .filter(({ entries }) => entries.length > 0);
  }, [
    activeGroupFilter,
    configuredOnly,
    groupedPropEntries,
    normalizedGroupSearch,
    selectedNode,
    t,
  ]);
  const patchChildren = onPatchChildren ?? pluginContext?.document?.patchSelectedNode?.children;

  const commitPropChange = (propName: string, propMeta: ContractProp, next: unknown) => {
    if (!selectedNode) {
      return;
    }
    try {
      const parsed = parseValueByContractType(next, propMeta);
      if (selectedNode.component === 'Table' && propName === 'columns') {
        if (!Array.isArray(parsed)) {
          throw new Error(t('errors.columnsMustBeArray'));
        }
        if (onPatchColumns) {
          onPatchColumns(parsed as unknown[]);
        } else {
          onPatchProps?.({ columns: parsed });
        }
      } else {
        onPatchProps?.({
          [propName]: parsed,
        });
        if (selectedNode.component === 'Descriptions' && propName === 'dataSource') {
          const rebasedChildren = rebaseDescriptionsAutoBindings(
            selectedNode.children,
            selectedNode.props?.dataSource,
          );
          if (rebasedChildren && !isSameValue(rebasedChildren, selectedNode.children)) {
            patchChildren?.(rebasedChildren);
          }
        }
      }
      setErrors((prev) => ({ ...prev, [propName]: undefined }));
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errors.propParseFailed');
      setErrors((prev) => ({ ...prev, [propName]: message }));
    }
  };

  if (!selectedNode) {
    return <div className="p-4 text-[12px] text-text-secondary">{t('panel.selectNodeFirst')}</div>;
  }

  if (!contract) {
    return (
      <div className="p-4 text-[12px] text-text-secondary">
        {t('panel.noContractTitle', { component: selectedNode.component })}
      </div>
    );
  }

  const showChildrenField = shouldShowChildrenField(selectedNode, contract);
  const hasChildrenDefault = Boolean(
    contract.children && Object.prototype.hasOwnProperty.call(contract.children, 'default'),
  );
  const childrenDefault = hasChildrenDefault ? contract.children?.default : '';
  const renderChildrenInBasicGroup =
    selectedNode.component === 'Button' && showChildrenField && hasSetterGroups;
  const childrenField =
    showChildrenField && contract.children ? (
      <ChildrenField
        label={
          presentationContract?.children?.description ??
          contract.children.description ??
          t('propLabels.children')
        }
        description={presentationContract?.children?.description ?? contract.children.description}
        schema={schema}
        value={drafts.__children__ ?? formatChildrenValue(selectedNode.children, childrenDefault)}
        currentValue={selectedNode.children}
        defaultValue={childrenDefault}
        hasDefault={hasChildrenDefault}
        error={fieldErrors.children}
        readOnly={!patchChildren}
        onChangeDraft={(next) => {
          setDrafts((prev) => ({ ...prev, __children__: next }));
        }}
        onCommit={(next) => {
          patchChildren?.(next);
          setDrafts((prev) => {
            const copy = { ...prev };
            delete copy.__children__;
            return copy;
          });
        }}
        onReset={() => {
          patchChildren?.(childrenDefault);
          setDrafts((prev) => {
            const copy = { ...prev };
            delete copy.__children__;
            return copy;
          });
        }}
      />
    ) : null;

  return (
    <div className="flex flex-col gap-3 p-2 text-text-primary">
      <div className="flex min-w-0 items-center gap-1.5 rounded border border-border-ide/70 bg-bg-canvas px-2 py-1 text-[11px] leading-[15px] text-text-secondary">
        <span className="shrink-0 text-text-muted">{t('panel.currentNode')}</span>
        <span className="shrink-0 text-text-primary">{selectedNode.component}</span>
        {selectedNode.id ? (
          <span className="min-w-0 truncate" title={selectedNode.id}>
            ID: {selectedNode.id}
          </span>
        ) : null}
      </div>

      {selectedNode.component === 'Calendar' ? (
        <CalendarTemplateField
          selectedNode={selectedNode}
          schema={schema}
          onPatchSchema={onPatchSchema}
          onPatchProps={onPatchProps}
          onPatchChildren={patchChildren}
          onPatchEvents={onPatchEvents}
          onSelectNode={onSelectNode}
          pluginContext={pluginContext}
        />
      ) : null}

      {propEntriesForRender.length === 0 && !showChildrenField ? (
        <div className="text-[12px] text-text-secondary">{t('empty.noProps')}</div>
      ) : (
        <div className="flex flex-col gap-3">
          {!renderChildrenInBasicGroup ? childrenField : null}

          {propEntriesForRender.length > 0 ? (
            hasSetterGroups ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-2 rounded border border-border-ide/70 bg-bg-canvas p-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <label className="relative min-w-0 flex-1">
                      <Search
                        size={13}
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-text-muted"
                      />
                      <input
                        aria-label={t('ui.searchProperties')}
                        value={groupSearch}
                        placeholder={t('ui.searchPropertiesPlaceholder')}
                        onChange={(event) => setGroupSearch(event.target.value)}
                        className="h-7 w-full min-w-0 rounded border border-border-ide bg-bg-sidebar pl-7 pr-2 text-[12px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
                      />
                    </label>
                    <button
                      type="button"
                      aria-pressed={configuredOnly}
                      onClick={() => setConfiguredOnly((current) => !current)}
                      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded border px-2 text-[11px] transition-colors ${
                        configuredOnly
                          ? 'border-primary/40 bg-primary/10 text-primary'
                          : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
                      }`}
                    >
                      <SlidersHorizontal size={12} />
                      <span>{t('ui.onlyConfigured')}</span>
                    </button>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    {SETTER_GROUP_FILTERS.map((filter) => {
                      const Icon = getSetterGroupIcon(filter.icon);

                      return (
                        <button
                          key={filter.key}
                          type="button"
                          aria-pressed={activeGroupFilter === filter.key}
                          onClick={() => setActiveGroupFilter(filter.key)}
                          className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] transition-colors ${
                            activeGroupFilter === filter.key
                              ? 'border-primary/40 bg-primary/10 text-primary'
                              : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
                          }`}
                        >
                          <Icon size={12} className="shrink-0" />
                          <span>{t(filter.labelKey)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {visibleGroupedPropEntries.length === 0 ? (
                  <div className="rounded border border-dashed border-border-ide p-3 text-[12px] text-text-secondary">
                    {t('empty.noProps')}
                  </div>
                ) : null}

                {visibleGroupedPropEntries.map(({ group, entries }) => {
                  const Icon = getSetterGroupIcon(group.icon);
                  const groupOpen =
                    normalizedGroupSearch.length > 0 ||
                    (openGroupKeys[group.key] ?? Boolean(group.defaultOpen));
                  const baseSummary = getSetterGroupSummary(selectedNode, group, entries);
                  const summary =
                    renderChildrenInBasicGroup &&
                    group.key === 'basic' &&
                    !isEmptyConfigurationValue(selectedNode.children)
                      ? appendSetterGroupSummaryCount(baseSummary, 1)
                      : baseSummary;
                  const groupToggle = getSetterGroupToggleControl(selectedNode, entries);
                  const originalGroupEntryCount =
                    groupedPropEntries.find((item) => item.group.key === group.key)?.entries
                      .length ?? entries.length;
                  const toggleGroupOpen = () => {
                    if (groupToggle && !groupToggle.enabled) {
                      return;
                    }
                    setOpenGroupKeys((current) => ({
                      ...current,
                      [group.key]: !(current[group.key] ?? Boolean(group.defaultOpen)),
                    }));
                  };
                  const setGroupToggleEnabled = (enabled: boolean) => {
                    if (!groupToggle) {
                      return;
                    }
                    commitPropChange(
                      groupToggle.propName,
                      groupToggle.propMeta,
                      enabled
                        ? (groupToggle.toggleDefaultValue ?? groupToggle.propMeta.default ?? {})
                        : groupToggle.hasToggleOffValue
                          ? groupToggle.toggleOffValue
                          : undefined,
                    );
                    if (enabled) {
                      setOpenGroupKeys((current) => ({ ...current, [group.key]: true }));
                    }
                  };
                  const shouldRenderGroupBody = groupOpen && (!groupToggle || groupToggle.enabled);
                  const visibleSummary = groupToggle && !groupToggle.enabled ? undefined : summary;
                  const canToggleGroupOpen = !groupToggle || groupToggle.enabled;
                  return (
                    <div
                      key={group.key}
                      data-testid={`setter-group-${group.key}`}
                      className="overflow-hidden rounded border border-border-ide bg-bg-canvas"
                    >
                      <div
                        className={`flex h-9 w-full items-center gap-2 px-2 ${
                          shouldRenderGroupBody ? 'border-b border-border-ide/60' : ''
                        }`}
                      >
                        <button
                          type="button"
                          className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
                            canToggleGroupOpen ? '' : 'cursor-default'
                          }`}
                          onClick={toggleGroupOpen}
                        >
                          <Icon size={14} className="shrink-0 text-primary" />
                          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-primary">
                            {group.label}
                          </span>
                          {visibleSummary ? (
                            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
                              {visibleSummary}
                            </span>
                          ) : null}
                        </button>
                        {groupToggle ? (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={groupToggle.enabled}
                            aria-label={t('compactObject.toggleAriaLabel', {
                              item: groupToggle.propName,
                            })}
                            title={
                              groupToggle.enabled
                                ? t('compactObject.disable')
                                : t('compactObject.enable')
                            }
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                              groupToggle.enabled
                                ? 'border-primary bg-primary'
                                : 'border-transparent bg-text-muted/20 hover:bg-text-muted/30'
                            }`}
                            onClick={(event) => {
                              event.stopPropagation();
                              setGroupToggleEnabled(!groupToggle.enabled);
                            }}
                          >
                            <span
                              className={`size-4 rounded-full shadow-sm ring-1 ring-black/5 transition-transform ${
                                groupToggle.enabled ? 'translate-x-4' : 'translate-x-0.5'
                              } ${groupToggle.enabled ? 'bg-white' : 'bg-bg-canvas'}`}
                            />
                          </button>
                        ) : null}
                        {canToggleGroupOpen ? (
                          <button
                            type="button"
                            aria-label={t(groupOpen ? 'ui.collapse' : 'ui.expand', {
                              label: group.label,
                            })}
                            className="flex size-6 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary"
                            onClick={toggleGroupOpen}
                          >
                            <ChevronDown
                              size={14}
                              className={`transition-transform ${groupOpen ? 'rotate-180' : ''}`}
                            />
                          </button>
                        ) : null}
                      </div>
                      {shouldRenderGroupBody ? (
                        <div className="p-2">
                          {renderChildrenInBasicGroup && group.key === 'basic' ? (
                            <div className="mb-2">{childrenField}</div>
                          ) : null}
                          <PropsGroup
                            groupKey={group.key}
                            entries={entries}
                            selectedNode={selectedNode}
                            propsRecord={propsRecord}
                            schema={schema}
                            drafts={drafts}
                            errors={errors}
                            fieldErrors={fieldErrors}
                            pluginContext={pluginContext}
                            variableOptions={variableOptions}
                            currentFileId={currentFileId}
                            onPatchChildren={patchChildren}
                            singleSetterGroupEntry={originalGroupEntryCount === 1}
                            hiddenCompactObjectToggleKeys={
                              groupToggle ? new Set([groupToggle.propName]) : undefined
                            }
                            onChangeDraft={(propName, next) => {
                              setDrafts((prev) => ({ ...prev, [propName]: next }));
                            }}
                            onCommit={commitPropChange}
                          />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <PropsGroup
                title={t('panel.basicProps')}
                entries={propEntriesForRender}
                selectedNode={selectedNode}
                propsRecord={propsRecord}
                schema={schema}
                drafts={drafts}
                errors={errors}
                fieldErrors={fieldErrors}
                pluginContext={pluginContext}
                variableOptions={variableOptions}
                currentFileId={currentFileId}
                onPatchChildren={patchChildren}
                onChangeDraft={(propName, next) => {
                  setDrafts((prev) => ({ ...prev, [propName]: next }));
                }}
                onCommit={commitPropChange}
              />
            )
          ) : null}
        </div>
      )}
    </div>
  );
}

interface ChildrenFieldProps {
  label: string;
  description?: string | undefined;
  schema?: PageSchema | undefined;
  value: string;
  currentValue: unknown;
  defaultValue: unknown;
  hasDefault: boolean;
  error?: string | undefined;
  readOnly?: boolean;
  onChangeDraft: (next: string) => void;
  onCommit: (next: string) => void;
  onReset: () => void;
}

function ChildrenField({
  label,
  description,
  schema,
  value,
  currentValue,
  defaultValue,
  hasDefault,
  error,
  readOnly,
  onChangeDraft,
  onCommit,
  onReset,
}: ChildrenFieldProps) {
  const normalizeText = (next: unknown) => (typeof next === 'string' ? next : String(next ?? ''));
  return (
    <PropertyField
      label={label}
      propKey="children"
      value={value}
      schema={schema}
      controlType="input"
      isExpression={isExpressionLiteral(value)}
      {...(description ? { description } : {})}
      {...(error ? { error } : {})}
      canReset={hasDefault && !isSameValue(currentValue, defaultValue)}
      {...(readOnly !== undefined ? { readOnly } : {})}
      onReset={onReset}
      onChange={(next) => onChangeDraft(normalizeText(next))}
      onCommit={(next) => onCommit(normalizeText(next))}
    />
  );
}

interface PropsGroupProps {
  title?: string;
  groupKey?: string | undefined;
  entries: PropEntry[];
  selectedNode: SchemaNode;
  propsRecord: Record<string, ContractProp>;
  schema?: PageSchema | undefined;
  drafts: Record<string, string>;
  errors: Record<string, string | undefined>;
  fieldErrors: Record<string, string | undefined>;
  onChangeDraft: (propName: string, next: string) => void;
  onCommit: (propName: string, propMeta: ContractProp, next: unknown) => void;
  pluginContext?: PluginContext | undefined;
  variableOptions?: VariableOption[] | undefined;
  currentFileId?: string | undefined;
  onPatchChildren?: ((children: unknown) => void) | undefined;
  singleSetterGroupEntry?: boolean | undefined;
  hiddenCompactObjectToggleKeys?: ReadonlySet<string> | undefined;
}

function PropsGroup({
  title,
  groupKey,
  entries,
  selectedNode,
  propsRecord,
  schema,
  drafts,
  errors,
  fieldErrors,
  onChangeDraft,
  onCommit,
  pluginContext,
  variableOptions,
  currentFileId,
  onPatchChildren,
  singleSetterGroupEntry = false,
  hiddenCompactObjectToggleKeys,
}: PropsGroupProps) {
  const { t } = useTranslation('pluginSetter');
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const parentProps = useMemo(() => getNodePropsForVisibility(selectedNode), [selectedNode]);
  const documentValues = schema ? (schema as unknown as Record<string, unknown>) : undefined;
  const enumVisibilityContext = useMemo<ContractPropVisibilityContext>(
    () => ({
      props: parentProps,
      propsMeta: propsRecord,
      defaultScope: 'props',
      ...(documentValues ? { document: documentValues } : {}),
    }),
    [documentValues, parentProps, propsRecord],
  );
  const inlineBooleanEntries =
    selectedNode.component === 'Button' && groupKey === 'appearance'
      ? entries.filter(([propName, propMeta]) => {
          if (!BUTTON_INLINE_BOOLEAN_PROP_KEYS.has(propName)) {
            return false;
          }
          const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
          return !shouldUseExpressionEditor(propMeta, currentValue);
        })
      : [];
  const inlineBooleanEntryKeys = new Set(inlineBooleanEntries.map(([propName]) => propName));
  const normalEntries =
    inlineBooleanEntryKeys.size > 0
      ? entries.filter(([propName]) => !inlineBooleanEntryKeys.has(propName))
      : entries;
  const isTableVisualStyleGroup =
    selectedNode.component === 'Table' &&
    entries.length > 0 &&
    entries.every(([propName]) => TABLE_VISUAL_STYLE_KEYS.has(propName));

  if (isTableVisualStyleGroup) {
    return (
      <TableVisualStyleField
        entries={entries}
        selectedNode={selectedNode}
        schema={schema}
        drafts={drafts}
        errors={errors}
        fieldErrors={fieldErrors}
        onChangeDraft={onChangeDraft}
        onCommit={onCommit}
        enumVisibilityContext={enumVisibilityContext}
      />
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {title ? <div className="text-[11px] font-semibold text-text-secondary">{title}</div> : null}
      <div className="flex flex-col gap-2">
        {inlineBooleanEntries.length > 0 ? (
          <ButtonInlineBooleanFields
            entries={inlineBooleanEntries}
            selectedNode={selectedNode}
            errors={errors}
            fieldErrors={fieldErrors}
            onCommit={onCommit}
          />
        ) : null}
        {normalEntries.map(([propName, propMeta]) => {
          const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
          const setterConfig = normalizeSetterConfig(propMeta);
          const shouldUnwrapStructuredWrapper =
            singleSetterGroupEntry &&
            ((setterConfig?.type === 'object' && setterConfig.layout === 'compactObject') ||
              (setterConfig?.type === 'objectList' && setterConfig.layout === 'compactList')) &&
            setterConfig.unwrapInSingleGroup === true;
          const canReset = shouldShowPropResetAction(propMeta, currentValue);
          const isFormItemRulesField =
            selectedNode.component === 'Form.Item' &&
            propName === 'rules' &&
            !(typeof currentValue === 'string' && isExpressionLiteral(currentValue));
          if (isFormItemRulesField) {
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <FormItemRulesField
                  rulesValue={currentValue}
                  onChange={(nextRules) => onCommit(propName, propMeta, nextRules)}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }

          const isFormItemNameField = selectedNode.component === 'Form.Item' && propName === 'name';
          if (isFormItemNameField) {
            const rawName = drafts[propName] ?? formatFormItemName(currentValue);
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <PropertyField
                  label={propName}
                  propKey={propName}
                  value={rawName}
                  schema={schema}
                  isExpression={Boolean(propMeta.allowExpression)}
                  controlType="input"
                  canReset={canReset}
                  onReset={() => onCommit(propName, propMeta, propMeta.default)}
                  {...(propMeta.description ? { description: propMeta.description } : {})}
                  {...(propMeta.required ? { required: true } : {})}
                  {...(error ? { error } : {})}
                  onChange={(next) => {
                    if (typeof next === 'string') {
                      onChangeDraft(propName, next);
                    }
                  }}
                  onCommit={(next) => {
                    const nextName =
                      typeof next === 'string' ? parseFormItemName(next, currentValue) : next;
                    onCommit(propName, propMeta, nextName);
                  }}
                />
              </div>
            );
          }

          const isButtonIconField = selectedNode.component === 'Button' && propName === 'icon';
          if (isButtonIconField) {
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <ButtonIconField
                  label={propName}
                  value={currentValue}
                  onChange={(nextIcon) => onCommit(propName, propMeta, nextIcon)}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }

          // --- Model.fileId: file picker ---
          const isModelFileIdField = selectedNode.component === 'Model' && propName === 'fileId';
          if (isModelFileIdField) {
            const fileOptions = normalizeFileVariableOptions(
              storageAccess?.filesystem?.queryFileOptions?.('page') ?? [],
              'page',
            );
            const rawValue = drafts[propName] ?? formatValue(currentValue, propMeta.default);
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] uppercase text-text-secondary">{propName}</span>
                  {propMeta.required && <span className="text-red-400 text-[10px]">*</span>}
                  <span className="text-[9px] text-text-muted ml-auto">
                    {t('ui.expressionBadge')}
                  </span>
                </div>
                <VariableSelectInput
                  mode="single"
                  schema={undefined}
                  externalOptions={fileOptions}
                  value={
                    fileOptions.find((option) => option.meta?.nodeId === String(rawValue))
                      ?.rawValue ?? String(rawValue)
                  }
                  placeholder={propMeta.description ?? propName}
                  ariaLabel={`Model.${propName}`}
                  allowedCategories={['page']}
                  allowMissingSelections={true}
                  showTypeHint={false}
                  optionFilter={(option) => {
                    if (
                      currentFileId &&
                      (option.rawValue === currentFileId ||
                        option.meta?.nodeId === currentFileId ||
                        option.path === `page.${currentFileId}`)
                    ) {
                      return false;
                    }
                    return true;
                  }}
                  mapOptionToValue={(option) =>
                    option.path.startsWith('page.')
                      ? option.path.slice('page.'.length)
                      : (option.rawValue ?? option.path)
                  }
                  mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
                  onChange={(nextValue) => {
                    onChangeDraft(propName, nextValue);
                    onCommit(propName, propMeta, nextValue);
                  }}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }

          const isDescriptionsItemsField =
            selectedNode.component === 'Descriptions' && propName === 'items';
          if (isDescriptionsItemsField) {
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <DescriptionsItemsField
                  label={t('descriptions.items')}
                  selectedNode={selectedNode}
                  dataSource={selectedNode.props?.dataSource}
                  unwrapWrapper={shouldUnwrapStructuredWrapper}
                  readOnly={!onPatchChildren}
                  onChange={(children) => onPatchChildren?.(children)}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }

          const isTableColumnsField = selectedNode.component === 'Table' && propName === 'columns';
          if (isTableColumnsField) {
            const nextColumns = Array.isArray(currentValue) ? currentValue : [];
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <TableColumnsField
                  label={propName}
                  columns={nextColumns as ColumnSchema[]}
                  unwrapWrapper={shouldUnwrapStructuredWrapper}
                  onChange={(columns) => onCommit(propName, propMeta, columns)}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }
          if (isCustomStructuredSetter(propMeta)) {
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <ContractStructuredField
                  label={propName}
                  propKey={propName}
                  propMeta={propMeta}
                  value={currentValue}
                  schema={schema}
                  parentProps={parentProps}
                  propsMeta={propsRecord}
                  {...(documentValues ? { documentValues } : {})}
                  variableOptions={variableOptions}
                  pluginContext={pluginContext}
                  canReset={canReset}
                  hideCompactObjectToggle={hiddenCompactObjectToggleKeys?.has(propName) === true}
                  unwrapCompactObjectWrapper={shouldUnwrapStructuredWrapper}
                  onReset={
                    canReset ? () => onCommit(propName, propMeta, propMeta.default) : undefined
                  }
                  onCommit={(next) => onCommit(propName, propMeta, next)}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }
          const controlType = resolvePropControlType(propMeta, currentValue);
          const rawValue = drafts[propName] ?? formatValue(currentValue, propMeta.default);
          const error = errors[propName] ?? fieldErrors[propName];
          const isButtonColorField =
            selectedNode.component === 'Button' &&
            propName === 'color' &&
            controlType === 'select' &&
            !shouldUseExpressionEditor(propMeta, currentValue);

          if (isButtonColorField) {
            return (
              <div key={propName} className="flex flex-col gap-1">
                <ButtonColorField
                  label={propName}
                  propMeta={propMeta}
                  value={currentValue ?? propMeta.default ?? 'default'}
                  error={error}
                  readOnly={Boolean(setterConfig?.readOnly)}
                  onCommit={(next) => onCommit(propName, propMeta, next)}
                />
              </div>
            );
          }

          return (
            <div key={propName} className="flex flex-col gap-1">
              <PropertyField
                label={propName}
                propKey={propName}
                value={
                  controlType === 'checkbox'
                    ? Boolean(currentValue)
                    : controlType === 'select'
                      ? (currentValue ?? propMeta.default ?? '')
                      : controlType === 'enumList'
                        ? (currentValue ?? propMeta.default ?? [])
                        : rawValue
                }
                schema={schema}
                isExpression={shouldUseExpressionEditor(propMeta, currentValue)}
                controlType={controlType}
                {...(setterConfig ? { setterConfig } : {})}
                enumVisibilityContext={enumVisibilityContext}
                propValues={parentProps}
                {...(pluginContext ? { pluginContext } : {})}
                canReset={canReset}
                readOnly={Boolean(setterConfig?.readOnly)}
                onReset={() => onCommit(propName, propMeta, propMeta.default)}
                options={propMeta.enum}
                preferButtonGroup={
                  selectedNode.component === 'Button' && BUTTON_BUTTON_GROUP_PROP_KEYS.has(propName)
                }
                {...(propMeta.description ? { description: propMeta.description } : {})}
                {...(propMeta.required ? { required: true } : {})}
                {...(error ? { error } : {})}
                onChange={(next) => {
                  if (typeof next === 'string') {
                    onChangeDraft(propName, next);
                  }
                }}
                onCommit={(next) => onCommit(propName, propMeta, next)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ButtonInlineBooleanFields({
  entries,
  selectedNode,
  errors,
  fieldErrors,
  onCommit,
}: {
  entries: PropEntry[];
  selectedNode: SchemaNode;
  errors: Record<string, string | undefined>;
  fieldErrors: Record<string, string | undefined>;
  onCommit: (propName: string, propMeta: ContractProp, next: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');

  return (
    <div className="grid grid-cols-2 gap-2 rounded border border-border-ide/70 bg-bg-sidebar px-2 py-1.5">
      {entries.map(([propName, propMeta]) => {
        const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
        const error = errors[propName] ?? fieldErrors[propName];
        const displayLabel = getPropSearchLabel(t, propName);

        return (
          <div key={propName} className="flex min-w-0 flex-col gap-1">
            <div
              title={propName}
              className={`flex min-w-0 items-center gap-1 text-[10px] leading-4 ${
                error ? 'text-red-500' : 'text-text-secondary'
              }`}
            >
              <span className="truncate">{displayLabel}</span>
              {propMeta.description ? (
                <SetterHelpTooltip
                  propName={propName}
                  description={t(`propDescriptions.${propName}`, propMeta.description)}
                />
              ) : null}
            </div>
            <BooleanSwitch
              ariaLabel={propName}
              checked={Boolean(currentValue)}
              hasError={Boolean(error)}
              onChange={(checked) => onCommit(propName, propMeta, checked)}
            />
            {error ? <div className="text-[10px] leading-4 text-red-400">{error}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function ButtonColorField({
  label,
  propMeta,
  value,
  error,
  readOnly = false,
  onCommit,
}: {
  label: string;
  propMeta: ContractProp;
  value: unknown;
  error?: string | undefined;
  readOnly?: boolean;
  onCommit: (next: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const displayLabel = getPropSearchLabel(t, label);
  const currentValue = isEnumPrimitiveValue(value) ? value : (propMeta.default ?? 'default');
  const options = getVisualEnumOptions(t, label, propMeta);
  const displayOptions = options.some((option) => areEnumValuesEqual(option.rawValue, currentValue))
    ? options
    : [
        {
          domValue: encodeEnumDomValue(currentValue as EnumPrimitiveValue),
          rawValue: currentValue as EnumPrimitiveValue,
          label: String(currentValue),
        },
        ...options,
      ];

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div
        title={label}
        className={`flex min-w-0 items-center gap-1 text-[10.5px] leading-4 ${
          error ? 'text-red-500' : 'text-text-secondary'
        }`}
      >
        <span className="truncate">{displayLabel}</span>
        {propMeta.description ? (
          <SetterHelpTooltip
            propName={label}
            description={t(`propDescriptions.${label}`, propMeta.description)}
          />
        ) : null}
      </div>
      <div
        role="radiogroup"
        aria-label={label}
        className={`grid grid-cols-4 gap-1 rounded border bg-bg-sidebar p-1.5 ${
          error ? 'border-red-400' : 'border-border-ide'
        }`}
      >
        {displayOptions.map((option) => {
          const selected = areEnumValuesEqual(option.rawValue, currentValue);
          const optionKey = String(option.rawValue);
          return (
            <button
              key={option.domValue}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={option.label}
              title={option.label}
              disabled={readOnly || option.disabled === true}
              className={`flex h-7 min-w-0 items-center justify-center gap-1 rounded border px-1.5 text-[11px] leading-none transition-colors ${
                selected
                  ? 'border-primary bg-primary text-white shadow-sm'
                  : 'border-border-ide bg-bg-canvas text-text-primary hover:border-primary/60 hover:text-primary'
              } disabled:cursor-not-allowed disabled:opacity-60`}
              onClick={() => onCommit(option.rawValue)}
            >
              <span
                data-testid={`button-color-swatch-${optionKey}`}
                className="size-3 shrink-0 rounded-full border"
                style={getButtonColorSwatchStyle(option.rawValue)}
              />
              <span className="truncate">{option.label}</span>
            </button>
          );
        })}
      </div>
      {error ? <div className="text-[10px] leading-4 text-red-400">{error}</div> : null}
    </div>
  );
}

function getButtonColorSwatchStyle(value: EnumPrimitiveValue): React.CSSProperties {
  const color = BUTTON_COLOR_SWATCHES[String(value)];
  if (color) {
    return {
      backgroundColor: color,
      borderColor: 'rgba(15, 23, 42, 0.18)',
    };
  }
  return {
    background: 'linear-gradient(135deg, #ffffff 0%, #f3f4f6 100%)',
    borderColor: 'rgba(15, 23, 42, 0.18)',
  };
}

function getVisualEnumOptions(
  t: ReturnType<typeof useTranslation>['t'],
  propName: string,
  propMeta: ContractProp,
  visibilityContext?: ContractPropVisibilityContext,
): SelectOption[] {
  return normalizeStaticSelectOptions(t, propName, propMeta.enum, visibilityContext);
}

function TableVisualFieldLabel({
  propName,
  propMeta,
}: {
  propName: string;
  propMeta: ContractProp;
}) {
  const { t } = useTranslation('pluginSetter');
  const displayLabel = getPropSearchLabel(t, propName);
  return (
    <span
      title={propName}
      className="flex min-w-0 items-center gap-1 truncate text-[10.5px] leading-4 text-text-secondary"
    >
      <span className="truncate">{displayLabel}</span>
      {propMeta.description ? (
        <SetterHelpTooltip
          propName={propName}
          description={t(`propDescriptions.${propName}`, propMeta.description)}
        />
      ) : null}
    </span>
  );
}

function TableVisualStyleField({
  entries,
  selectedNode,
  schema,
  drafts,
  errors,
  fieldErrors,
  enumVisibilityContext,
  onChangeDraft,
  onCommit,
}: {
  entries: PropEntry[];
  selectedNode: SchemaNode;
  schema?: PageSchema | undefined;
  drafts: Record<string, string>;
  errors: Record<string, string | undefined>;
  fieldErrors?: Record<string, string | undefined> | undefined;
  enumVisibilityContext?: ContractPropVisibilityContext | undefined;
  onChangeDraft: (propName: string, next: string) => void;
  onCommit: (propName: string, propMeta: ContractProp, next: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const switchEntries = entries.filter(([propName]) => TABLE_VISUAL_SWITCH_KEYS.has(propName));
  const segmentedEntries = entries.filter(([propName]) =>
    TABLE_VISUAL_SEGMENTED_KEYS.has(propName),
  );
  const fallbackEntries = entries.filter(([propName, propMeta]) => {
    if (!TABLE_VISUAL_STYLE_KEYS.has(propName)) {
      return true;
    }
    const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
    return shouldUseExpressionEditor(propMeta, currentValue);
  });
  const visibleSwitchEntries = switchEntries.filter(([propName, propMeta]) => {
    const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
    return !shouldUseExpressionEditor(propMeta, currentValue);
  });
  const visibleSegmentedEntries = segmentedEntries.filter(([propName, propMeta]) => {
    const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
    return !shouldUseExpressionEditor(propMeta, currentValue);
  });
  const propValues = useMemo(() => getNodePropsForVisibility(selectedNode), [selectedNode]);

  const renderFallbackField = ([propName, propMeta]: PropEntry) => {
    const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
    const controlType = resolvePropControlType(propMeta, currentValue);
    const rawValue = drafts[propName] ?? formatValue(currentValue, propMeta.default);
    const error = errors[propName] ?? fieldErrors?.[propName];
    const setterConfig = normalizeSetterConfig(propMeta);
    const canReset = shouldShowPropResetAction(propMeta, currentValue);
    return (
      <div key={propName} className="flex flex-col gap-1">
        <PropertyField
          label={propName}
          propKey={propName}
          value={
            controlType === 'checkbox'
              ? Boolean(currentValue)
              : controlType === 'select'
                ? (currentValue ?? propMeta.default ?? '')
                : rawValue
          }
          schema={schema}
          isExpression={shouldUseExpressionEditor(propMeta, currentValue)}
          controlType={controlType}
          {...(setterConfig ? { setterConfig } : {})}
          enumVisibilityContext={enumVisibilityContext}
          propValues={propValues}
          canReset={canReset}
          readOnly={Boolean(setterConfig?.readOnly)}
          onReset={() => onCommit(propName, propMeta, propMeta.default)}
          options={propMeta.enum}
          {...(propMeta.description ? { description: propMeta.description } : {})}
          {...(propMeta.required ? { required: true } : {})}
          {...(error ? { error } : {})}
          onChange={(next) => {
            if (typeof next === 'string') {
              onChangeDraft(propName, next);
            }
          }}
          onCommit={(next) => onCommit(propName, propMeta, next)}
        />
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2" data-testid="table-visual-style-field">
      {visibleSwitchEntries.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(112px,1fr))] gap-1.5">
          {visibleSwitchEntries.map(([propName, propMeta]) => {
            const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
            const checked = Boolean(currentValue);
            const error = errors[propName] ?? fieldErrors?.[propName];
            return (
              <div
                key={propName}
                className={`flex min-h-[44px] min-w-0 items-center justify-between gap-2 rounded border px-2 py-1.5 transition-colors ${
                  checked
                    ? 'border-primary/25 bg-primary/[0.04]'
                    : 'border-border-ide bg-bg-sidebar'
                } ${error ? 'ring-1 ring-red-400/70' : ''}`}
              >
                <TableVisualFieldLabel propName={propName} propMeta={propMeta} />
                <BooleanSwitch
                  ariaLabel={getPropSearchLabel(t, propName)}
                  checked={checked}
                  hasError={Boolean(error)}
                  onChange={(nextChecked) => onCommit(propName, propMeta, nextChecked)}
                />
              </div>
            );
          })}
        </div>
      ) : null}

      {visibleSegmentedEntries.length > 0 ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
          {visibleSegmentedEntries.map(([propName, propMeta]) => {
            const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
            const options = getVisualEnumOptions(t, propName, propMeta, enumVisibilityContext);
            const error = errors[propName] ?? fieldErrors?.[propName];
            return (
              <div key={propName} className="flex min-w-0 flex-col gap-1">
                <TableVisualFieldLabel propName={propName} propMeta={propMeta} />
                <div
                  role="radiogroup"
                  aria-label={getPropSearchLabel(t, propName)}
                  className={`flex h-6 min-w-0 rounded border bg-bg-canvas p-0.5 ${
                    error
                      ? 'border-red-400/70 ring-1 ring-red-500/20'
                      : 'border-border-ide focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/20'
                  }`}
                >
                  {options.map((option) => {
                    const selected = areEnumValuesEqual(option.rawValue, currentValue);
                    return (
                      <button
                        key={option.domValue}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={option.disabled}
                        className={`min-w-0 flex-1 truncate rounded px-1.5 text-[11px] leading-4 transition-colors ${
                          selected
                            ? 'bg-primary text-white shadow-sm'
                            : 'text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary'
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                        onClick={() => onCommit(propName, propMeta, option.rawValue)}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {fallbackEntries.length > 0 ? (
        <div className="flex flex-col gap-2">{fallbackEntries.map(renderFallbackField)}</div>
      ) : null}
    </div>
  );
}

function buildStructuredFieldId(label: string, index: number, key?: string): string {
  return key ? `${label}-${index}-${key}` : `${label}-${index}`;
}

function normalizeObjectArray(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((item) => ({ ...item }));
}

function buildRowMeta(columns: ContractStructuredColumn[]): Record<string, ContractProp> {
  return Object.fromEntries(columns.map((column) => [column.key, column.prop]));
}

function normalizeRowsForHiddenColumnResets(
  rows: Array<Record<string, unknown>>,
  columns: ContractStructuredColumn[],
  parentProps: Record<string, unknown>,
  propsMeta: Record<string, ContractProp>,
  documentValues: Record<string, unknown> | undefined,
): { rows: Array<Record<string, unknown>>; changed: boolean } {
  const rowMeta = buildRowMeta(columns);
  let changed = false;
  const nextRows = rows.map((row) => {
    let nextRow = row;
    for (const column of columns) {
      const context: ContractPropVisibilityContext = {
        props: parentProps,
        propsMeta,
        row,
        rowMeta,
        defaultScope: 'row',
        ...(documentValues ? { document: documentValues } : {}),
      };
      if (isContractPropVisible(column.prop, context)) {
        continue;
      }
      const resetAction = resolveHiddenResetAction(column.prop);
      if (!resetAction || !Object.prototype.hasOwnProperty.call(nextRow, column.key)) {
        continue;
      }
      if (nextRow === row) {
        nextRow = { ...row };
      }
      if (resetAction.type === 'remove') {
        delete nextRow[column.key];
        changed = true;
        continue;
      }
      if (!isSameValue(nextRow[column.key], resetAction.value)) {
        nextRow[column.key] = resetAction.value;
        changed = true;
      }
    }
    return nextRow;
  });
  return { rows: nextRows, changed };
}

function normalizeObjectForHiddenFieldResets(
  objectValue: Record<string, unknown>,
  columns: ContractStructuredColumn[],
  parentProps: Record<string, unknown>,
  propsMeta: Record<string, ContractProp>,
  documentValues: Record<string, unknown> | undefined,
): { value: Record<string, unknown>; changed: boolean } {
  const rowMeta = buildRowMeta(columns);
  let changed = false;
  let nextValue = objectValue;
  for (const column of columns) {
    const context: ContractPropVisibilityContext = {
      props: parentProps,
      propsMeta,
      row: objectValue,
      rowMeta,
      defaultScope: 'row',
      ...(documentValues ? { document: documentValues } : {}),
    };
    if (isContractPropVisible(column.prop, context)) {
      continue;
    }
    const resetAction = resolveHiddenResetAction(column.prop);
    if (!resetAction || !Object.prototype.hasOwnProperty.call(nextValue, column.key)) {
      continue;
    }
    if (nextValue === objectValue) {
      nextValue = { ...objectValue };
    }
    if (resetAction.type === 'remove') {
      delete nextValue[column.key];
      changed = true;
      continue;
    }
    if (!isSameValue(nextValue[column.key], resetAction.value)) {
      nextValue[column.key] = resetAction.value;
      changed = true;
    }
  }
  return { value: nextValue, changed };
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => String(item ?? ''));
}

type MapTableValueKind = 'constant' | 'template' | 'variable';
type MapTableLayout = 'horizontal' | 'table';

interface MapTableEntry {
  key: string;
  kind: MapTableValueKind;
  rawValue: string;
}

function normalizeMapTableValue(value: unknown): Pick<MapTableEntry, 'kind' | 'rawValue'> {
  if (
    isRecord(value) &&
    (value.__type__ === 'template' || value.__type__ === 'variable') &&
    typeof value.value === 'string'
  ) {
    return {
      kind: value.__type__,
      rawValue: value.value,
    };
  }
  if (isRecord(value) && typeof value.template === 'string') {
    return {
      kind: 'template',
      rawValue: value.template,
    };
  }
  return {
    kind: 'constant',
    rawValue: typeof value === 'string' ? value : formatValue(value, ''),
  };
}

function normalizeMapEntries(value: unknown): MapTableEntry[] {
  if (!isRecord(value)) {
    return [];
  }
  return Object.entries(value).map(([key, entryValue]) => {
    const normalizedValue = normalizeMapTableValue(entryValue);
    return {
      key,
      ...normalizedValue,
    };
  });
}

function buildMapTableValuePayload(entry: MapTableEntry): unknown {
  if (entry.kind === 'constant') {
    return entry.rawValue;
  }
  return {
    __type__: entry.kind,
    value: entry.rawValue,
  };
}

function buildMapTablePayload(entries: MapTableEntry[]): Record<string, unknown> {
  return Object.fromEntries(
    entries
      .filter((item) => item.key.trim())
      .map((item) => [item.key, buildMapTableValuePayload(item)]),
  );
}

function buildNextMapTableKey(entries: MapTableEntry[]): string {
  const usedKeys = new Set(entries.map((entry) => entry.key));
  let index = entries.length + 1;
  let nextKey = `field${index}`;
  while (usedKeys.has(nextKey)) {
    index += 1;
    nextKey = `field${index}`;
  }
  return nextKey;
}

function resolveMapTableValueKinds(
  setter: ContractPropSetterConfig | undefined,
): MapTableValueKind[] {
  const configuredKinds = setter?.valueKinds ?? ['constant', 'variable', 'template'];
  const supportedKinds = configuredKinds.filter(
    (kind): kind is MapTableValueKind =>
      kind === 'constant' || kind === 'variable' || kind === 'template',
  );
  return supportedKinds.length > 0 ? Array.from(new Set(supportedKinds)) : ['constant'];
}

function resolveMapTableLayout(setter: ContractPropSetterConfig | undefined): MapTableLayout {
  return setter?.mapTableLayout === 'table' ? 'table' : 'horizontal';
}

function resolveStructuredDraftValue(value: unknown, fallback: unknown): string {
  if (isRecord(value) && typeof value.value === 'string') {
    return value.value;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (value === undefined || value === null) {
    return formatValue(fallback, '');
  }
  return formatValue(value, fallback);
}

type RowTypedValueKind = MapTableValueKind;
type DirectTypedValueKind = Exclude<ContractTypedValueKind, 'list-as-map'>;
type SupportedTypedValueKind = ContractTypedValueKind;

interface TypedValueListAsMapRow {
  key: string;
  kind: RowTypedValueKind;
  rawValue: string;
}

const listAsMapRowKinds: readonly RowTypedValueKind[] = ['variable', 'template', 'constant'];

function createDefaultTypedValueListAsMapRow(): TypedValueListAsMapRow {
  return {
    key: '',
    kind: 'constant',
    rawValue: '',
  };
}

function resolveTypedValueKinds(
  setter: ContractPropSetterConfig | undefined,
): SupportedTypedValueKind[] {
  const configuredKinds = setter?.valueKinds ?? ['constant', 'template', 'variable'];
  const supportedKinds = configuredKinds.filter(
    (kind): kind is SupportedTypedValueKind =>
      kind === 'constant' ||
      kind === 'template' ||
      kind === 'variable' ||
      kind === 'variable-template' ||
      kind === 'json-string' ||
      kind === 'json-string-template' ||
      kind === 'list-as-map',
  );
  return supportedKinds.length > 0
    ? Array.from(new Set(supportedKinds))
    : ['constant', 'template', 'variable'];
}

function resolveTypedValueKind(
  value: unknown,
  supportedKinds: SupportedTypedValueKind[],
): SupportedTypedValueKind {
  if (
    isRecord(value) &&
    value.__type__ === 'list-as-map' &&
    Array.isArray(value.value) &&
    supportedKinds.includes('list-as-map')
  ) {
    return 'list-as-map';
  }
  if (
    isRecord(value) &&
    !Object.prototype.hasOwnProperty.call(value, '__type__') &&
    supportedKinds.includes('list-as-map')
  ) {
    return 'list-as-map';
  }
  if (Array.isArray(value) && supportedKinds.includes('list-as-map')) {
    return 'list-as-map';
  }
  if (isRecord(value) && value.__type__ === 'template' && supportedKinds.includes('template')) {
    return 'template';
  }
  if (isRecord(value) && value.__type__ === 'variable' && supportedKinds.includes('variable')) {
    return 'variable';
  }
  if (
    isRecord(value) &&
    value.__type__ === 'variable-template' &&
    supportedKinds.includes('variable-template')
  ) {
    return 'variable-template';
  }
  if (
    isRecord(value) &&
    value.__type__ === 'json-string' &&
    supportedKinds.includes('json-string')
  ) {
    return 'json-string';
  }
  if (
    isRecord(value) &&
    value.__type__ === 'json-string-template' &&
    supportedKinds.includes('json-string-template')
  ) {
    return 'json-string-template';
  }
  if (supportedKinds.includes('constant')) {
    return 'constant';
  }
  return supportedKinds[0] ?? 'constant';
}

function resolveTypedValueRaw(value: unknown, propMeta: ContractProp): string {
  if (
    isRecord(value) &&
    value.__type__ === 'template' &&
    (isRecord(value.value) || Array.isArray(value.value))
  ) {
    return formatJsonValue(value.value);
  }
  if (isRecord(value) && typeof value.value === 'string') {
    return value.value;
  }
  if (typeof value === 'string') {
    return value;
  }
  if (propMeta.type === 'number' && typeof value === 'number') {
    return String(value);
  }
  return '';
}

function buildTypedConstantPayload(propMeta: ContractProp, raw: string): unknown {
  if (propMeta.type === 'any') {
    return raw;
  }
  return parseValueByContractType(raw, propMeta);
}

function buildTypedDirectValuePayload(
  kind: DirectTypedValueKind,
  raw: string,
  propMeta: ContractProp,
): unknown {
  if (kind === 'constant') {
    return buildTypedConstantPayload(propMeta, raw);
  }
  return {
    __type__: kind,
    value: raw,
  };
}

function normalizeTypedValueListAsMapRows(value: unknown): TypedValueListAsMapRow[] {
  const rawRows =
    isRecord(value) && value.__type__ === 'list-as-map' && Array.isArray(value.value)
      ? value.value
      : Array.isArray(value)
        ? value
        : isRecord(value) && !Object.prototype.hasOwnProperty.call(value, '__type__')
          ? Object.entries(value).map(([key, entryValue]) => ({ key, value: entryValue }))
          : [];

  return rawRows.map((entry) => {
    if (!isRecord(entry)) {
      return createDefaultTypedValueListAsMapRow();
    }

    if (typeof entry.template === 'string') {
      return {
        key: typeof entry.key === 'string' ? entry.key : '',
        kind: 'template',
        rawValue: entry.template,
      } satisfies TypedValueListAsMapRow;
    }

    if (
      isRecord(entry.value) &&
      entry.value.__type__ === 'variable' &&
      typeof entry.value.value === 'string'
    ) {
      return {
        key: typeof entry.key === 'string' ? entry.key : '',
        kind: 'variable',
        rawValue: entry.value.value,
      } satisfies TypedValueListAsMapRow;
    }

    if (
      isRecord(entry.value) &&
      entry.value.__type__ === 'template' &&
      typeof entry.value.value === 'string'
    ) {
      return {
        key: typeof entry.key === 'string' ? entry.key : '',
        kind: 'template',
        rawValue: entry.value.value,
      } satisfies TypedValueListAsMapRow;
    }

    return {
      key: typeof entry.key === 'string' ? entry.key : '',
      kind: 'constant',
      rawValue: typeof entry.value === 'string' ? entry.value : '',
    } satisfies TypedValueListAsMapRow;
  });
}

function buildTypedValueListAsMapPayload(rows: TypedValueListAsMapRow[]): unknown {
  return {
    __type__: 'list-as-map',
    value: rows.map((row) => {
      if (row.kind === 'template') {
        return {
          key: row.key,
          template: row.rawValue,
        };
      }
      if (row.kind === 'variable') {
        return {
          key: row.key,
          value: {
            __type__: 'variable',
            value: row.rawValue,
          },
        };
      }
      return {
        key: row.key,
        value: row.rawValue,
      };
    }),
  };
}

function normalizeTypedValueVariableOptions(
  variableOptions: VariableOption[] | undefined,
  currentValue: string,
): VariableOption[] {
  const options = variableOptions ?? [];
  const normalizedCurrentValue = currentValue.trim();
  if (!normalizedCurrentValue) {
    return options;
  }
  const hasCurrentValue = options.some(
    (option) =>
      option.rawValue === normalizedCurrentValue ||
      option.path === normalizedCurrentValue ||
      option.label === normalizedCurrentValue,
  );
  if (hasCurrentValue) {
    return options;
  }
  return [
    ...options,
    {
      label: normalizedCurrentValue,
      path: normalizedCurrentValue,
      rawValue: normalizedCurrentValue,
      category: 'gateway',
      typeHint: 'missing',
      status: 'missing',
    },
  ];
}

function getTypedValuePlaceholder(
  kind: SupportedTypedValueKind,
  fallback: string | undefined,
  t: ReturnType<typeof useTranslation>['t'],
): string {
  switch (kind) {
    case 'template':
      return t('typedValue.placeholders.template');
    case 'variable':
      return fallback ?? t('typedValue.variablePlaceholder');
    case 'variable-template':
      return t('typedValue.placeholders.variable-template');
    case 'json-string':
      return t('typedValue.placeholders.json-string');
    case 'json-string-template':
      return t('typedValue.placeholders.json-string-template');
    default:
      return fallback ?? '';
  }
}

type FileValueKind = Extract<ContractTypedValueKind, 'filePath' | 'fileId' | 'variable'>;

const DEFAULT_FILE_VALUE_KINDS: FileValueKind[] = ['filePath', 'fileId', 'variable'];
const PROJECT_FILE_COMMAND_IDS = {
  loadLibrary: 'locode.projectFiles.loadLibrary',
  listFolder: 'locode.projectFiles.listFolder',
  upload: 'locode.projectFiles.upload',
  downloadUrl: 'locode.projectFiles.downloadUrl',
  previewUrl: 'locode.projectFiles.previewUrl',
  detail: 'locode.projectFiles.detail',
} as const;

interface ParsedFileResourcePath {
  libraryId: string;
  folderPath: string;
  fileName: string;
}

interface ProjectFileEntry {
  id: string;
  name: string;
  kind: 'folder' | 'file';
  fileId?: string;
  folderId?: string;
  raw: Record<string, unknown>;
}

function isFileValueKind(value: unknown): value is FileValueKind {
  return value === 'filePath' || value === 'fileId' || value === 'variable';
}

function resolveFileValueKinds(setter: ContractPropSetterConfig | undefined): FileValueKind[] {
  const kinds = setter?.valueKinds?.filter(isFileValueKind) ?? [];
  return kinds.length > 0 ? kinds : DEFAULT_FILE_VALUE_KINDS;
}

function resolveFileValueKind(value: unknown, supportedKinds: FileValueKind[]): FileValueKind {
  if (
    isRecord(value) &&
    isFileValueKind(value.__type__) &&
    supportedKinds.includes(value.__type__)
  ) {
    return value.__type__;
  }
  if (typeof value === 'string' && value.includes(':') && supportedKinds.includes('filePath')) {
    return 'filePath';
  }
  return supportedKinds[0] ?? 'filePath';
}

function resolveFileValueRaw(value: unknown): string {
  if (isRecord(value) && typeof value.value === 'string') {
    return value.value;
  }
  if (typeof value === 'string') {
    return value;
  }
  return '';
}

function buildFileValuePayload(kind: FileValueKind, rawValue: string) {
  return {
    __type__: kind,
    value: rawValue,
  };
}

function normalizeFolderPath(value: string): string {
  return value
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
    .join('/');
}

function joinFolderPath(parentPath: string, childName: string): string {
  const normalizedParent = normalizeFolderPath(parentPath);
  const normalizedChild = normalizeFolderPath(childName);
  if (!normalizedParent) return normalizedChild;
  if (!normalizedChild) return normalizedParent;
  return `${normalizedParent}/${normalizedChild}`;
}

function parseFileResourcePath(value: string): ParsedFileResourcePath | undefined {
  const source = value.trim();
  const separatorIndex = source.indexOf(':');
  if (separatorIndex <= 0) return undefined;
  const libraryId = source.slice(0, separatorIndex).trim();
  const relativePath = normalizeFolderPath(source.slice(separatorIndex + 1));
  if (!libraryId || !relativePath) return undefined;
  const lastSlashIndex = relativePath.lastIndexOf('/');
  if (lastSlashIndex < 0) {
    return { libraryId, folderPath: '', fileName: relativePath };
  }
  return {
    libraryId,
    folderPath: relativePath.slice(0, lastSlashIndex),
    fileName: relativePath.slice(lastSlashIndex + 1),
  };
}

function buildFileResourcePath(libraryId: string, folderPath: string, fileName: string): string {
  const normalizedFolderPath = normalizeFolderPath(folderPath);
  return `${libraryId}:${normalizedFolderPath ? `${normalizedFolderPath}/` : ''}${fileName}`;
}

function pickRecordString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

function normalizeProjectFileEntry(value: unknown): ProjectFileEntry | undefined {
  if (!isRecord(value)) return undefined;
  const fileId = pickRecordString(value, ['fileId', 'id']);
  const folderId = pickRecordString(value, ['folderId', 'id']);
  const name = pickRecordString(value, ['fileName', 'folderName', 'name']);
  const explicitKind = pickRecordString(value, ['kind', 'type']).toLowerCase();
  const kind: 'folder' | 'file' =
    explicitKind === 'folder' || explicitKind === 'directory' || (!fileId && Boolean(folderId))
      ? 'folder'
      : 'file';
  const id = kind === 'folder' ? folderId : fileId;
  if (!id || !name) return undefined;
  return {
    id,
    name,
    kind,
    ...(fileId ? { fileId } : {}),
    ...(folderId ? { folderId } : {}),
    raw: value,
  };
}

function normalizeProjectFileEntries(value: unknown): ProjectFileEntry[] {
  const source = Array.isArray(value)
    ? value
    : isRecord(value)
      ? [
          ...(Array.isArray(value.folders) ? value.folders : []),
          ...(Array.isArray(value.files) ? value.files : []),
        ]
      : [];
  return source
    .map(normalizeProjectFileEntry)
    .filter((entry): entry is ProjectFileEntry => Boolean(entry))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
}

async function executeProjectFileCommand(
  pluginContext: PluginContext | undefined,
  commandId: string,
  payload?: unknown,
): Promise<unknown> {
  if (!pluginContext?.commands?.execute) {
    throw new Error(setterText('files.commandUnavailable'));
  }
  return pluginContext.commands.execute(commandId, payload);
}

async function loadProjectFileLibrary(pluginContext: PluginContext | undefined) {
  const library = await executeProjectFileCommand(
    pluginContext,
    PROJECT_FILE_COMMAND_IDS.loadLibrary,
  );
  const record = isRecord(library) ? library : {};
  return {
    libraryId: pickRecordString(record, ['libraryId', 'applicationId', 'id']),
    folderId: pickRecordString(record, ['folderId', 'rootFolderId', 'id']),
  };
}

async function listProjectFolder(
  pluginContext: PluginContext | undefined,
  folderId: string,
): Promise<ProjectFileEntry[]> {
  const result = await executeProjectFileCommand(
    pluginContext,
    PROJECT_FILE_COMMAND_IDS.listFolder,
    {
      folderId,
    },
  );
  return normalizeProjectFileEntries(result);
}

async function resolveProjectFolderId(
  pluginContext: PluginContext | undefined,
  rootFolderId: string,
  folderPath: string,
): Promise<string | undefined> {
  let currentFolderId = rootFolderId;
  const segments = normalizeFolderPath(folderPath).split('/').filter(Boolean);
  for (const segment of segments) {
    const items = await listProjectFolder(pluginContext, currentFolderId);
    const folder = items.find((entry) => entry.kind === 'folder' && entry.name === segment);
    if (!folder?.folderId) return undefined;
    currentFolderId = folder.folderId;
  }
  return currentFolderId;
}

async function resolveFilePathEntry(
  pluginContext: PluginContext | undefined,
  filePath: string,
): Promise<ProjectFileEntry | undefined> {
  const parsed = parseFileResourcePath(filePath);
  if (!parsed) return undefined;
  const library = await loadProjectFileLibrary(pluginContext);
  const rootFolderId = library.folderId || parsed.libraryId;
  const folderId = await resolveProjectFolderId(pluginContext, rootFolderId, parsed.folderPath);
  if (!folderId) return undefined;
  const items = await listProjectFolder(pluginContext, folderId);
  return items.find((entry) => entry.kind === 'file' && entry.name === parsed.fileName);
}

function resolveDisplayFileName(kind: FileValueKind, value: string): string {
  if (!value.trim()) return '';
  if (kind === 'filePath') {
    return parseFileResourcePath(value)?.fileName ?? value.trim();
  }
  return value.trim();
}

function openExternalUrl(url: unknown) {
  if (typeof url === 'string' && url.trim()) {
    window.open(url.trim(), '_blank', 'noopener,noreferrer');
  }
}

function FileResourceField({
  label,
  propKey,
  propMeta,
  value,
  pluginContext,
  variableOptions,
  canReset,
  onReset,
  onCommit,
}: {
  label: string;
  propKey: string;
  propMeta: ContractProp;
  value: unknown;
  pluginContext?: PluginContext | undefined;
  variableOptions: VariableOption[] | undefined;
  canReset: boolean | undefined;
  onReset: (() => void) | undefined;
  onCommit: (value: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const setter = normalizeSetterConfig(propMeta);
  const readOnly = Boolean(setter?.readOnly);
  const description = propMeta.description;
  const required = propMeta.required;
  const supportedKinds = useMemo(() => resolveFileValueKinds(setter), [setter]);
  const currentKind = resolveFileValueKind(value, supportedKinds);
  const currentRawValue = resolveFileValueRaw(value);
  const hasFileCommands = Boolean(pluginContext?.commands?.execute);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserLoading, setBrowserLoading] = useState(false);
  const [browserError, setBrowserError] = useState('');
  const [browserItems, setBrowserItems] = useState<ProjectFileEntry[]>([]);
  const [browserLibraryId, setBrowserLibraryId] = useState('');
  const [browserFolderPath, setBrowserFolderPath] = useState('');
  const [browserTrail, setBrowserTrail] = useState<
    Array<{ folderId: string; folderPath: string; name: string }>
  >([]);
  const [actionError, setActionError] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const fileName = resolveDisplayFileName(currentKind, currentRawValue);
  const resourceLabel = setter?.resourceLabel ?? t('files.resourceLabel');
  const canUseFileActions = hasFileCommands && currentKind !== 'variable' && !readOnly;
  const canOpenFile =
    hasFileCommands && currentKind !== 'variable' && Boolean(currentRawValue.trim());

  const commitKind = (nextKind: FileValueKind) => {
    onCommit(buildFileValuePayload(nextKind, currentRawValue));
  };

  const commitRawValue = (nextRawValue: string) => {
    onCommit(buildFileValuePayload(currentKind, nextRawValue));
  };

  const loadBrowserFolder = async (
    libraryId: string,
    folderId: string,
    folderPath: string,
    trail: Array<{ folderId: string; folderPath: string; name: string }>,
  ) => {
    setBrowserLoading(true);
    setBrowserError('');
    try {
      const items = await listProjectFolder(pluginContext, folderId);
      setBrowserLibraryId(libraryId);
      setBrowserFolderPath(folderPath);
      setBrowserTrail(trail);
      setBrowserItems(items);
    } catch (error) {
      setBrowserError(
        error instanceof Error ? error.message : setterText('files.readFolderFailed'),
      );
    } finally {
      setBrowserLoading(false);
    }
  };

  const openBrowser = async () => {
    setBrowserOpen(true);
    setBrowserLoading(true);
    setBrowserError('');
    try {
      const library = await loadProjectFileLibrary(pluginContext);
      const libraryId = library.libraryId;
      const folderId = library.folderId || libraryId;
      if (!libraryId || !folderId) {
        throw new Error(setterText('files.libraryMissing'));
      }
      await loadBrowserFolder(libraryId, folderId, '', [
        { folderId, folderPath: '', name: libraryId },
      ]);
    } catch (error) {
      setBrowserError(
        error instanceof Error ? error.message : setterText('files.readLibraryFailed'),
      );
      setBrowserLoading(false);
    }
  };

  const selectBrowserFile = (entry: ProjectFileEntry) => {
    const nextFileId = entry.fileId ?? entry.id;
    const nextValue =
      supportedKinds.includes('filePath') && browserLibraryId
        ? buildFileResourcePath(browserLibraryId, browserFolderPath, entry.name)
        : nextFileId;
    const nextKind =
      supportedKinds.includes('filePath') && browserLibraryId ? 'filePath' : 'fileId';
    onCommit(buildFileValuePayload(nextKind, nextValue));
    setBrowserOpen(false);
    setActionError('');
  };

  const resolveCurrentFileId = async () => {
    if (currentKind === 'fileId') return currentRawValue.trim();
    if (currentKind === 'filePath') {
      const entry = await resolveFilePathEntry(pluginContext, currentRawValue);
      return entry?.fileId ?? entry?.id ?? '';
    }
    return '';
  };

  const handleDownload = async () => {
    setActionBusy(true);
    setActionError('');
    try {
      const fileId = await resolveCurrentFileId();
      if (!fileId) throw new Error(setterText('files.downloadFileMissing'));
      const url = await executeProjectFileCommand(
        pluginContext,
        PROJECT_FILE_COMMAND_IDS.downloadUrl,
        {
          fileId,
          id: fileId,
          kind: 'file',
        },
      );
      openExternalUrl(url);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : setterText('files.downloadFailed'));
    } finally {
      setActionBusy(false);
    }
  };

  const handlePreview = async () => {
    setActionBusy(true);
    setActionError('');
    try {
      const fileId = await resolveCurrentFileId();
      if (!fileId) throw new Error(setterText('files.previewFileMissing'));
      const url = await executeProjectFileCommand(
        pluginContext,
        PROJECT_FILE_COMMAND_IDS.previewUrl,
        {
          fileId,
          id: fileId,
        },
      );
      openExternalUrl(url);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : setterText('files.previewFailed'));
    } finally {
      setActionBusy(false);
    }
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setActionBusy(true);
    setActionError('');
    try {
      const library = await loadProjectFileLibrary(pluginContext);
      const parsedCurrentPath =
        currentKind === 'filePath' ? parseFileResourcePath(currentRawValue) : undefined;
      const libraryId = parsedCurrentPath?.libraryId || library.libraryId;
      const targetFolderPath = normalizeFolderPath(
        parsedCurrentPath?.folderPath || setter?.defaultFolderPath || '',
      );
      const result = await executeProjectFileCommand(
        pluginContext,
        PROJECT_FILE_COMMAND_IDS.upload,
        {
          file,
          libraryId,
          applicationId: libraryId,
          folderPath: targetFolderPath,
          fileName: file.name,
        },
      );
      const resultRecord = isRecord(result) ? result : {};
      const resultFileId = pickRecordString(resultRecord, ['fileId', 'id']);
      const resultFileName = pickRecordString(resultRecord, ['fileName', 'name']) || file.name;
      const resultLibraryId =
        pickRecordString(resultRecord, ['libraryId', 'applicationId']) || libraryId;
      const resultFolderPath =
        pickRecordString(resultRecord, ['folderPath', 'path']) || targetFolderPath;
      if (supportedKinds.includes('filePath') && resultLibraryId) {
        onCommit(
          buildFileValuePayload(
            'filePath',
            buildFileResourcePath(resultLibraryId, resultFolderPath, resultFileName),
          ),
        );
      } else if (resultFileId) {
        onCommit(buildFileValuePayload('fileId', resultFileId));
      } else {
        throw new Error(setterText('files.uploadIdMissing'));
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : setterText('files.uploadFailed'));
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase text-text-secondary">
          {t(`propLabels.${label}`, label)}
        </span>
        <div className="flex items-center gap-2">
          {required ? <span className="text-red-400 text-[10px]">*</span> : null}
          {canReset ? (
            <button
              type="button"
              aria-label={setterText('ui.resetLabel', { label: t(`propLabels.${label}`, label) })}
              onClick={onReset}
              className="rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
            >
              {t('common.reset')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-[72px_1fr] items-center gap-2">
        <span className="text-[11px] text-text-secondary">{t('typedValue.kind')}</span>
        <select
          aria-label={setterText('ui.fileKindLabel', { label: propKey })}
          value={currentKind}
          disabled={readOnly}
          onChange={(event) => {
            commitKind(event.target.value as FileValueKind);
          }}
          className="bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
        >
          {supportedKinds.map((kind) => (
            <option key={kind} value={kind}>
              {kind}
            </option>
          ))}
        </select>
      </div>

      {currentKind === 'fileId' || currentKind === 'filePath' ? (
        <div className="flex flex-col gap-2">
          <div className="rounded border border-border-ide bg-bg-sidebar p-2">
            <div className="flex items-start gap-2">
              <FileText size={16} className="mt-0.5 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] text-text-primary">
                  {fileName || t('files.notSelected', { resourceLabel })}
                </div>
                <div className="mt-1 break-all text-[10px] text-text-secondary">
                  {currentRawValue || setter?.placeholder || t('files.pathPlaceholder')}
                </div>
              </div>
            </div>
          </div>

          <input
            aria-label={propKey}
            value={currentRawValue}
            readOnly={readOnly}
            placeholder={
              setter?.placeholder ??
              (currentKind === 'filePath' ? t('files.pathPlaceholder') : t('files.idPlaceholder'))
            }
            onChange={(event) => commitRawValue(event.target.value)}
            onBlur={(event) => commitRawValue(event.target.value)}
            className="bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!canUseFileActions || actionBusy}
              onClick={openBrowser}
              className="inline-flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-primary hover:bg-bg-activity-bar disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FolderOpen size={12} />
              {t('files.select')}
            </button>
            <button
              type="button"
              disabled={!canUseFileActions || actionBusy}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-primary hover:bg-bg-activity-bar disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Upload size={12} />
              {t('files.uploadReplace')}
            </button>
            <button
              type="button"
              disabled={!canOpenFile || actionBusy}
              onClick={handleDownload}
              className="inline-flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-primary hover:bg-bg-activity-bar disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={12} />
              {t('files.download')}
            </button>
            <button
              type="button"
              disabled={!canOpenFile || actionBusy}
              onClick={handlePreview}
              className="inline-flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-primary hover:bg-bg-activity-bar disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Eye size={12} />
              {t('files.preview')}
            </button>
            <button
              type="button"
              disabled={readOnly || !currentRawValue || actionBusy}
              onClick={() => onCommit(buildFileValuePayload(currentKind, ''))}
              className="inline-flex items-center gap-1 rounded border border-border-ide px-2 py-1 text-[11px] text-text-secondary hover:bg-bg-activity-bar disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X size={12} />
              {t('files.clear')}
            </button>
          </div>
          <input
            ref={uploadInputRef}
            aria-label={setterText('ui.uploadLabel', { label: propKey })}
            type="file"
            accept={setter?.accept}
            className="hidden"
            onChange={handleUpload}
          />
          {!hasFileCommands ? (
            <div className="text-[11px] text-text-secondary">{t('files.manualEntryNotice')}</div>
          ) : null}
        </div>
      ) : null}

      {currentKind === 'variable' ? (
        <VariableSelectInput
          mode="single"
          schema={undefined}
          externalOptions={normalizeTypedValueVariableOptions(variableOptions, currentRawValue)}
          value={currentRawValue}
          placeholder={setter?.placeholder ?? t('files.variablePlaceholder')}
          ariaLabel={propKey}
          allowedCategories={['gateway']}
          allowMissingSelections={true}
          showTypeHint={false}
          mapOptionToValue={(option) => option.rawValue ?? option.path}
          mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
          disabled={readOnly}
          onChange={(nextValue) => {
            onCommit(buildFileValuePayload('variable', nextValue));
          }}
        />
      ) : null}

      {actionError ? <div className="text-[11px] text-red-400">{actionError}</div> : null}

      {browserOpen ? (
        <div className="rounded border border-border-ide bg-bg-sidebar p-2 shadow-sm">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-text-primary">
                {t('files.selectResource', { resourceLabel })}
              </div>
              <div className="truncate text-[10px] text-text-secondary">
                {browserLibraryId}:{browserFolderPath || '/'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBrowserOpen(false)}
              className="rounded p-1 text-text-secondary hover:bg-bg-activity-bar hover:text-text-primary"
              aria-label={setterText('ui.closeBrowserLabel', { label: propKey })}
            >
              <X size={14} />
            </button>
          </div>
          <div className="mb-2 flex flex-wrap gap-1">
            {browserTrail.map((entry, index) => (
              <button
                type="button"
                key={`${entry.folderId}-${entry.folderPath}`}
                className="rounded border border-border-ide px-1.5 py-0.5 text-[10px] text-text-secondary hover:text-text-primary"
                onClick={() =>
                  loadBrowserFolder(
                    browserLibraryId,
                    entry.folderId,
                    entry.folderPath,
                    browserTrail.slice(0, index + 1),
                  )
                }
              >
                {entry.name}
              </button>
            ))}
          </div>
          {browserLoading ? (
            <div className="rounded border border-dashed border-border-ide p-3 text-center text-[11px] text-text-secondary">
              {t('files.loading')}
            </div>
          ) : null}
          {browserError ? (
            <div className="mb-2 text-[11px] text-red-400">{browserError}</div>
          ) : null}
          {!browserLoading && browserItems.length === 0 ? (
            <div className="rounded border border-dashed border-border-ide p-3 text-center text-[11px] text-text-secondary">
              {t('files.emptyFolder')}
            </div>
          ) : null}
          {!browserLoading && browserItems.length > 0 ? (
            <div className="max-h-48 overflow-auto rounded border border-border-ide">
              {browserItems.map((entry) => (
                <button
                  type="button"
                  key={`${entry.kind}-${entry.id}`}
                  className="flex w-full items-center gap-2 border-b border-border-ide px-2 py-1.5 text-left text-[11px] text-text-primary last:border-b-0 hover:bg-bg-activity-bar"
                  onClick={() => {
                    if (entry.kind === 'folder') {
                      const nextPath = joinFolderPath(browserFolderPath, entry.name);
                      const nextFolderId = entry.folderId ?? entry.id;
                      loadBrowserFolder(browserLibraryId, nextFolderId, nextPath, [
                        ...browserTrail,
                        { folderId: nextFolderId, folderPath: nextPath, name: entry.name },
                      ]);
                      return;
                    }
                    selectBrowserFile(entry);
                  }}
                >
                  {entry.kind === 'folder' ? <FolderOpen size={13} /> : <FileText size={13} />}
                  <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {description ? (
        <div className="text-[11px] text-text-secondary">
          {t(`propDescriptions.${label}`, description)}
        </div>
      ) : null}
    </div>
  );
}

function TypedValueField({
  label,
  propKey,
  propMeta,
  value,
  schema,
  pluginContext,
  variableOptions,
  canReset,
  onReset,
  onCommit,
}: {
  label: string;
  propKey: string;
  propMeta: ContractProp;
  value: unknown;
  schema?: PageSchema | undefined;
  pluginContext: PluginContext | undefined;
  variableOptions: VariableOption[] | undefined;
  canReset: boolean | undefined;
  onReset: (() => void) | undefined;
  onCommit: (value: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const setter = normalizeSetterConfig(propMeta);
  const readOnly = Boolean(setter?.readOnly);
  const description = propMeta.description;
  const required = propMeta.required;
  const supportedKinds = useMemo(() => resolveTypedValueKinds(setter), [setter]);
  const currentKind = resolveTypedValueKind(value, supportedKinds);
  const currentRawValue = resolveTypedValueRaw(value, propMeta);
  const currentListRows = useMemo(() => normalizeTypedValueListAsMapRows(value), [value]);
  const [draftValue, setDraftValue] = useState(currentRawValue);

  useEffect(() => {
    setDraftValue(currentRawValue);
  }, [currentRawValue, currentKind]);

  const commitDirectDraft = (kind: DirectTypedValueKind, nextRawValue: string) => {
    onCommit(buildTypedDirectValuePayload(kind, nextRawValue, propMeta));
  };

  const commitListRows = (nextRows: TypedValueListAsMapRow[]) => {
    onCommit(buildTypedValueListAsMapPayload(nextRows));
  };

  const keyColumn = setter?.columns?.find((column) => column.key === 'key');
  const keyLabel = keyColumn?.label ?? t('typedValue.listAsMap.key');
  const keyDescription = keyColumn?.prop.description;
  const showKindSelector = supportedKinds.length > 1;
  const listAsMapValueLabel = t('typedValue.listAsMap.value');
  const [pendingListRowDeleteIndex, setPendingListRowDeleteIndex] = useState<number | undefined>(
    undefined,
  );
  const [hoveredListRowIndex, setHoveredListRowIndex] = useState<number | undefined>(undefined);
  const [focusedListRowIndex, setFocusedListRowIndex] = useState<number | undefined>(undefined);

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase text-text-secondary">
          {t(`propLabels.${label}`, label)}
        </span>
        <div className="flex items-center gap-2">
          {required ? <span className="text-red-400 text-[10px]">*</span> : null}
          {canReset ? (
            <button
              type="button"
              aria-label={setterText('ui.resetLabel', { label: t(`propLabels.${label}`, label) })}
              title={setterText('ui.reset')}
              onClick={() => {
                setPendingListRowDeleteIndex(undefined);
                onReset?.();
              }}
              className="inline-flex size-7 items-center justify-center rounded border border-border-ide text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
            >
              <RotateCcw size={13} />
            </button>
          ) : null}
        </div>
      </div>

      {showKindSelector ? (
        <div className="flex min-w-0 overflow-hidden rounded border border-border-ide bg-bg-canvas focus-within:border-primary/70 focus-within:ring-1 focus-within:ring-primary/20">
          <span className="flex w-[72px] shrink-0 items-center border-r border-border-ide bg-bg-activity-bar px-2 !text-[12px] text-text-secondary">
            {t('typedValue.kind')}
          </span>
          <select
            aria-label={setterText('ui.valueKindLabel', { label: propKey })}
            value={currentKind}
            disabled={readOnly}
            onChange={(event) => {
              const nextKind = event.target.value as SupportedTypedValueKind;
              if (nextKind === 'list-as-map') {
                commitListRows(currentKind === 'list-as-map' ? currentListRows : []);
                return;
              }
              commitDirectDraft(nextKind, currentKind === 'list-as-map' ? '' : draftValue);
            }}
            className="h-[30px] min-w-0 flex-1 border-0 bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none"
            style={{ fontSize: 12, lineHeight: '18px' }}
          >
            {supportedKinds.map((kind) => (
              <option key={kind} value={kind}>
                {t(`typedValue.kinds.${kind}`)}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {currentKind === 'constant' && setter?.commandId ? (
        <PropertyField
          label={label}
          propKey={propKey}
          hideLabel
          value={value}
          controlType="select"
          setterConfig={{ ...setter, type: 'commandEnum' }}
          {...(pluginContext ? { pluginContext } : {})}
          required={Boolean(required)}
          readOnly={readOnly}
          onCommit={(next) => onCommit(next)}
        />
      ) : null}

      {currentKind === 'constant' && !setter?.commandId ? (
        <input
          type={propMeta.type === 'number' ? 'number' : 'text'}
          aria-label={propKey}
          value={draftValue}
          readOnly={readOnly}
          placeholder={setter?.placeholder ?? description ?? label}
          onChange={(event) => setDraftValue(event.target.value)}
          onBlur={(event) => commitDirectDraft('constant', event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitDirectDraft('constant', (event.target as HTMLInputElement).value);
            }
          }}
          className="bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
        />
      ) : null}

      {currentKind === 'template' ? (
        <ExpressionInput
          value={draftValue}
          ariaLabel={propKey}
          schema={schema}
          singleLine={true}
          disabled={readOnly}
          placeholder={getTypedValuePlaceholder(
            'template',
            setter?.placeholder ?? description ?? label,
            t,
          )}
          onChange={(text) => setDraftValue(text)}
          onBlur={() => commitDirectDraft('template', draftValue)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitDirectDraft('template', draftValue);
            }
          }}
          className={`w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS}`}
        />
      ) : null}

      {currentKind === 'variable' ? (
        <VariableSelectInput
          mode="single"
          schema={undefined}
          externalOptions={normalizeTypedValueVariableOptions(variableOptions, currentRawValue)}
          value={currentRawValue}
          placeholder={setter?.placeholder ?? t('typedValue.variablePlaceholder')}
          ariaLabel={propKey}
          allowedCategories={['gateway']}
          allowMissingSelections={Boolean(setter?.allowCustomVariable)}
          showTypeHint={false}
          mapOptionToValue={(option) => option.rawValue ?? option.path}
          mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
          disabled={readOnly}
          onChange={(nextValue) => {
            commitDirectDraft('variable', nextValue);
          }}
        />
      ) : null}

      {currentKind === 'variable-template' ? (
        <ExpressionInput
          value={draftValue}
          ariaLabel={propKey}
          schema={schema}
          singleLine={true}
          disabled={readOnly}
          placeholder={getTypedValuePlaceholder(
            'variable-template',
            setter?.placeholder ?? description ?? label,
            t,
          )}
          onChange={(text) => setDraftValue(text)}
          onBlur={() => commitDirectDraft('variable-template', draftValue)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitDirectDraft('variable-template', draftValue);
            }
          }}
          className={`w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS}`}
        />
      ) : null}

      {currentKind === 'json-string' ? (
        <textarea
          aria-label={propKey}
          value={draftValue}
          readOnly={readOnly}
          placeholder={getTypedValuePlaceholder(
            'json-string',
            setter?.placeholder ?? description ?? label,
            t,
          )}
          onChange={(event) => setDraftValue(event.target.value)}
          onBlur={(event) => commitDirectDraft('json-string', event.target.value)}
          className="min-h-[88px] bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
        />
      ) : null}

      {currentKind === 'json-string-template' ? (
        <ExpressionInput
          value={draftValue}
          ariaLabel={propKey}
          schema={schema}
          singleLine={false}
          disabled={readOnly}
          placeholder={getTypedValuePlaceholder(
            'json-string-template',
            setter?.placeholder ?? description ?? label,
            t,
          )}
          onChange={(text) => setDraftValue(text)}
          onBlur={() => commitDirectDraft('json-string-template', draftValue)}
          className="w-full min-w-0 min-h-[88px]"
        />
      ) : null}

      {currentKind === 'list-as-map' ? (
        <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase text-text-secondary">
              {t('typedValue.kinds.list-as-map')}
            </span>
            {!readOnly ? (
              <button
                type="button"
                aria-label={setterText('ui.addLabel', { label: propKey })}
                title={setterText('ui.add')}
                onClick={() => {
                  setPendingListRowDeleteIndex(undefined);
                  commitListRows([...currentListRows, createDefaultTypedValueListAsMapRow()]);
                }}
                className="inline-flex size-7 items-center justify-center rounded border border-primary/40 text-primary hover:text-blue-300 hover:bg-primary/10"
              >
                <Plus size={14} />
              </button>
            ) : null}
          </div>
          {currentListRows.length === 0 ? (
            <div className="rounded border border-border-ide bg-bg-sidebar px-2 py-2 text-[11px] text-text-secondary">
              {t('typedValue.listAsMap.empty')}
            </div>
          ) : null}
          <div className="flex flex-col gap-2">
            {currentListRows.map((row, rowIndex) => {
              const rowVariableOptions = normalizeTypedValueVariableOptions(
                variableOptions,
                row.rawValue,
              );
              const commitRow = (patch: Partial<TypedValueListAsMapRow>) => {
                const nextRows = currentListRows.map((currentRow, currentIndex) =>
                  currentIndex === rowIndex ? { ...currentRow, ...patch } : currentRow,
                );
                setPendingListRowDeleteIndex(undefined);
                commitListRows(nextRows);
              };

              return (
                <div
                  key={buildStructuredFieldId(propKey, rowIndex)}
                  className="group relative rounded border border-border-ide bg-bg-sidebar p-2"
                  onMouseEnter={() => setHoveredListRowIndex(rowIndex)}
                  onMouseLeave={() =>
                    setHoveredListRowIndex((current) =>
                      current === rowIndex ? undefined : current,
                    )
                  }
                  onFocus={() => setFocusedListRowIndex(rowIndex)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setFocusedListRowIndex((current) =>
                        current === rowIndex ? undefined : current,
                      );
                    }
                  }}
                >
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex min-w-0 overflow-hidden rounded border border-border-ide bg-bg-canvas focus-within:border-primary/70 focus-within:ring-1 focus-within:ring-primary/20">
                      <span
                        className="flex w-[72px] shrink-0 items-center border-r border-border-ide bg-bg-activity-bar px-2 !text-[12px] text-text-secondary"
                        title={keyDescription}
                      >
                        {keyLabel}
                      </span>
                      <input
                        aria-label={buildStructuredFieldId(propKey, rowIndex, 'key')}
                        className="h-[30px] min-w-0 flex-1 bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none placeholder:!text-[12px]"
                        style={{ fontSize: 12, lineHeight: '18px' }}
                        value={row.key}
                        disabled={readOnly}
                        placeholder={keyLabel}
                        onChange={(event) => commitRow({ key: event.target.value })}
                      />
                    </div>
                    <div className="flex min-w-0 overflow-hidden rounded border border-border-ide bg-bg-canvas focus-within:border-primary/70 focus-within:ring-1 focus-within:ring-primary/20">
                      <span className="flex w-[72px] shrink-0 items-center border-r border-border-ide bg-bg-activity-bar px-2 !text-[12px] text-text-secondary">
                        {listAsMapValueLabel}
                      </span>
                      <div className="min-w-0 flex-1">
                        {row.kind === 'constant' ? (
                          <input
                            aria-label={buildStructuredFieldId(propKey, rowIndex, 'value')}
                            value={row.rawValue}
                            disabled={readOnly}
                            placeholder={listAsMapValueLabel}
                            onChange={(event) => commitRow({ rawValue: event.target.value })}
                            className="h-[30px] w-full min-w-0 bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none placeholder:!text-[12px]"
                            style={{ fontSize: 12, lineHeight: '18px' }}
                          />
                        ) : null}

                        {row.kind === 'template' ? (
                          <ExpressionInput
                            value={row.rawValue}
                            ariaLabel={buildStructuredFieldId(propKey, rowIndex, 'value')}
                            schema={schema}
                            singleLine={true}
                            disabled={readOnly}
                            onChange={(text) => commitRow({ rawValue: text })}
                            className={`w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS} !border-0 !bg-transparent !text-[12px] !shadow-none [&_.expression-editor__editable]:min-h-[30px] [&_.expression-editor__editable]:max-h-[30px] [&_.expression-editor__editable]:px-2 [&_.expression-editor__editable]:py-1 [&_.expression-editor__editable]:!text-[12px] [&_.expression-editor__editable_*]:!text-[12px] [&_.expression-editor__placeholder]:px-2 [&_.expression-editor__placeholder]:py-1 [&_.expression-editor__placeholder]:!text-[12px]`}
                          />
                        ) : null}

                        {row.kind === 'variable' ? (
                          <VariableSelectInput
                            mode="single"
                            schema={undefined}
                            externalOptions={rowVariableOptions}
                            value={row.rawValue}
                            placeholder={setter?.placeholder ?? t('typedValue.variablePlaceholder')}
                            ariaLabel={buildStructuredFieldId(propKey, rowIndex, 'value')}
                            allowedCategories={['gateway']}
                            allowMissingSelections={Boolean(setter?.allowCustomVariable)}
                            showTypeHint={false}
                            mapOptionToValue={(option) => option.rawValue ?? option.path}
                            mapOptionToLabel={(option) =>
                              option.label ?? option.rawValue ?? option.path
                            }
                            disabled={readOnly}
                            className="[&_.var-select__shell]:!min-h-[30px] [&_.var-select__shell]:!border-0 [&_.var-select__shell]:!bg-transparent [&_.var-select__shell]:!text-[12px] [&_.var-select__shell]:!shadow-none [&_.var-select__shell]:!rounded-none [&_.var-select__input]:!text-[12px] [&_.var-select__tag]:!text-[12px] [&_.var-select__tag-text]:!text-[12px]"
                            inputClassName="!text-[12px] placeholder:!text-[12px]"
                            onChange={(nextValue) => {
                              commitRow({ rawValue: nextValue });
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {hoveredListRowIndex === rowIndex ||
                  focusedListRowIndex === rowIndex ||
                  pendingListRowDeleteIndex === rowIndex ? (
                    <div className="absolute -right-1 -top-1 z-10 flex items-center gap-1 rounded border border-border-ide bg-bg-canvas/95 p-0.5 shadow-sm">
                      <select
                        aria-label={setterText('ui.valueKindRowLabel', {
                          label: propKey,
                          index: rowIndex + 1,
                        })}
                        value={row.kind}
                        disabled={readOnly}
                        onChange={(event) => {
                          commitRow({ kind: event.target.value as RowTypedValueKind });
                        }}
                        className="h-5 w-[58px] rounded border-0 bg-transparent px-1 !text-[12px] text-text-primary outline-none"
                        style={{ fontSize: 12, lineHeight: '16px' }}
                      >
                        {listAsMapRowKinds.map((kind) => (
                          <option key={kind} value={kind}>
                            {t(`typedValue.kinds.${kind}`)}
                          </option>
                        ))}
                      </select>
                      {pendingListRowDeleteIndex === rowIndex ? (
                        <>
                          <button
                            type="button"
                            aria-label={setterText('ui.confirmDeleteLabel', {
                              label: propKey,
                              index: rowIndex + 1,
                            })}
                            title={setterText('ui.confirmDelete')}
                            className="inline-flex size-5 items-center justify-center rounded text-red-400 hover:text-red-300 hover:bg-red-500/10"
                            onClick={() => {
                              setPendingListRowDeleteIndex(undefined);
                              commitListRows(
                                currentListRows.filter(
                                  (_, currentIndex) => currentIndex !== rowIndex,
                                ),
                              );
                            }}
                          >
                            <Check size={12} />
                          </button>
                          <button
                            type="button"
                            aria-label={setterText('ui.cancelDeleteLabel', {
                              label: propKey,
                              index: rowIndex + 1,
                            })}
                            title={setterText('ui.cancelDelete')}
                            className="inline-flex size-5 items-center justify-center rounded text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
                            onClick={() => setPendingListRowDeleteIndex(undefined)}
                          >
                            <X size={12} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label={setterText('ui.deleteLabel', {
                            label: propKey,
                            index: rowIndex + 1,
                          })}
                          title={setterText('ui.delete')}
                          className="inline-flex size-5 items-center justify-center rounded text-text-secondary hover:text-red-300 hover:bg-red-500/10"
                          onClick={() => setPendingListRowDeleteIndex(rowIndex)}
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {description ? (
        <div className="text-[11px] text-text-secondary">
          {t(`propDescriptions.${label}`, description)}
        </div>
      ) : null}
    </div>
  );
}

function MapTableField({
  label,
  propKey,
  propMeta,
  value,
  schema,
  variableOptions,
  canReset,
  onReset,
  onCommit,
}: {
  label: string;
  propKey: string;
  propMeta: ContractProp;
  value: unknown;
  schema?: PageSchema | undefined;
  variableOptions: VariableOption[] | undefined;
  canReset: boolean | undefined;
  onReset: (() => void) | undefined;
  onCommit: (value: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const setter = normalizeSetterConfig(propMeta);
  const entries = normalizeMapEntries(value ?? propMeta.default);
  const supportedValueKinds = useMemo(() => resolveMapTableValueKinds(setter), [setter]);
  const layout = resolveMapTableLayout(setter);
  const showValueKindSelector = supportedValueKinds.length > 1;
  const keyTitle = setter?.keyLabel?.trim() || 'key';
  const valueTitle = setter?.valueLabel?.trim() || 'value';
  const readOnly = Boolean(setter?.readOnly);
  const description = propMeta.description;
  const [pendingDeleteIndex, setPendingDeleteIndex] = useState<number | undefined>(undefined);
  const [hoveredEntryIndex, setHoveredEntryIndex] = useState<number | undefined>(undefined);
  const [focusedEntryIndex, setFocusedEntryIndex] = useState<number | undefined>(undefined);

  const commitEntries = (nextEntries: MapTableEntry[]) => {
    onCommit(buildMapTablePayload(nextEntries));
  };
  const defaultValueKind = supportedValueKinds[0] ?? 'constant';

  useEffect(() => {
    if (pendingDeleteIndex !== undefined && pendingDeleteIndex >= entries.length) {
      setPendingDeleteIndex(undefined);
    }
  }, [entries.length, pendingDeleteIndex]);

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="flex items-center justify-between">
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate text-[10px] uppercase text-text-secondary">{label}</span>
          {propMeta.required ? <span className="text-red-400 text-[10px]">*</span> : null}
        </div>
        <div className="flex items-center gap-2">
          {canReset ? (
            <button
              type="button"
              aria-label={setterText('ui.resetLabel', { label: propKey })}
              title={setterText('ui.reset')}
              onClick={() => {
                setPendingDeleteIndex(undefined);
                onReset?.();
              }}
              className="inline-flex size-7 items-center justify-center rounded border border-border-ide text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
            >
              <RotateCcw size={13} />
            </button>
          ) : null}
          {!readOnly ? (
            <button
              type="button"
              aria-label={setterText('ui.addLabel', { label: propKey })}
              title={setterText('ui.add')}
              onClick={() => {
                setPendingDeleteIndex(undefined);
                commitEntries([
                  ...entries,
                  { key: buildNextMapTableKey(entries), kind: defaultValueKind, rawValue: '' },
                ]);
              }}
              className="inline-flex size-7 items-center justify-center rounded border border-primary/40 text-primary hover:text-blue-300 hover:bg-primary/10"
            >
              <Plus size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {entries.length === 0 ? (
          <div className="rounded border border-border-ide bg-bg-sidebar px-2 py-2 text-[11px] text-text-secondary">
            {setterText('ui.noMappings')}
          </div>
        ) : null}
        <div
          className={
            layout === 'table'
              ? 'overflow-hidden rounded border border-border-ide bg-bg-sidebar'
              : 'flex flex-col gap-2'
          }
        >
          {layout === 'table' && entries.length > 0 ? (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] border-b border-border-ide bg-bg-activity-bar text-text-secondary">
              <div className="border-r border-border-ide px-2 py-1 !text-[12px]" title={keyTitle}>
                {keyTitle}
              </div>
              <div className="px-2 py-1 !text-[12px]" title={valueTitle}>
                {valueTitle}
              </div>
            </div>
          ) : null}
          {entries.map((entry, index) => (
            <div
              key={buildStructuredFieldId(propKey, index)}
              className={[
                'group relative bg-bg-sidebar',
                layout === 'table'
                  ? 'border-b border-border-ide last:border-b-0'
                  : 'rounded border border-border-ide p-2',
              ].join(' ')}
              onMouseEnter={() => setHoveredEntryIndex(index)}
              onMouseLeave={() =>
                setHoveredEntryIndex((current) => (current === index ? undefined : current))
              }
              onFocus={() => setFocusedEntryIndex(index)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setFocusedEntryIndex((current) => (current === index ? undefined : current));
                }
              }}
            >
              <div className="flex min-w-0 flex-col gap-2">
                {layout === 'table' ? (
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <input
                      aria-label={buildStructuredFieldId(propKey, index, 'key')}
                      className="h-[32px] min-w-0 border-0 border-r border-border-ide bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none placeholder:!text-[12px] focus:bg-bg-canvas"
                      style={{ fontSize: 12, lineHeight: '18px' }}
                      value={entry.key}
                      disabled={readOnly}
                      placeholder={keyTitle}
                      onChange={(event) => {
                        const nextEntries = entries.map((current, itemIndex) =>
                          itemIndex === index
                            ? {
                                ...current,
                                key: event.target.value,
                              }
                            : current,
                        );
                        setPendingDeleteIndex(undefined);
                        commitEntries(nextEntries);
                      }}
                    />
                    <div className="min-w-0">
                      {entry.kind === 'constant' ? (
                        <input
                          aria-label={buildStructuredFieldId(propKey, index, 'value')}
                          className="h-[32px] w-full min-w-0 bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none placeholder:!text-[12px] focus:bg-bg-canvas"
                          style={{ fontSize: 12, lineHeight: '18px' }}
                          value={entry.rawValue}
                          disabled={readOnly}
                          placeholder={valueTitle}
                          onChange={(event) => {
                            const nextEntries = entries.map((current, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...current,
                                    rawValue: event.target.value,
                                  }
                                : current,
                            );
                            setPendingDeleteIndex(undefined);
                            commitEntries(nextEntries);
                          }}
                        />
                      ) : null}
                      {entry.kind === 'template' ? (
                        <ExpressionInput
                          value={entry.rawValue}
                          ariaLabel={buildStructuredFieldId(propKey, index, 'value')}
                          schema={schema}
                          singleLine={true}
                          disabled={readOnly}
                          onChange={(text) => {
                            const nextEntries = entries.map((current, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...current,
                                    rawValue: text,
                                  }
                                : current,
                            );
                            setPendingDeleteIndex(undefined);
                            commitEntries(nextEntries);
                          }}
                          className={`w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS} !border-0 !bg-transparent !text-[12px] !shadow-none [&_.expression-editor__editable]:min-h-[32px] [&_.expression-editor__editable]:max-h-[32px] [&_.expression-editor__editable]:px-2 [&_.expression-editor__editable]:py-1 [&_.expression-editor__editable]:!text-[12px] [&_.expression-editor__editable_*]:!text-[12px] [&_.expression-editor__placeholder]:px-2 [&_.expression-editor__placeholder]:py-1 [&_.expression-editor__placeholder]:!text-[12px]`}
                        />
                      ) : null}
                      {entry.kind === 'variable' ? (
                        <VariableSelectInput
                          mode="single"
                          schema={undefined}
                          externalOptions={normalizeTypedValueVariableOptions(
                            variableOptions,
                            entry.rawValue,
                          )}
                          value={entry.rawValue}
                          placeholder={setter?.placeholder ?? t('typedValue.variablePlaceholder')}
                          ariaLabel={buildStructuredFieldId(propKey, index, 'value')}
                          allowedCategories={['gateway']}
                          allowMissingSelections={Boolean(setter?.allowCustomVariable)}
                          showTypeHint={false}
                          mapOptionToValue={(option) => option.rawValue ?? option.path}
                          mapOptionToLabel={(option) =>
                            option.label ?? option.rawValue ?? option.path
                          }
                          disabled={readOnly}
                          className="[&_.var-select__shell]:!min-h-[32px] [&_.var-select__shell]:!border-0 [&_.var-select__shell]:!bg-transparent [&_.var-select__shell]:!text-[12px] [&_.var-select__shell]:!shadow-none [&_.var-select__shell]:!rounded-none [&_.var-select__input]:!text-[12px] [&_.var-select__tag]:!text-[12px] [&_.var-select__tag-text]:!text-[12px]"
                          inputClassName="!text-[12px] placeholder:!text-[12px]"
                          onChange={(nextValue) => {
                            const nextEntries = entries.map((current, itemIndex) =>
                              itemIndex === index
                                ? {
                                    ...current,
                                    rawValue: nextValue,
                                  }
                                : current,
                            );
                            setPendingDeleteIndex(undefined);
                            commitEntries(nextEntries);
                          }}
                        />
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex min-w-0 overflow-hidden rounded border border-border-ide bg-bg-canvas focus-within:border-primary/70 focus-within:ring-1 focus-within:ring-primary/20">
                      <span className="flex w-[72px] shrink-0 items-center border-r border-border-ide bg-bg-activity-bar px-2 !text-[12px] text-text-secondary">
                        {keyTitle}
                      </span>
                      <input
                        aria-label={buildStructuredFieldId(propKey, index, 'key')}
                        className="h-[30px] min-w-0 flex-1 bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none placeholder:!text-[12px]"
                        style={{ fontSize: 12, lineHeight: '18px' }}
                        value={entry.key}
                        disabled={readOnly}
                        placeholder={keyTitle}
                        onChange={(event) => {
                          const nextEntries = entries.map((current, itemIndex) =>
                            itemIndex === index
                              ? {
                                  ...current,
                                  key: event.target.value,
                                }
                              : current,
                          );
                          setPendingDeleteIndex(undefined);
                          commitEntries(nextEntries);
                        }}
                      />
                    </div>
                    <div className="flex min-w-0 overflow-hidden rounded border border-border-ide bg-bg-canvas focus-within:border-primary/70 focus-within:ring-1 focus-within:ring-primary/20">
                      <span className="flex w-[72px] shrink-0 items-center border-r border-border-ide bg-bg-activity-bar px-2 !text-[12px] text-text-secondary">
                        {valueTitle}
                      </span>
                      <div className="min-w-0 flex-1">
                        {entry.kind === 'constant' ? (
                          <input
                            aria-label={buildStructuredFieldId(propKey, index, 'value')}
                            className="h-[30px] w-full min-w-0 bg-transparent px-2 py-1 !text-[12px] text-text-primary outline-none placeholder:!text-[12px]"
                            style={{ fontSize: 12, lineHeight: '18px' }}
                            value={entry.rawValue}
                            disabled={readOnly}
                            placeholder={valueTitle}
                            onChange={(event) => {
                              const nextEntries = entries.map((current, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...current,
                                      rawValue: event.target.value,
                                    }
                                  : current,
                              );
                              setPendingDeleteIndex(undefined);
                              commitEntries(nextEntries);
                            }}
                          />
                        ) : null}
                        {entry.kind === 'template' ? (
                          <ExpressionInput
                            value={entry.rawValue}
                            ariaLabel={buildStructuredFieldId(propKey, index, 'value')}
                            schema={schema}
                            singleLine={true}
                            disabled={readOnly}
                            onChange={(text) => {
                              const nextEntries = entries.map((current, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...current,
                                      rawValue: text,
                                    }
                                  : current,
                              );
                              setPendingDeleteIndex(undefined);
                              commitEntries(nextEntries);
                            }}
                            className={`w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS} !border-0 !bg-transparent !text-[12px] !shadow-none [&_.expression-editor__editable]:min-h-[30px] [&_.expression-editor__editable]:max-h-[30px] [&_.expression-editor__editable]:px-2 [&_.expression-editor__editable]:py-1 [&_.expression-editor__editable]:!text-[12px] [&_.expression-editor__editable_*]:!text-[12px] [&_.expression-editor__placeholder]:px-2 [&_.expression-editor__placeholder]:py-1 [&_.expression-editor__placeholder]:!text-[12px]`}
                          />
                        ) : null}
                        {entry.kind === 'variable' ? (
                          <VariableSelectInput
                            mode="single"
                            schema={undefined}
                            externalOptions={normalizeTypedValueVariableOptions(
                              variableOptions,
                              entry.rawValue,
                            )}
                            value={entry.rawValue}
                            placeholder={setter?.placeholder ?? t('typedValue.variablePlaceholder')}
                            ariaLabel={buildStructuredFieldId(propKey, index, 'value')}
                            allowedCategories={['gateway']}
                            allowMissingSelections={Boolean(setter?.allowCustomVariable)}
                            showTypeHint={false}
                            mapOptionToValue={(option) => option.rawValue ?? option.path}
                            mapOptionToLabel={(option) =>
                              option.label ?? option.rawValue ?? option.path
                            }
                            disabled={readOnly}
                            className="[&_.var-select__shell]:!min-h-[30px] [&_.var-select__shell]:!border-0 [&_.var-select__shell]:!bg-transparent [&_.var-select__shell]:!text-[12px] [&_.var-select__shell]:!shadow-none [&_.var-select__shell]:!rounded-none [&_.var-select__input]:!text-[12px] [&_.var-select__tag]:!text-[12px] [&_.var-select__tag-text]:!text-[12px]"
                            inputClassName="!text-[12px] placeholder:!text-[12px]"
                            onChange={(nextValue) => {
                              const nextEntries = entries.map((current, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...current,
                                      rawValue: nextValue,
                                    }
                                  : current,
                              );
                              setPendingDeleteIndex(undefined);
                              commitEntries(nextEntries);
                            }}
                          />
                        ) : null}
                      </div>
                    </div>
                  </>
                )}
              </div>
              {hoveredEntryIndex === index ||
              focusedEntryIndex === index ||
              pendingDeleteIndex === index ? (
                <div className="absolute -right-1 -top-1 z-10 flex items-center gap-1 rounded border border-border-ide bg-bg-canvas/95 p-0.5 shadow-sm">
                  {showValueKindSelector ? (
                    <select
                      aria-label={setterText('ui.valueKindRowLabel', {
                        label: propKey,
                        index: index + 1,
                      })}
                      className="h-5 w-[58px] rounded border-0 bg-transparent px-1 !text-[12px] text-text-primary outline-none"
                      style={{ fontSize: 12, lineHeight: '16px' }}
                      value={entry.kind}
                      disabled={readOnly}
                      onChange={(event) => {
                        const nextEntries = entries.map((current, itemIndex) =>
                          itemIndex === index
                            ? {
                                ...current,
                                kind: event.target.value as MapTableValueKind,
                              }
                            : current,
                        );
                        setPendingDeleteIndex(undefined);
                        commitEntries(nextEntries);
                      }}
                    >
                      {supportedValueKinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {t(`typedValue.kinds.${kind}`)}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {pendingDeleteIndex === index ? (
                    <>
                      <button
                        type="button"
                        aria-label={setterText('ui.confirmDeleteLabel', {
                          label: propKey,
                          index: index + 1,
                        })}
                        title={setterText('ui.confirmDelete')}
                        className="inline-flex size-5 items-center justify-center rounded text-red-400 hover:text-red-300 hover:bg-red-500/10"
                        onClick={() => {
                          setPendingDeleteIndex(undefined);
                          commitEntries(entries.filter((_, itemIndex) => itemIndex !== index));
                        }}
                      >
                        <Check size={12} />
                      </button>
                      <button
                        type="button"
                        aria-label={setterText('ui.cancelDeleteLabel', {
                          label: propKey,
                          index: index + 1,
                        })}
                        title={setterText('ui.cancelDelete')}
                        className="inline-flex size-5 items-center justify-center rounded text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
                        onClick={() => setPendingDeleteIndex(undefined)}
                      >
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-label={setterText('ui.deleteLabel', {
                        label: propKey,
                        index: index + 1,
                      })}
                      title={setterText('ui.delete')}
                      className="inline-flex size-5 items-center justify-center rounded text-text-secondary hover:text-red-300 hover:bg-red-500/10"
                      onClick={() => setPendingDeleteIndex(index)}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>

      {description ? <div className="text-[11px] text-text-secondary">{description}</div> : null}
    </div>
  );
}

function ContractStructuredField({
  label,
  propKey,
  propMeta,
  value,
  schema,
  parentProps,
  propsMeta,
  documentValues,
  variableOptions,
  pluginContext,
  canReset,
  hideCompactObjectToggle = false,
  unwrapCompactObjectWrapper = false,
  onReset,
  onCommit,
}: {
  label: string;
  propKey: string;
  propMeta: ContractProp;
  value: unknown;
  schema?: PageSchema | undefined;
  parentProps: Record<string, unknown>;
  propsMeta: Record<string, ContractProp>;
  documentValues?: Record<string, unknown> | undefined;
  variableOptions: VariableOption[] | undefined;
  pluginContext?: PluginContext | undefined;
  canReset: boolean | undefined;
  hideCompactObjectToggle?: boolean;
  unwrapCompactObjectWrapper?: boolean;
  onReset: (() => void) | undefined;
  onCommit: (value: unknown) => void;
}) {
  const setter = normalizeSetterConfig(propMeta);
  const setterType = setter?.type;
  const description = propMeta.description;
  const required = propMeta.required;
  const readOnly = Boolean(setter?.readOnly);
  const variableValue = resolveStructuredDraftValue(value, propMeta.default);
  const lastObjectListResetSignature = useRef<string | undefined>(undefined);
  const objectListState = useMemo(() => {
    if (setterType !== 'keyValueList' && setterType !== 'objectList') {
      return undefined;
    }
    const rows = normalizeObjectArray(value ?? propMeta.default);
    const columns = setter?.columns ?? [];
    const normalized = normalizeRowsForHiddenColumnResets(
      rows,
      columns,
      parentProps,
      propsMeta,
      documentValues,
    );
    return {
      rows: normalized.rows,
      columns,
      rowTemplate: setter?.rowTemplate ?? {},
      changed: normalized.changed,
    };
  }, [documentValues, parentProps, propMeta.default, propsMeta, setter, setterType, value]);

  useEffect(() => {
    if (!objectListState?.changed || readOnly) {
      lastObjectListResetSignature.current = undefined;
      return;
    }
    const resetSignature = formatValue(objectListState.rows, '');
    if (lastObjectListResetSignature.current === resetSignature) {
      return;
    }
    lastObjectListResetSignature.current = resetSignature;
    onCommit(objectListState.rows);
  }, [objectListState, onCommit, readOnly]);

  if (setterType === 'typedValue') {
    return (
      <TypedValueField
        label={label}
        propKey={propKey}
        propMeta={propMeta}
        value={value}
        schema={schema}
        pluginContext={pluginContext}
        variableOptions={variableOptions}
        canReset={canReset}
        onReset={onReset}
        onCommit={onCommit}
      />
    );
  }

  if (setterType === 'file') {
    return (
      <FileResourceField
        label={label}
        propKey={propKey}
        propMeta={propMeta}
        value={value}
        pluginContext={pluginContext}
        variableOptions={variableOptions}
        canReset={canReset}
        onReset={onReset}
        onCommit={onCommit}
      />
    );
  }

  if (setterType === 'variable' || setterType === 'leftValue') {
    return (
      <PropertyField
        label={label}
        propKey={propKey}
        value={variableValue}
        schema={schema}
        controlType="input"
        isExpression={Boolean(propMeta.allowExpression)}
        readOnly={readOnly}
        {...(setter ? { setterConfig: setter } : {})}
        propValues={parentProps}
        canReset={Boolean(canReset)}
        {...(onReset ? { onReset } : {})}
        {...(description ? { description } : {})}
        {...(required ? { required } : {})}
        onChange={(next) =>
          onCommit({
            __type__: setterType,
            value: typeof next === 'string' ? next : String(next ?? ''),
          })
        }
        onCommit={(next) =>
          onCommit({
            __type__: setterType,
            value: typeof next === 'string' ? next : String(next ?? ''),
          })
        }
      />
    );
  }

  if (setterType === 'stringList') {
    const items = normalizeStringArray(value ?? propMeta.default);
    return (
      <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase text-text-secondary">{label}</span>
          <div className="flex items-center gap-2">
            {canReset ? (
              <button
                type="button"
                aria-label={setterText('ui.resetLabel', { label: label })}
                onClick={onReset}
                className="rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
              >
                {setterText('ui.reset')}
              </button>
            ) : null}
            {!readOnly ? (
              <button
                type="button"
                onClick={() => onCommit([...items, ''])}
                className="text-[11px] text-primary hover:text-blue-300"
              >
                {setterText('ui.add')}
              </button>
            ) : null}
          </div>
        </div>
        {items.length === 0 ? (
          <div className="text-[11px] text-text-secondary">{setterText('ui.noItems')}</div>
        ) : null}
        {items.map((item, index) => (
          <div key={buildStructuredFieldId(label, index)} className="flex items-center gap-2">
            <input
              aria-label={buildStructuredFieldId(label, index)}
              className="flex-1 bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px]"
              value={item}
              disabled={readOnly}
              onChange={(event) => {
                const nextItems = items.map((entry, itemIndex) =>
                  itemIndex === index ? event.target.value : entry,
                );
                onCommit(nextItems);
              }}
            />
            {!readOnly ? (
              <button
                type="button"
                aria-label={setterText('ui.deleteLabel', { label: label, index: index + 1 })}
                className="text-[11px] text-red-400 hover:text-red-300"
                onClick={() => onCommit(items.filter((_, itemIndex) => itemIndex !== index))}
              >
                {setterText('ui.delete')}
              </button>
            ) : null}
          </div>
        ))}
        {description ? <div className="text-[11px] text-text-secondary">{description}</div> : null}
      </div>
    );
  }

  if (setterType === 'mapTable') {
    return (
      <MapTableField
        label={label}
        propKey={propKey}
        propMeta={propMeta}
        value={value}
        schema={schema}
        variableOptions={variableOptions}
        canReset={canReset}
        onReset={onReset}
        onCommit={onCommit}
      />
    );
  }

  if (setterType === 'object' && setter?.layout === 'compactObject') {
    return (
      <CompactObjectField
        label={label}
        heading={propKey.toUpperCase()}
        value={value}
        propMeta={propMeta}
        columns={setter.columns ?? []}
        schema={schema}
        parentProps={parentProps}
        propsMeta={propsMeta}
        {...(documentValues ? { documentValues } : {})}
        readOnly={readOnly}
        canReset={Boolean(canReset)}
        toggleable={setter.toggleable === true}
        toggleDefaultValue={setter.toggleDefaultValue}
        toggleOffValue={setter.toggleOffValue}
        hasToggleOffValue={Object.prototype.hasOwnProperty.call(setter, 'toggleOffValue')}
        inlineAdvanced={setter.inlineAdvanced === true}
        hideToggleControl={hideCompactObjectToggle}
        unwrapWrapper={unwrapCompactObjectWrapper}
        {...(description ? { description } : {})}
        {...(onReset ? { onReset } : {})}
        onChange={onCommit}
      />
    );
  }

  if (setterType === 'objectList' && setter?.layout === 'compactList') {
    const rows = objectListState?.rows ?? [];
    const columns = objectListState?.columns ?? [];
    const rowTemplate = objectListState?.rowTemplate ?? {};
    return (
      <CompactObjectListField
        label={label}
        rows={rows}
        columns={columns}
        rowTemplate={rowTemplate}
        readOnly={readOnly}
        sortable={setter.sortable ?? true}
        confirmDelete={setter.confirmDelete ?? true}
        unwrapWrapper={unwrapCompactObjectWrapper}
        {...(setter.addLabel ? { addLabel: setter.addLabel } : {})}
        {...(setter.emptyLabel ? { emptyLabel: setter.emptyLabel } : {})}
        {...(setter.rowTitleKey ? { rowTitleKey: setter.rowTitleKey } : {})}
        {...(setter.rowKeyField ? { rowKeyField: setter.rowKeyField } : {})}
        testIdPrefix={`compact-list-${propKey}`}
        onChange={onCommit}
      />
    );
  }

  if (setterType === 'keyValueList' || setterType === 'objectList') {
    const rows = objectListState?.rows ?? [];
    const columns = objectListState?.columns ?? [];
    const rowTemplate = objectListState?.rowTemplate ?? {};
    const rowMeta = buildRowMeta(columns);
    return (
      <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase text-text-secondary">{label}</span>
          <div className="flex items-center gap-2">
            {canReset ? (
              <button
                type="button"
                aria-label={setterText('ui.resetLabel', { label: label })}
                onClick={onReset}
                className="rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
              >
                {setterText('ui.reset')}
              </button>
            ) : null}
            {!readOnly ? (
              <button
                type="button"
                onClick={() => onCommit([...rows, { ...rowTemplate }])}
                className="text-[11px] text-primary hover:text-blue-300"
              >
                {setterText('ui.add')}
              </button>
            ) : null}
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="text-[11px] text-text-secondary">{setterText('ui.noRows')}</div>
        ) : null}
        {rows.map((row, rowIndex) => (
          <div
            key={buildStructuredFieldId(label, rowIndex)}
            className="rounded border border-border-ide p-2 bg-bg-sidebar flex flex-col gap-2"
          >
            {columns
              .filter((column) =>
                isContractPropVisible(column.prop, {
                  props: parentProps,
                  propsMeta,
                  row,
                  rowMeta,
                  defaultScope: 'row',
                  ...(documentValues ? { document: documentValues } : {}),
                }),
              )
              .map((column) => {
                const columnValue = row[column.key] ?? column.prop.default;
                const columnControlType = resolvePropControlType(column.prop, columnValue);
                const rawColumnValue = formatValue(columnValue, column.prop.default);
                const columnSetterConfig = normalizeSetterConfig(column.prop);
                const columnVisibilityContext: ContractPropVisibilityContext = {
                  props: parentProps,
                  propsMeta,
                  row,
                  rowMeta,
                  defaultScope: 'row',
                  ...(documentValues ? { document: documentValues } : {}),
                };
                const commitRowValue = (next: unknown) => {
                  const nextRows = rows.map((currentRow, currentIndex) => {
                    if (currentIndex !== rowIndex) {
                      return currentRow;
                    }
                    return {
                      ...currentRow,
                      [column.key]: parseValueByContractType(next, column.prop),
                    };
                  });
                  onCommit(nextRows);
                };
                return (
                  <PropertyField
                    key={column.key}
                    label={column.label ?? column.key}
                    propKey={buildStructuredFieldId(label, rowIndex, column.key)}
                    value={
                      columnControlType === 'checkbox'
                        ? Boolean(columnValue)
                        : columnControlType === 'select'
                          ? (columnValue ?? column.prop.default ?? '')
                          : columnControlType === 'enumList'
                            ? (columnValue ?? column.prop.default ?? [])
                            : rawColumnValue
                    }
                    schema={schema}
                    controlType={columnControlType}
                    isExpression={shouldUseExpressionEditor(column.prop, columnValue)}
                    {...(columnSetterConfig ? { setterConfig: columnSetterConfig } : {})}
                    enumVisibilityContext={columnVisibilityContext}
                    propValues={row}
                    readOnly={readOnly || Boolean(columnSetterConfig?.readOnly)}
                    {...(column.prop.description ? { description: column.prop.description } : {})}
                    {...(column.prop.required ? { required: true } : {})}
                    options={column.prop.enum}
                    onChange={(next) => {
                      if (
                        columnControlType === 'checkbox' ||
                        columnControlType === 'select' ||
                        columnControlType === 'enumList'
                      ) {
                        return;
                      }
                      commitRowValue(next);
                    }}
                    onCommit={commitRowValue}
                  />
                );
              })}
            {!readOnly ? (
              <button
                type="button"
                aria-label={setterText('ui.deleteLabel', { label: label, index: rowIndex + 1 })}
                className="self-end text-[11px] text-red-400 hover:text-red-300"
                onClick={() =>
                  onCommit(rows.filter((_, currentIndex) => currentIndex !== rowIndex))
                }
              >
                {setterText('ui.delete')}
              </button>
            ) : null}
          </div>
        ))}
        {description ? <div className="text-[11px] text-text-secondary">{description}</div> : null}
      </div>
    );
  }

  return (
    <PropertyField
      label={label}
      propKey={propKey}
      value={variableValue}
      schema={schema}
      controlType={resolvePropControlType(propMeta, value)}
      isExpression={shouldUseExpressionEditor(propMeta, value)}
      {...(setter ? { setterConfig: setter } : {})}
      propValues={parentProps}
      readOnly={readOnly}
      canReset={Boolean(canReset)}
      {...(onReset ? { onReset } : {})}
      {...(description ? { description } : {})}
      {...(required ? { required } : {})}
      onCommit={(next) => onCommit(next)}
    />
  );
}

function FormItemRulesField({
  rulesValue,
  onChange,
}: {
  rulesValue: unknown;
  onChange: (nextRules: RuleObject[]) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const required = hasRequiredRule(rulesValue);
  const [messageDraft, setMessageDraft] = useState('');

  useEffect(() => {
    setMessageDraft(getRequiredRuleMessage(rulesValue));
  }, [rulesValue]);

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="text-[10px] uppercase text-text-secondary">rules.required</div>
      <div className="flex items-center gap-2 text-[12px] text-text-primary">
        <BooleanSwitch
          ariaLabel="rules.required"
          checked={required}
          onChange={(checked) => {
            const nextRules = updateRulesRequired(rulesValue, checked, messageDraft);
            onChange(nextRules);
          }}
        />
        {t('validation.required')}
      </div>
      <input
        aria-label="rules.required.message"
        className="bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px] text-text-primary disabled:opacity-50"
        placeholder={t('validation.requiredPlaceholder')}
        value={messageDraft}
        disabled={!required}
        onChange={(event) => setMessageDraft(event.target.value)}
        onBlur={(event) => {
          if (!required) {
            return;
          }
          const nextRules = updateRulesRequiredMessage(rulesValue, event.target.value);
          onChange(nextRules);
        }}
      />
    </div>
  );
}

function getStructuredColumnLabel(column: ContractStructuredColumn): string {
  return column.label ?? column.key;
}

function normalizeObjectFields(
  columns: ContractStructuredColumn[],
  shape: Record<string, ContractProp> | undefined,
): ContractStructuredColumn[] {
  if (columns.length > 0) {
    return columns;
  }
  return Object.entries(shape ?? {}).map(([key, prop]) => ({ key, prop }));
}

function normalizeCompactObjectValue(value: unknown, fallback: unknown): Record<string, unknown> {
  if (isRecord(value)) {
    return value;
  }
  if (isRecord(fallback)) {
    return fallback;
  }
  return {};
}

function parseCompactObjectFieldValue(raw: unknown, prop: ContractProp): unknown {
  if (typeof raw === 'string' && raw.trim() === '' && prop.type !== 'string') {
    return undefined;
  }
  if (prop.type === 'any' && typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === 'true') {
      return true;
    }
    if (trimmed === 'false') {
      return false;
    }
    if (trimmed === 'null') {
      return null;
    }
    if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
      return Number(trimmed);
    }
  }
  try {
    return parseValueByContractType(raw, prop);
  } catch {
    return raw;
  }
}

function resolveCompactObjectSummary(
  column: ContractStructuredColumn,
  value: unknown,
): string | undefined {
  const summary = column.summary;
  if (!summary || value === undefined || value === null || value === '') {
    return undefined;
  }
  if (
    typeof summary === 'object' &&
    summary.hideDefault &&
    isSameValue(value, column.prop.default)
  ) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    if (value) {
      return getStructuredColumnLabel(column);
    }
    return `${getStructuredColumnLabel(column)}:false`;
  }
  const text = formatValue(value, '');
  if (!text.trim()) {
    return undefined;
  }
  const prefix = typeof summary === 'object' ? (summary.prefix ?? '') : '';
  return `${prefix}${text}`;
}

function CompactObjectField({
  label,
  heading,
  value,
  propMeta,
  columns,
  schema,
  parentProps,
  propsMeta,
  documentValues,
  readOnly = false,
  canReset = false,
  toggleable = false,
  toggleDefaultValue,
  toggleOffValue,
  hasToggleOffValue = false,
  inlineAdvanced = false,
  hideToggleControl = false,
  unwrapWrapper = false,
  description,
  onReset,
  onChange,
}: {
  label: string;
  heading?: string;
  value: unknown;
  propMeta: ContractProp;
  columns: ContractStructuredColumn[];
  schema?: PageSchema | undefined;
  parentProps: Record<string, unknown>;
  propsMeta: Record<string, ContractProp>;
  documentValues?: Record<string, unknown> | undefined;
  readOnly?: boolean;
  canReset?: boolean;
  toggleable?: boolean;
  toggleDefaultValue?: unknown;
  toggleOffValue?: unknown;
  hasToggleOffValue?: boolean;
  inlineAdvanced?: boolean;
  hideToggleControl?: boolean;
  unwrapWrapper?: boolean;
  description?: string;
  onReset?: () => void;
  onChange: (nextValue: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [fieldDrafts, setFieldDrafts] = useState<Record<string, string>>({});
  const allFields = normalizeObjectFields(columns, propMeta.shape);
  const enabled =
    !toggleable ||
    (value !== undefined && !(hasToggleOffValue && isSameValue(value, toggleOffValue)));
  const headingText = heading ?? label;
  const actualObjectValue = isRecord(value) ? value : {};
  const objectValue = normalizeCompactObjectValue(value, propMeta.default);
  const rowMeta = buildRowMeta(allFields);
  const fieldVisibilityContext: ContractPropVisibilityContext = {
    props: parentProps,
    propsMeta,
    row: objectValue,
    rowMeta,
    defaultScope: 'row',
    ...(documentValues ? { document: documentValues } : {}),
  };
  const fields = allFields.filter((field) =>
    isContractPropVisible(field.prop, fieldVisibilityContext),
  );
  const primaryFields = fields.filter((field) => field.placement !== 'advanced');
  const advancedFields = fields.filter((field) => field.placement === 'advanced');
  const advancedSummaries = advancedFields
    .map((field) => resolveCompactObjectSummary(field, objectValue[field.key]))
    .filter((summary): summary is string => Boolean(summary));
  const lastHiddenResetSignature = useRef<string | undefined>(undefined);
  const showHeader =
    !unwrapWrapper || Boolean(canReset && onReset) || (toggleable && !hideToggleControl);

  useEffect(() => {
    setFieldDrafts({});
  }, [value]);

  useEffect(() => {
    if (!enabled || readOnly) {
      lastHiddenResetSignature.current = undefined;
      return;
    }
    const normalized = normalizeObjectForHiddenFieldResets(
      actualObjectValue,
      allFields,
      parentProps,
      propsMeta,
      documentValues,
    );
    if (!normalized.changed) {
      lastHiddenResetSignature.current = undefined;
      return;
    }
    const resetSignature = formatValue(normalized.value, '');
    if (lastHiddenResetSignature.current === resetSignature) {
      return;
    }
    lastHiddenResetSignature.current = resetSignature;
    onChange(normalized.value);
  }, [
    actualObjectValue,
    allFields,
    documentValues,
    enabled,
    onChange,
    parentProps,
    propsMeta,
    readOnly,
  ]);

  const commitFieldValue = (field: ContractStructuredColumn, raw: unknown) => {
    const parsed = parseCompactObjectFieldValue(raw, field.prop);
    const hasCurrentValue = Object.prototype.hasOwnProperty.call(objectValue, field.key);
    const currentValue = objectValue[field.key];
    if (
      (parsed === undefined && !hasCurrentValue) ||
      (parsed !== undefined && isSameValue(parsed, currentValue))
    ) {
      return;
    }
    const next = { ...objectValue };
    if (parsed === undefined) {
      delete next[field.key];
    } else {
      next[field.key] = parsed;
    }
    onChange(next);
  };

  const setFieldDraftValue = (fieldKey: string, nextValue: string) => {
    setFieldDrafts((current) =>
      current[fieldKey] === nextValue ? current : { ...current, [fieldKey]: nextValue },
    );
  };

  const clearFieldDraftValue = (fieldKey: string) => {
    setFieldDrafts((current) => {
      if (!(fieldKey in current)) {
        return current;
      }
      const next = { ...current };
      delete next[fieldKey];
      return next;
    });
  };

  const commitFieldDraftValue = (field: ContractStructuredColumn, rawValue: string) => {
    commitFieldValue(field, rawValue);
    clearFieldDraftValue(field.key);
  };

  const renderFieldControl = (field: ContractStructuredColumn) => {
    const fieldValue = objectValue[field.key] ?? field.prop.default;
    const controlType = resolvePropControlType(field.prop, fieldValue);
    const fieldSetterConfig = normalizeSetterConfig(field.prop);
    const fieldLabel = getStructuredColumnLabel(field);
    const ariaLabel = `${label} ${fieldLabel}`;
    const displayValue =
      typeof fieldValue === 'boolean' ? String(fieldValue) : formatValue(fieldValue, '');
    const isExpression = shouldUseExpressionEditor(field.prop, fieldValue);
    const draftValue = fieldDrafts[field.key] ?? displayValue;

    if (controlType === 'checkbox') {
      return (
        <BooleanSwitch
          ariaLabel={ariaLabel}
          checked={Boolean(fieldValue)}
          disabled={readOnly}
          onChange={(checked) => commitFieldValue(field, checked)}
        />
      );
    }

    if (controlType === 'select') {
      const options = normalizeStaticSelectOptions(
        t,
        field.key,
        field.prop.enum,
        fieldVisibilityContext,
        (item) => String(item),
        false,
      );
      const selectedOption = options.find((option) =>
        areEnumValuesEqual(option.rawValue, fieldValue),
      );
      const hideDefaultOption = fieldSetterConfig?.hideDefaultOption === true;
      const canUseSegmented =
        options.length > 0 &&
        options.length <= 4 &&
        options.every((option) => option.label.length <= 8 && !option.groupLabel);
      if (canUseSegmented) {
        const isDefaultSelected =
          !hideDefaultOption && selectedOption === undefined && fieldValue === undefined;
        return (
          <div
            role="radiogroup"
            aria-label={ariaLabel}
            className="flex h-6 min-w-0 rounded border border-border-ide bg-bg-canvas p-0.5"
          >
            {!hideDefaultOption ? (
              <button
                type="button"
                role="radio"
                aria-checked={isDefaultSelected}
                disabled={readOnly}
                className={`min-w-0 flex-1 rounded px-1.5 text-[10.5px] leading-4 transition-colors ${
                  isDefaultSelected
                    ? 'bg-primary text-white'
                    : 'text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary'
                } disabled:cursor-not-allowed disabled:opacity-60`}
                onClick={() => commitFieldValue(field, undefined)}
              >
                {t('compactObject.defaultOption')}
              </button>
            ) : null}
            {options.map((option) => {
              const selected = areEnumValuesEqual(option.rawValue, fieldValue);
              return (
                <button
                  key={option.domValue}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={readOnly || option.disabled}
                  className={`min-w-0 flex-1 truncate rounded px-1.5 text-[10.5px] leading-4 transition-colors ${
                    selected
                      ? 'bg-primary text-white'
                      : 'text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                  onClick={() => commitFieldValue(field, option.rawValue)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        );
      }
      return (
        <select
          aria-label={ariaLabel}
          value={selectedOption?.domValue ?? ''}
          disabled={readOnly}
          onChange={(event) => {
            const selected =
              options.find((option) => option.domValue === event.target.value) ??
              options.find((option) => String(option.rawValue) === event.target.value);
            commitFieldValue(
              field,
              selected?.rawValue ?? (event.target.value === '' ? undefined : event.target.value),
            );
          }}
          className={`${SETTER_SELECT_CONTROL_CLASS} w-full min-w-0 border-border-ide focus:border-primary/50 focus:ring-primary/20`}
        >
          {!hideDefaultOption ? <option value="">{t('compactObject.defaultOption')}</option> : null}
          {options.map((option) => (
            <option key={option.domValue} value={option.domValue} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    if (controlType === 'enumList') {
      const options = normalizeStaticSelectOptions(
        t,
        field.key,
        field.prop.enum,
        fieldVisibilityContext,
        (item) => String(item),
        false,
      );
      const selectedValues = Array.isArray(fieldValue)
        ? fieldValue.filter((item): item is EnumPrimitiveValue => isEnumPrimitiveValue(item))
        : [];
      const selectionMode = resolveEnumListSelectionMode(field.prop);
      const displayOptions = [...options];
      selectedValues.forEach((item) => {
        if (!displayOptions.some((option) => areEnumValuesEqual(option.rawValue, item))) {
          displayOptions.push({
            domValue: String(item),
            rawValue: item,
            label: String(item),
          });
        }
      });
      const groupedOptions = new Map<string, SelectOption[]>();
      const ungroupedOptions: SelectOption[] = [];
      displayOptions.forEach((option) => {
        if (!option.groupLabel) {
          ungroupedOptions.push(option);
          return;
        }
        const current = groupedOptions.get(option.groupLabel) ?? [];
        current.push(option);
        groupedOptions.set(option.groupLabel, current);
      });
      const hasGroupedOptions = groupedOptions.size > 0;
      const renderEnumListOption = (option: SelectOption) => {
        const checked = selectedValues.some((item) => areEnumValuesEqual(item, option.rawValue));
        const optionLabel = option.groupLabel
          ? `${option.groupLabel} ${option.label}`
          : option.label;
        return (
          <label
            key={option.domValue}
            className={`inline-flex h-[20px] items-center gap-1 rounded border px-1.5 text-[10.5px] leading-none ${
              checked
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border-ide bg-bg-sidebar text-text-secondary'
            } ${readOnly || option.disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-primary/30 hover:text-text-primary'}`}
          >
            <input
              aria-label={`${ariaLabel} ${optionLabel}`}
              type="checkbox"
              checked={checked}
              disabled={readOnly || option.disabled}
              onChange={(event) => {
                const next = resolveEnumListNextValues(
                  selectedValues,
                  option,
                  event.target.checked,
                  displayOptions,
                  selectionMode,
                );
                commitFieldValue(field, next);
              }}
              className="size-3 accent-primary"
            />
            <span>{option.label}</span>
          </label>
        );
      };

      return (
        <div
          role="group"
          aria-label={ariaLabel}
          className={`min-h-6 w-full min-w-0 rounded border border-border-ide bg-bg-canvas px-1 py-0.5 ${
            hasGroupedOptions ? 'flex flex-col gap-1' : 'flex flex-wrap items-center gap-1'
          }`}
        >
          {displayOptions.length === 0 ? (
            <span className="text-[11px] text-text-secondary">{t('empty.commandEnumOptions')}</span>
          ) : null}
          {hasGroupedOptions
            ? Array.from(groupedOptions.entries()).map(([groupLabel, groupOptions]) => (
                <div key={groupLabel} className="grid grid-cols-[36px_1fr] items-center gap-1">
                  <span className="text-[10px] text-text-secondary">{groupLabel}</span>
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    {groupOptions.map(renderEnumListOption)}
                  </div>
                </div>
              ))
            : displayOptions.map(renderEnumListOption)}
          {hasGroupedOptions && ungroupedOptions.length > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              {ungroupedOptions.map(renderEnumListOption)}
            </div>
          ) : null}
        </div>
      );
    }

    if (controlType === 'code') {
      return (
        <CodeDialogField
          ariaLabel={ariaLabel}
          value={displayValue}
          language={resolveCodeLanguage(fieldSetterConfig, objectValue)}
          title={setterText('ui.editFields', { label, fieldLabel })}
          placeholder={fieldSetterConfig?.placeholder ?? field.prop.description ?? fieldLabel}
          readOnly={readOnly || Boolean(fieldSetterConfig?.readOnly)}
          controlClassName="border-border-ide focus:border-primary/50 focus:ring-primary/20"
          onCommit={(next) => commitFieldValue(field, next)}
        />
      );
    }

    if (controlType === 'textarea' && isExpression) {
      return (
        <ExpressionInput
          value={draftValue}
          ariaLabel={ariaLabel}
          schema={schema}
          singleLine={false}
          disabled={readOnly}
          onChange={(text) => setFieldDraftValue(field.key, text)}
          onBlur={() => commitFieldDraftValue(field, fieldDrafts[field.key] ?? displayValue)}
          className="min-h-[52px] w-full min-w-0"
        />
      );
    }

    if (controlType === 'textarea') {
      return (
        <textarea
          aria-label={ariaLabel}
          value={draftValue}
          readOnly={readOnly}
          onChange={(event) => setFieldDraftValue(field.key, event.target.value)}
          onBlur={(event) => commitFieldDraftValue(field, event.target.value)}
          className="min-h-[52px] w-full min-w-0 rounded border border-border-ide bg-bg-canvas px-1.5 py-1 text-[11px] font-mono leading-4 text-text-primary focus:border-primary/50 focus:outline-none focus:ring-1 focus:ring-primary/20"
        />
      );
    }

    if (controlType === 'input' && isExpression) {
      return (
        <ExpressionInput
          value={draftValue}
          ariaLabel={ariaLabel}
          schema={schema}
          singleLine={true}
          disabled={readOnly}
          onChange={(text) => setFieldDraftValue(field.key, text)}
          onBlur={() => commitFieldDraftValue(field, fieldDrafts[field.key] ?? displayValue)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitFieldDraftValue(field, fieldDrafts[field.key] ?? displayValue);
            }
          }}
          className={`w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS}`}
        />
      );
    }

    return (
      <input
        aria-label={ariaLabel}
        type={controlType === 'number' ? 'number' : 'text'}
        value={draftValue}
        readOnly={readOnly}
        onChange={(event) => setFieldDraftValue(field.key, event.target.value)}
        onBlur={(event) => commitFieldDraftValue(field, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commitFieldDraftValue(field, event.currentTarget.value);
          }
        }}
        className={`${SETTER_TEXT_CONTROL_CLASS} w-full min-w-0 border-border-ide focus:border-primary/50 focus:ring-primary/20`}
      />
    );
  };

  const renderField = (field: ContractStructuredColumn) => {
    const fieldValue = objectValue[field.key] ?? field.prop.default;
    const controlType = resolvePropControlType(field.prop, fieldValue);
    const wide = controlType === 'enumList' || controlType === 'textarea' || controlType === 'code';
    return (
      <label key={field.key} className={`flex min-w-0 flex-col gap-1 ${wide ? 'col-span-2' : ''}`}>
        <span
          title={field.key}
          className="flex min-w-0 items-center gap-1 text-[10px] leading-3 text-text-secondary"
        >
          <span className="truncate">{getStructuredColumnLabel(field)}</span>
          {field.prop.description ? (
            <SetterHelpTooltip propName={field.key} description={field.prop.description} />
          ) : null}
        </span>
        {renderFieldControl(field)}
      </label>
    );
  };

  return (
    <div
      className={
        unwrapWrapper
          ? 'flex flex-col gap-1.5'
          : 'flex flex-col gap-1.5 rounded border border-border-ide bg-bg-canvas p-1.5'
      }
    >
      {showHeader ? (
        <div className="flex items-center justify-between gap-2 px-0.5">
          <span
            title={headingText}
            className="flex min-w-0 items-center gap-1 text-[9.5px] uppercase text-text-secondary"
          >
            <span className="min-w-0 truncate">{headingText}</span>
            {description ? (
              <SetterHelpTooltip
                propName={label}
                description={t(`propDescriptions.${label}`, description)}
              />
            ) : null}
          </span>
          <div className="flex items-center gap-1.5">
            {canReset && onReset ? (
              <button
                type="button"
                aria-label={setterText('ui.resetLabel', { label: label })}
                onClick={onReset}
                className="rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:bg-bg-activity-bar hover:text-text-primary"
              >
                {t('common.reset')}
              </button>
            ) : null}
            {toggleable && !hideToggleControl ? (
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={t('compactObject.toggleAriaLabel', { item: label })}
                title={enabled ? t('compactObject.disable') : t('compactObject.enable')}
                disabled={readOnly}
                className={`inline-flex h-[18px] items-center gap-1 rounded border px-1.5 text-[9.5px] leading-none transition-colors ${
                  enabled
                    ? 'border-primary/30 bg-primary/[0.08] text-primary hover:border-primary/45 hover:bg-primary/[0.12]'
                    : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
                } disabled:cursor-not-allowed disabled:opacity-60`}
                onClick={() => {
                  if (enabled) {
                    setAdvancedOpen(false);
                    onChange(hasToggleOffValue ? toggleOffValue : undefined);
                    return;
                  }
                  onChange(toggleDefaultValue ?? propMeta.default ?? {});
                }}
              >
                <span
                  className={`size-1.5 rounded-full ${enabled ? 'bg-primary' : 'bg-text-secondary/40'}`}
                />
                <span>{enabled ? t('compactObject.enabled') : t('compactObject.disabled')}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {enabled ? (
        <div className="grid grid-cols-2 gap-1.5">{primaryFields.map(renderField)}</div>
      ) : null}
      {enabled && advancedFields.length > 0 && !inlineAdvanced ? (
        <button
          type="button"
          aria-label={
            advancedOpen
              ? t('compactObject.collapseAdvancedAriaLabel', { item: label })
              : t('compactObject.expandAdvancedAriaLabel', { item: label })
          }
          className={`flex h-[22px] min-w-0 items-center justify-between gap-1 rounded border px-1.5 text-[10.5px] leading-[14px] ${
            advancedOpen
              ? 'border-primary/40 bg-primary/10 text-primary'
              : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
          }`}
          onClick={() => setAdvancedOpen((current) => !current)}
        >
          <span className="flex min-w-0 items-center gap-1 overflow-hidden">
            {advancedSummaries.length > 0 ? (
              advancedSummaries.slice(0, 3).map((summary) => (
                <span
                  key={summary}
                  className="max-w-[72px] truncate rounded bg-text-primary/[0.06] px-1 text-text-secondary"
                  title={summary}
                >
                  {summary}
                </span>
              ))
            ) : (
              <span>{t('compactObject.advanced')}</span>
            )}
          </span>
          <ChevronDown
            size={12}
            className={`shrink-0 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
          />
        </button>
      ) : null}
      {enabled && advancedFields.length > 0 && inlineAdvanced ? (
        <div className="grid grid-cols-2 gap-1.5">{advancedFields.map(renderField)}</div>
      ) : null}
      {enabled && advancedOpen && !inlineAdvanced ? (
        <div className="grid grid-cols-2 gap-1.5 rounded border border-border-ide/70 bg-bg-sidebar p-1.5">
          {advancedFields.map(renderField)}
        </div>
      ) : null}
    </div>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isVariableCategory(value: unknown): value is VariableCategory {
  return (
    value === 'state' ||
    value === 'params' ||
    value === 'computed' ||
    value === 'methods' ||
    value === 'ds' ||
    value === 'gateway' ||
    value === 'page'
  );
}

function normalizeFileVariableOptions(
  options: readonly unknown[],
  defaultCategory: VariableCategory,
): VariableOption[] {
  return options.flatMap((option) => {
    if (!isRecord(option)) {
      return [];
    }
    const rawValue = getFileOptionRuntimeId(option);
    if (!rawValue) {
      return [];
    }
    const category = isVariableCategory(option.category) ? option.category : defaultCategory;
    const path = `${category}.${rawValue}`;
    const normalized: VariableOption = {
      label: String(option.label ?? option.name ?? rawValue),
      meta: { nodeId: option.rawValue, remoteId: option.remoteId },
      path,
      rawValue,
      category,
      status: option.status === 'missing' ? 'missing' : 'available',
    };
    if (typeof option.typeHint === 'string') {
      normalized.typeHint = option.typeHint;
    }
    return [normalized];
  });
}

function parseWidthValue(raw: string): number | string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const numeric = Number(trimmed);
  if (!Number.isNaN(numeric) && trimmed === String(numeric)) {
    return numeric;
  }
  return trimmed;
}

function toEditableColumn(column: ColumnSchema): ColumnSchema {
  return isRecord(column) ? { ...column } : {};
}

function getColumnFieldValue(column: ColumnSchema): string {
  if (typeof column.dataIndex === 'string' && column.dataIndex.length > 0) {
    return column.dataIndex;
  }
  return typeof column.key === 'string' ? column.key : '';
}

function updateColumnFieldValue(column: ColumnSchema, rawValue: string): ColumnSchema {
  const next = toEditableColumn(column);
  const fieldValue = rawValue.trim();
  if (!fieldValue) {
    delete next.dataIndex;
    delete next.key;
    return next;
  }

  const hasDataIndex = typeof next.dataIndex === 'string' && next.dataIndex.length > 0;
  const hasKeyOnly = !hasDataIndex && typeof next.key === 'string' && next.key.length > 0;
  if (hasKeyOnly) {
    next.key = fieldValue;
    delete next.dataIndex;
    return next;
  }

  next.dataIndex = fieldValue;
  delete next.key;
  return next;
}

function toTableCompactRow(column: ColumnSchema): CompactObjectListRow {
  const editable = toEditableColumn(column);
  return {
    ...editable,
    field: getColumnFieldValue(editable),
  };
}

function toTableColumn(row: CompactObjectListRow): ColumnSchema {
  const { field, ...rest } = row;
  return updateColumnFieldValue(
    rest as ColumnSchema,
    typeof field === 'string' ? field : String(field ?? ''),
  );
}

function isDescriptionsItemNode(value: unknown): value is SchemaNode {
  return (
    isRecord(value) &&
    value.component === DESCRIPTIONS_ITEM_COMPONENT &&
    (value.props === undefined || isRecord(value.props))
  );
}

function getDescriptionsItemChildren(node: SchemaNode): SchemaNode[] {
  if (!Array.isArray(node.children)) {
    return [];
  }
  return node.children.filter(isDescriptionsItemNode);
}

function stripExpressionBraces(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const trimmed = value.trim();
  if (!isExpressionLiteral(trimmed)) {
    return undefined;
  }
  return trimmed.slice(2, -2).trim();
}

function getDescriptionsDataSourcePath(dataSource: unknown): string | undefined {
  const expression = stripExpressionBraces(dataSource);
  if (expression) {
    return expression;
  }
  if (typeof dataSource === 'string') {
    return dataSource.trim() || undefined;
  }
  return undefined;
}

function formatDescriptionsItemName(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number') {
    const text = String(value).trim();
    return text || undefined;
  }
  if (Array.isArray(value)) {
    const segments = value
      .filter((segment) => typeof segment === 'string' || typeof segment === 'number')
      .map((segment) => String(segment).trim())
      .filter(Boolean);
    return segments.length > 0 ? segments.join('.') : undefined;
  }
  return undefined;
}

function extractDescriptionsFieldFromChildren(
  children: unknown,
  dataSource: unknown,
): string | undefined {
  const sourcePath = getDescriptionsDataSourcePath(dataSource);
  const expression = stripExpressionBraces(children);
  if (!sourcePath || !expression) {
    return undefined;
  }
  if (expression.startsWith(`${sourcePath}.`)) {
    const field = expression.slice(sourcePath.length + 1).trim();
    return field || undefined;
  }
  if (expression.startsWith(`${sourcePath}[`) && expression.endsWith(']')) {
    const bracketContent = expression.slice(sourcePath.length + 1, -1).trim();
    try {
      const parsed = JSON.parse(bracketContent) as unknown;
      return typeof parsed === 'string' && parsed.length > 0 ? parsed : undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function createDescriptionsItemId(parentId: string | undefined, rows: CompactObjectListRow[]) {
  const prefix = parentId ? `${parentId}-item` : 'descriptions-item';
  const existingIds = new Set(
    rows
      .map((row) => row[DESCRIPTIONS_ITEM_ROW_ID_KEY])
      .filter((value): value is string => typeof value === 'string' && value.length > 0),
  );
  let index = rows.length + 1;
  let candidate = `${prefix}-${index}`;
  while (existingIds.has(candidate)) {
    index += 1;
    candidate = `${prefix}-${index}`;
  }
  return candidate;
}

function toDescriptionsItemRow(node: SchemaNode, dataSource: unknown): CompactObjectListRow {
  const props = isRecord(node.props) ? node.props : {};
  const fieldFromName = formatDescriptionsItemName(props.name);
  const fieldFromChildren = extractDescriptionsFieldFromChildren(node.children, dataSource);
  return {
    [DESCRIPTIONS_ITEM_ROW_ID_KEY]: node.id,
    label: props.label ?? '',
    field: fieldFromName ?? fieldFromChildren ?? '',
    span: props.span ?? 1,
    children: fieldFromChildren && !fieldFromName ? '' : (node.children ?? ''),
    labelStyle: props.labelStyle,
    contentStyle: props.contentStyle,
  };
}

function toDescriptionsItemNode(
  row: CompactObjectListRow,
  index: number,
  dataSource: unknown,
  usedIds: Set<string>,
): SchemaNode {
  const rawId = row[DESCRIPTIONS_ITEM_ROW_ID_KEY];
  let id =
    typeof rawId === 'string' && rawId.trim() ? rawId.trim() : `descriptions-item-${index + 1}`;
  while (usedIds.has(id)) {
    id = `${id}-${index + 1}`;
  }
  usedIds.add(id);

  const props: Record<string, unknown> = {};
  if (row.label !== undefined && row.label !== '') {
    props.label = row.label;
  }
  if (row.span !== undefined && row.span !== '') {
    props.span = row.span;
  }
  const field = typeof row.field === 'string' ? row.field.trim() : String(row.field ?? '').trim();
  if (field) {
    props.name = field;
  }
  if (!isEmptyConfigurationValue(row.labelStyle)) {
    props.labelStyle = row.labelStyle;
  }
  if (!isEmptyConfigurationValue(row.contentStyle)) {
    props.contentStyle = row.contentStyle;
  }

  const itemNode: SchemaNode = {
    id,
    component: DESCRIPTIONS_ITEM_COMPONENT,
  };
  if (Object.keys(props).length > 0) {
    itemNode.props = props as NonNullable<SchemaNode['props']>;
  }
  if (row.children !== undefined && row.children !== '') {
    itemNode.children = row.children as NonNullable<SchemaNode['children']>;
  }
  return itemNode;
}

function toDescriptionsChildren(
  sourceChildren: unknown,
  rows: CompactObjectListRow[],
  dataSource: unknown,
): SchemaNode[] {
  const usedIds = new Set<string>();
  const items = rows.map((row, index) => toDescriptionsItemNode(row, index, dataSource, usedIds));
  const unmanagedChildren = Array.isArray(sourceChildren)
    ? sourceChildren.filter((child) => !isDescriptionsItemNode(child))
    : [];
  return [...items, ...unmanagedChildren];
}

function rebaseDescriptionsAutoBindings(
  sourceChildren: unknown,
  previousDataSource: unknown,
): SchemaNode[] | undefined {
  if (!Array.isArray(sourceChildren)) {
    return undefined;
  }
  let changed = false;
  const nextChildren = sourceChildren.map((child) => {
    if (!isDescriptionsItemNode(child)) {
      return child;
    }
    const field = extractDescriptionsFieldFromChildren(child.children, previousDataSource);
    if (!field) {
      return child;
    }
    changed = true;
    const nextProps = {
      ...(isRecord(child.props) ? child.props : {}),
      name: field,
    };
    const restChild = { ...child };
    delete restChild.children;
    return {
      ...restChild,
      props: nextProps,
    };
  });
  return changed ? nextChildren : undefined;
}

const DEFAULT_BUTTON_ICON_NAME = 'SearchOutlined';
const DEFAULT_ICON_COLOR = '#1677ff';
type ButtonIconStyle = 'Outlined' | 'Filled' | 'TwoTone';

const BUTTON_ICON_STYLES: ButtonIconStyle[] = ['Outlined', 'Filled', 'TwoTone'];
const BUTTON_ICON_DEFAULT_NAMES: Record<ButtonIconStyle, string[]> = {
  Outlined: [
    'SearchOutlined',
    'PlusOutlined',
    'EditOutlined',
    'DeleteOutlined',
    'SaveOutlined',
    'DownloadOutlined',
    'UploadOutlined',
    'ReloadOutlined',
    'SyncOutlined',
    'SettingOutlined',
    'UserOutlined',
    'TeamOutlined',
    'LockOutlined',
    'UnlockOutlined',
    'CheckOutlined',
    'CloseOutlined',
    'ArrowLeftOutlined',
    'ArrowRightOutlined',
    'UpOutlined',
    'DownOutlined',
    'PlayCircleOutlined',
    'PauseCircleOutlined',
    'EyeOutlined',
    'ExportOutlined',
    'ImportOutlined',
    'FilterOutlined',
    'CalendarOutlined',
    'ClockCircleOutlined',
    'InfoCircleOutlined',
    'QuestionCircleOutlined',
    'ExclamationCircleOutlined',
    'CheckCircleOutlined',
    'CloseCircleOutlined',
    'WarningOutlined',
    'HomeOutlined',
    'MenuOutlined',
    'MoreOutlined',
    'CopyOutlined',
    'ShareAltOutlined',
    'HeartOutlined',
    'StarOutlined',
    'BellOutlined',
    'MailOutlined',
    'PhoneOutlined',
    'PrinterOutlined',
    'FileOutlined',
    'FolderOutlined',
    'ShoppingCartOutlined',
    'AppstoreOutlined',
    'DashboardOutlined',
    'CloudOutlined',
    'DatabaseOutlined',
    'ToolOutlined',
    'SafetyOutlined',
    'ThunderboltOutlined',
    'SmileOutlined',
    'LikeOutlined',
    'DislikeOutlined',
    'MessageOutlined',
    'NotificationOutlined',
    'EnvironmentOutlined',
  ],
  Filled: [
    'EditFilled',
    'DeleteFilled',
    'SaveFilled',
    'SettingFilled',
    'LockFilled',
    'UnlockFilled',
    'PlayCircleFilled',
    'PauseCircleFilled',
    'EyeFilled',
    'FilterFilled',
    'CalendarFilled',
    'ClockCircleFilled',
    'InfoCircleFilled',
    'QuestionCircleFilled',
    'ExclamationCircleFilled',
    'CheckCircleFilled',
    'CloseCircleFilled',
    'WarningFilled',
    'HomeFilled',
    'CopyFilled',
    'HeartFilled',
    'StarFilled',
    'BellFilled',
    'MailFilled',
    'PhoneFilled',
    'PrinterFilled',
    'FileFilled',
    'FolderFilled',
    'AppstoreFilled',
    'DashboardFilled',
    'CloudFilled',
    'DatabaseFilled',
    'ToolFilled',
    'ThunderboltFilled',
    'SmileFilled',
    'LikeFilled',
    'DislikeFilled',
    'MessageFilled',
    'NotificationFilled',
    'EnvironmentFilled',
  ],
  TwoTone: [
    'EditTwoTone',
    'DeleteTwoTone',
    'SaveTwoTone',
    'SettingTwoTone',
    'LockTwoTone',
    'UnlockTwoTone',
    'PlayCircleTwoTone',
    'PauseCircleTwoTone',
    'EyeTwoTone',
    'FilterTwoTone',
    'CalendarTwoTone',
    'ClockCircleTwoTone',
    'InfoCircleTwoTone',
    'QuestionCircleTwoTone',
    'ExclamationCircleTwoTone',
    'CheckCircleTwoTone',
    'CloseCircleTwoTone',
    'WarningTwoTone',
    'HomeTwoTone',
    'CopyTwoTone',
    'HeartTwoTone',
    'StarTwoTone',
    'BellTwoTone',
    'MailTwoTone',
    'PhoneTwoTone',
    'PrinterTwoTone',
    'FileTwoTone',
    'FolderTwoTone',
    'AppstoreTwoTone',
    'DashboardTwoTone',
    'CloudTwoTone',
    'DatabaseTwoTone',
    'ToolTwoTone',
    'ThunderboltTwoTone',
    'SmileTwoTone',
    'LikeTwoTone',
    'DislikeTwoTone',
    'MessageTwoTone',
    'NotificationTwoTone',
    'EnvironmentTwoTone',
  ],
};
const BUTTON_ICON_FALLBACK_NAMES = Array.from(
  new Set([
    ...antdIconNameOptions,
    ...BUTTON_ICON_DEFAULT_NAMES.Outlined,
    ...BUTTON_ICON_DEFAULT_NAMES.Filled,
    ...BUTTON_ICON_DEFAULT_NAMES.TwoTone,
  ]),
);
const BUTTON_ICON_SEARCH_LIMIT = 96;
const ICON_COLOR_PRESETS = [
  '#1677ff',
  '#4096ff',
  '#52c41a',
  '#faad14',
  '#ff4d4f',
  '#722ed1',
  '#13c2c2',
  '#eb2f96',
];

type AntdIconPreviewProps = {
  className?: string | undefined;
  style?: React.CSSProperties | undefined;
  spin?: boolean | undefined;
  rotate?: number | undefined;
  twoToneColor?: string | undefined;
};
type AntdIconComponentMap = Record<string, React.ComponentType<AntdIconPreviewProps>>;

let cachedAntdIconComponents: AntdIconComponentMap | undefined;
let antDesignIconComponentsPromise: Promise<AntdIconComponentMap> | undefined;

function loadAntDesignIconComponents(): Promise<AntdIconComponentMap> {
  if (cachedAntdIconComponents) {
    return Promise.resolve(cachedAntdIconComponents);
  }
  antDesignIconComponentsPromise ??= import('@ant-design/icons').then((module) => {
    cachedAntdIconComponents = module as unknown as AntdIconComponentMap;
    return cachedAntdIconComponents;
  });
  return antDesignIconComponentsPromise;
}

function useAntDesignIconComponents(enabled: boolean): AntdIconComponentMap | undefined {
  const [components, setComponents] = useState(cachedAntdIconComponents);

  useEffect(() => {
    if (!enabled || components) {
      return undefined;
    }
    let mounted = true;
    void loadAntDesignIconComponents().then((loadedComponents) => {
      if (mounted) {
        setComponents(loadedComponents);
      }
    });
    return () => {
      mounted = false;
    };
  }, [components, enabled]);

  return components;
}

function getIconColorPickerValue(value: string): string {
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : DEFAULT_ICON_COLOR;
}

function getButtonIconStyle(name: string): ButtonIconStyle {
  if (name.endsWith('Filled')) {
    return 'Filled';
  }
  if (name.endsWith('TwoTone')) {
    return 'TwoTone';
  }
  return 'Outlined';
}

function isButtonIconName(name: string): boolean {
  return BUTTON_ICON_STYLES.some((style) => name.endsWith(style));
}

function getButtonIconChoices(
  iconName: string,
  searchText: string,
  iconStyle: ButtonIconStyle,
  fullIconNames?: string[] | undefined,
): string[] {
  const lowerSearchText = searchText.trim().toLowerCase();
  const sourceNames = fullIconNames ?? BUTTON_ICON_FALLBACK_NAMES;
  if (lowerSearchText) {
    return sourceNames
      .filter(
        (option) => option.endsWith(iconStyle) && option.toLowerCase().includes(lowerSearchText),
      )
      .slice(0, BUTTON_ICON_SEARCH_LIMIT);
  }

  const defaultNames = BUTTON_ICON_DEFAULT_NAMES[iconStyle];
  const uniqueNames = new Set([
    ...(iconName.endsWith(iconStyle) ? [iconName] : []),
    ...defaultNames,
  ]);
  return Array.from(uniqueNames);
}

function AntdIconPreview({
  components,
  name,
  color,
  className,
}: {
  components?: AntdIconComponentMap | undefined;
  name: string;
  color?: string | undefined;
  className?: string | undefined;
}) {
  const IconComponent = components?.[name] ?? components?.[DEFAULT_BUTTON_ICON_NAME];
  if (!IconComponent) {
    return <Box size={16} className={className} />;
  }
  return (
    <IconComponent
      className={className}
      style={color ? { color } : undefined}
      twoToneColor={color || undefined}
    />
  );
}

function getButtonIconProps(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || !isRecord(value.props)) {
    return {};
  }
  return value.props;
}

function buildButtonIconNode(value: unknown, patch: Record<string, unknown>): SchemaNode {
  const base = isRecord(value) ? { ...value } : {};
  const currentProps = getButtonIconProps(value);
  const nextProps: Record<string, unknown> = { ...currentProps, ...patch };
  for (const [key, propValue] of Object.entries(nextProps)) {
    if (propValue === undefined || propValue === null || propValue === '') {
      delete nextProps[key];
    }
  }
  if (!nextProps.name) {
    nextProps.name = DEFAULT_BUTTON_ICON_NAME;
  }
  return {
    ...base,
    component: 'Icon',
    props: nextProps,
  } as SchemaNode;
}

function parseButtonIconRotateDraft(raw: string): number | string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = Number(trimmed);
  return Number.isNaN(parsed) ? trimmed : parsed;
}

function ButtonIconField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (nextIcon: unknown) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const enabled = isRecord(value);
  const iconProps = getButtonIconProps(value);
  const iconName =
    typeof iconProps.name === 'string' && iconProps.name.trim()
      ? iconProps.name
      : DEFAULT_BUTTON_ICON_NAME;
  const rotateValue =
    typeof iconProps.rotate === 'number' || typeof iconProps.rotate === 'string'
      ? String(iconProps.rotate)
      : '';
  const twoToneColorValue =
    typeof iconProps.twoToneColor === 'string' ? iconProps.twoToneColor : '';
  const [iconNameDraft, setIconNameDraft] = useState(iconName);
  const [iconSearch, setIconSearch] = useState('');
  const [iconStyle, setIconStyle] = useState<ButtonIconStyle>(getButtonIconStyle(iconName));
  const [rotateDraft, setRotateDraft] = useState(rotateValue);
  const [twoToneColorDraft, setTwoToneColorDraft] = useState(twoToneColorValue);
  const iconComponents = useAntDesignIconComponents(enabled);
  const fullIconNames = useMemo(
    () => (iconComponents ? Object.keys(iconComponents).filter(isButtonIconName) : undefined),
    [iconComponents],
  );
  const visibleIconOptions = useMemo(
    () => getButtonIconChoices(iconName, iconSearch, iconStyle, fullIconNames),
    [fullIconNames, iconName, iconSearch, iconStyle],
  );

  useEffect(() => {
    setIconNameDraft(iconName);
    setIconStyle(getButtonIconStyle(iconName));
    setRotateDraft(rotateValue);
    setTwoToneColorDraft(twoToneColorValue);
  }, [iconName, rotateValue, twoToneColorValue]);

  const commitIconPatch = (patch: Record<string, unknown>) => {
    onChange(
      buildButtonIconNode(value, {
        name: iconNameDraft.trim() || DEFAULT_BUTTON_ICON_NAME,
        rotate: parseButtonIconRotateDraft(rotateDraft),
        twoToneColor: twoToneColorDraft,
        ...patch,
      }),
    );
  };
  const commitIconName = (nextValue: string) => {
    const nextName = nextValue.trim() || DEFAULT_BUTTON_ICON_NAME;
    setIconNameDraft(nextName);
    setIconSearch('');
    if (nextName !== iconName) {
      commitIconPatch({ name: nextName });
    }
  };
  const commitRotateDraft = () => {
    const nextRotate = parseButtonIconRotateDraft(rotateDraft);
    if (!isSameValue(nextRotate, parseButtonIconRotateDraft(rotateValue))) {
      commitIconPatch({ rotate: nextRotate });
    }
  };
  const commitTwoToneColorDraft = () => {
    const nextColor = twoToneColorDraft.trim();
    setTwoToneColorDraft(nextColor);
    if (nextColor !== twoToneColorValue) {
      commitIconPatch({ twoToneColor: nextColor });
    }
  };
  const commitTwoToneColor = (nextColor: string) => {
    const normalizedColor = nextColor.trim();
    setTwoToneColorDraft(normalizedColor);
    commitIconPatch({ twoToneColor: normalizedColor });
  };
  const renderIconHelp = (descriptionKey: string) => (
    <SetterHelpTooltip propName={descriptionKey} description={t(`iconSetter.${descriptionKey}`)} />
  );

  return (
    <div className="flex flex-col gap-1.5 rounded border border-border-ide bg-bg-canvas p-1.5">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span
          title={label}
          className="flex min-w-0 items-center gap-1 text-[9.5px] uppercase text-text-secondary"
        >
          <span className="min-w-0 truncate">{label}</span>
          {renderIconHelp('nodeDescription')}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={t('compactObject.toggleAriaLabel', { item: label })}
          title={enabled ? t('compactObject.disable') : t('compactObject.enable')}
          className={`inline-flex h-[18px] items-center gap-1 rounded border px-1.5 text-[9.5px] leading-none transition-colors ${
            enabled
              ? 'border-primary/30 bg-primary/[0.08] text-primary hover:border-primary/45 hover:bg-primary/[0.12]'
              : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
          }`}
          onClick={() => {
            if (enabled) {
              setAdvancedOpen(false);
              onChange(undefined);
              return;
            }
            onChange({
              component: 'Icon',
              props: { name: DEFAULT_BUTTON_ICON_NAME },
            });
          }}
        >
          <span
            className={`size-1.5 rounded-full ${enabled ? 'bg-primary' : 'bg-text-secondary/40'}`}
          />
          <span>{enabled ? t('compactObject.enabled') : t('compactObject.disabled')}</span>
        </button>
      </div>

      {enabled ? (
        <>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 items-center gap-1 text-[10px] leading-3 text-text-secondary">
              <span className="truncate">{t('iconSetter.name')}</span>
              {renderIconHelp('nameDescription')}
            </div>
            <div className="flex min-w-0 flex-col gap-1 rounded border border-border-ide bg-bg-sidebar p-1.5">
              <div className="flex min-w-0 items-center gap-1.5 rounded border border-border-ide/70 bg-bg-canvas px-2 py-1">
                <span className="flex size-7 shrink-0 items-center justify-center rounded border border-primary/20 bg-primary/10 text-primary">
                  <AntdIconPreview
                    components={iconComponents}
                    name={iconNameDraft}
                    color={twoToneColorDraft || undefined}
                    className="text-[16px]"
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[9.5px] leading-3 text-text-muted">
                    {t('iconSetter.selected')}
                  </span>
                  <span className="block truncate text-[11px] leading-4 text-text-primary">
                    {iconNameDraft}
                  </span>
                </span>
              </div>
              <div className="relative min-w-0">
                <Search
                  size={12}
                  className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  aria-label={`${label} ${t('iconSetter.search')}`}
                  value={iconSearch}
                  placeholder={t('iconSetter.searchPlaceholder')}
                  onChange={(event) => setIconSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      commitIconName(iconSearch);
                    }
                  }}
                  className={`${SETTER_TEXT_CONTROL_CLASS} w-full min-w-0 border-border-ide pl-7 focus:border-primary/50 focus:ring-primary/20`}
                />
              </div>
              <div
                role="radiogroup"
                aria-label={`${label} ${t('iconSetter.style')}`}
                className="grid grid-cols-3 gap-1"
              >
                {BUTTON_ICON_STYLES.map((style) => {
                  const selected = iconStyle === style;
                  return (
                    <button
                      key={style}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={t(`iconSetter.styles.${style}`)}
                      title={t(`iconSetter.styles.${style}`)}
                      className={`h-6 rounded border px-1.5 text-[10px] leading-none transition-colors ${
                        selected
                          ? 'border-primary bg-primary text-white shadow-sm'
                          : 'border-border-ide bg-bg-canvas text-text-secondary hover:border-primary/60 hover:text-primary'
                      }`}
                      onClick={() => {
                        setIconStyle(style);
                        setIconSearch('');
                      }}
                    >
                      {t(`iconSetter.styles.${style}`)}
                    </button>
                  );
                })}
              </div>
              <div
                role="radiogroup"
                aria-label={`${label} ${t('iconSetter.name')}`}
                className="grid grid-cols-8 gap-0.5"
              >
                {visibleIconOptions.length > 0 ? (
                  visibleIconOptions.map((option) => {
                    const selected = option === iconNameDraft;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={option}
                        title={option}
                        className={`flex size-7 min-w-0 items-center justify-center rounded border transition-colors ${
                          selected
                            ? 'border-primary bg-primary text-white shadow-sm'
                            : 'border-border-ide bg-bg-canvas text-text-primary hover:border-primary/60 hover:text-primary'
                        }`}
                        onClick={() => commitIconName(option)}
                      >
                        <AntdIconPreview
                          components={iconComponents}
                          name={option}
                          color={twoToneColorDraft || undefined}
                          className="text-[15px]"
                        />
                      </button>
                    );
                  })
                ) : (
                  <span className="col-span-4 rounded border border-dashed border-border-ide px-2 py-3 text-center text-[10px] text-text-muted">
                    {t('iconSetter.empty')}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            aria-label={
              advancedOpen
                ? t('compactObject.collapseAdvancedAriaLabel', { item: label })
                : t('compactObject.expandAdvancedAriaLabel', { item: label })
            }
            className={`flex h-[22px] min-w-0 items-center justify-between gap-1 rounded border px-1.5 text-[10.5px] leading-[14px] ${
              advancedOpen
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
            }`}
            onClick={() => setAdvancedOpen((current) => !current)}
          >
            <span>{t('compactObject.advanced')}</span>
            <ChevronDown
              size={12}
              className={`shrink-0 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
            />
          </button>

          {advancedOpen ? (
            <div className="grid grid-cols-2 gap-1.5 rounded border border-border-ide/70 bg-bg-sidebar p-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <BooleanSwitch
                  ariaLabel={`${label} ${t('iconSetter.spin')}`}
                  checked={Boolean(iconProps.spin)}
                  onChange={(checked) => commitIconPatch({ spin: checked || undefined })}
                />
                <span className="flex min-w-0 items-center gap-1 text-[10px] leading-3 text-text-secondary">
                  <span className="truncate">{t('iconSetter.spin')}</span>
                  {renderIconHelp('spinDescription')}
                </span>
              </div>
              <label className="flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-1 text-[10px] leading-3 text-text-secondary">
                  <span className="truncate">{t('iconSetter.rotate')}</span>
                  {renderIconHelp('rotateDescription')}
                </span>
                <input
                  aria-label={`${label} ${t('iconSetter.rotate')}`}
                  type="number"
                  value={rotateDraft}
                  onChange={(event) => setRotateDraft(event.target.value)}
                  onBlur={commitRotateDraft}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      commitRotateDraft();
                    }
                  }}
                  className={`${SETTER_TEXT_CONTROL_CLASS} w-full min-w-0 border-border-ide focus:border-primary/50 focus:ring-primary/20`}
                />
              </label>
              <div className="col-span-2 flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-1 text-[10px] leading-3 text-text-secondary">
                  <span className="truncate">{t('iconSetter.twoToneColor')}</span>
                  {renderIconHelp('twoToneColorDescription')}
                </span>
                <div className="grid grid-cols-[34px_minmax(0,1fr)_auto] gap-1">
                  <input
                    aria-label={`${label} ${t('iconSetter.twoToneColorPicker')}`}
                    type="color"
                    value={getIconColorPickerValue(twoToneColorDraft)}
                    onChange={(event) => commitTwoToneColor(event.target.value)}
                    className="h-7 w-[34px] cursor-pointer rounded border border-border-ide bg-bg-canvas p-0.5"
                  />
                  <input
                    aria-label={`${label} ${t('iconSetter.twoToneColor')}`}
                    value={twoToneColorDraft}
                    placeholder="#1677ff"
                    onChange={(event) => setTwoToneColorDraft(event.target.value)}
                    onBlur={commitTwoToneColorDraft}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        commitTwoToneColorDraft();
                      }
                    }}
                    className={`${SETTER_TEXT_CONTROL_CLASS} w-full min-w-0 border-border-ide focus:border-primary/50 focus:ring-primary/20`}
                  />
                  <button
                    type="button"
                    aria-label={`${label} ${t('iconSetter.clearTwoToneColor')}`}
                    title={t('iconSetter.clearTwoToneColor')}
                    className="inline-flex h-7 items-center justify-center rounded border border-border-ide bg-bg-canvas px-2 text-[10px] text-text-secondary hover:border-primary/50 hover:text-primary"
                    onClick={() => commitTwoToneColor('')}
                  >
                    {t('common.clear')}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1">
                  {ICON_COLOR_PRESETS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`${label} ${t('iconSetter.twoToneColor')} ${color}`}
                      title={color}
                      className={`size-5 rounded-full border transition-transform hover:scale-105 ${
                        twoToneColorDraft === color
                          ? 'border-primary ring-2 ring-primary/20'
                          : 'border-border-ide'
                      }`}
                      style={{ backgroundColor: color }}
                      onClick={() => commitTwoToneColor(color)}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function DescriptionsItemsField({
  label,
  selectedNode,
  dataSource,
  unwrapWrapper = false,
  readOnly = false,
  onChange,
}: {
  label: string;
  selectedNode: SchemaNode;
  dataSource: unknown;
  unwrapWrapper?: boolean;
  readOnly?: boolean;
  onChange: (children: SchemaNode[]) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const rows = getDescriptionsItemChildren(selectedNode).map((item) =>
    toDescriptionsItemRow(item, dataSource),
  );
  const itemFields: ContractStructuredColumn[] = [
    {
      key: 'label',
      label: t('descriptions.label'),
      prop: {
        type: 'string',
        default: '',
        allowExpression: true,
        description: t('descriptionItemDescriptions.label'),
      },
    },
    {
      key: 'field',
      label: t('descriptions.name'),
      prop: {
        type: 'string',
        default: '',
        description: t('descriptionItemDescriptions.field'),
      },
    },
    {
      key: 'span',
      label: t('descriptions.span'),
      placement: 'advanced',
      summary: true,
      prop: {
        type: 'any',
        default: 1,
        allowExpression: true,
        description: t('descriptionItemDescriptions.span'),
      },
    },
    {
      key: 'labelStyle',
      label: t('descriptions.labelStyle'),
      placement: 'advanced',
      prop: {
        type: 'object',
        setter: 'textarea',
        description: t('descriptionItemDescriptions.labelStyle'),
      },
    },
    {
      key: 'contentStyle',
      label: t('descriptions.contentStyle'),
      placement: 'advanced',
      prop: {
        type: 'object',
        setter: 'textarea',
        description: t('descriptionItemDescriptions.contentStyle'),
      },
    },
  ];
  const fieldAdapters: Record<string, CompactObjectListFieldAdapter> = {
    field: {
      setValue: (row, value) => {
        const fieldValue = typeof value === 'string' ? value : String(value ?? '');
        return {
          ...row,
          field: fieldValue,
        };
      },
    },
  };
  const nextIndex = rows.length + 1;
  const nextField = `field${nextIndex}`;

  return (
    <CompactObjectListField
      label={label}
      rows={rows}
      columns={itemFields}
      rowTemplate={{
        [DESCRIPTIONS_ITEM_ROW_ID_KEY]: createDescriptionsItemId(selectedNode.id, rows),
        label: t('descriptions.itemWithIndex', { index: nextIndex }),
        field: nextField,
        span: 1,
      }}
      readOnly={readOnly}
      unwrapWrapper={unwrapWrapper}
      showAdvancedSummary={false}
      rowTitleKey="label"
      sortable
      confirmDelete
      addLabel={t('descriptions.newItem')}
      emptyLabel={t('empty.noDescriptionItems')}
      rowLabel={(index) => `${t('descriptions.item')}${index + 1}`}
      testIdPrefix="descriptions-item"
      deleteTestIdPrefix="delete-descriptions-item"
      fieldAdapters={fieldAdapters}
      onChange={(nextRows) =>
        onChange(toDescriptionsChildren(selectedNode.children, nextRows, dataSource))
      }
    />
  );
}

function TableColumnsField({
  label,
  columns,
  unwrapWrapper = false,
  onChange,
}: {
  label: string;
  columns: ColumnSchema[];
  unwrapWrapper?: boolean;
  onChange: (columns: ColumnSchema[]) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const columnFields: ContractStructuredColumn[] = [
    {
      key: 'title',
      label: t('columns.title'),
      prop: { type: 'string', default: '', description: t('columnDescriptions.title') },
    },
    {
      key: 'field',
      label: t('columns.field'),
      prop: { type: 'string', default: '', description: t('columnDescriptions.field') },
    },
    {
      key: 'width',
      label: t('columns.width'),
      placement: 'advanced',
      summary: { prefix: 'w:' },
      prop: { type: 'any', description: t('columnDescriptions.width') },
    },
    {
      key: 'minWidth',
      label: t('columns.minWidth'),
      placement: 'advanced',
      summary: { prefix: 'min:' },
      prop: {
        type: 'number',
        allowExpression: true,
        description: t('columnDescriptions.minWidth'),
      },
    },
    {
      key: 'align',
      label: t('columns.align'),
      placement: 'advanced',
      summary: true,
      prop: {
        type: 'enum',
        description: t('columnDescriptions.align'),
        enum: [
          { value: 'left', label: t('columns.alignLeft') },
          { value: 'center', label: t('columns.alignCenter') },
          { value: 'right', label: t('columns.alignRight') },
        ],
      },
    },
    {
      key: 'fixed',
      label: t('columns.fixed'),
      placement: 'advanced',
      summary: { prefix: 'fixed:' },
      prop: {
        type: 'enum',
        description: t('columnDescriptions.fixed'),
        enum: [
          { value: 'left', label: t('columns.fixedLeft') },
          { value: 'right', label: t('columns.fixedRight') },
        ],
        allowExpression: true,
      },
    },
    {
      key: 'hidden',
      label: t('columns.hidden'),
      placement: 'advanced',
      summary: { hideDefault: true },
      prop: {
        type: 'boolean',
        default: false,
        allowExpression: true,
        description: t('columnDescriptions.hidden'),
      },
    },
    {
      key: 'ellipsis',
      label: t('columns.ellipsis'),
      placement: 'advanced',
      summary: { hideDefault: true },
      prop: {
        type: 'boolean',
        default: false,
        allowExpression: true,
        description: t('columnDescriptions.ellipsis'),
      },
    },
  ];
  const fieldAdapters: Record<string, CompactObjectListFieldAdapter> = {
    field: {
      getValue: (row) => getColumnFieldValue(row as ColumnSchema),
      setValue: (row, value) => {
        const fieldValue = typeof value === 'string' ? value : String(value ?? '');
        return {
          ...(updateColumnFieldValue(row as ColumnSchema, fieldValue) as CompactObjectListRow),
          field: fieldValue,
        };
      },
    },
    width: {
      parseValue: (raw) => (typeof raw === 'string' ? parseWidthValue(raw) : raw),
      formatValue: (value) => (value == null ? '' : String(value)),
      setValue: (row, value) => {
        const next = { ...row };
        if (value === undefined) {
          delete next.width;
        } else {
          next.width = value;
        }
        return next;
      },
    },
  };

  return (
    <CompactObjectListField
      label={label}
      rows={columns.map(toTableCompactRow)}
      columns={columnFields}
      rowTemplate={{
        title: t('columns.columnWithIndex', { index: columns.length + 1 }),
        field: `field${columns.length + 1}`,
      }}
      unwrapWrapper={unwrapWrapper}
      showAdvancedSummary={false}
      rowTitleKey="title"
      sortable
      confirmDelete
      addLabel={t('columns.newColumn')}
      emptyLabel={t('empty.noColumns')}
      rowLabel={(index) => `${t('columns.column')}${index + 1}`}
      testIdPrefix="table-column"
      deleteTestIdPrefix="delete-column"
      fieldAdapters={fieldAdapters}
      onChange={(nextRows) => onChange(nextRows.map(toTableColumn))}
    />
  );
}
interface StyleSetterProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  schema?: PageSchema;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchStyle?: (patch: Record<string, unknown>) => void;
}

function formatJsonValue(value: unknown): string {
  if (value == null) {
    return '{}';
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return '{}';
  }
}

function parseStyleValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (isExpressionLiteral(trimmed)) {
    return trimmed;
  }
  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(i18n.t('pluginSetter:errors.styleMustBeObject'));
  }
  return parsed;
}

function StyleSetter({
  selectedNode,
  contract,
  schema,
  onPatchProps,
  onPatchStyle,
}: StyleSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);
  const [propDrafts, setPropDrafts] = useState<Record<string, string>>({});
  const [propErrors, setPropErrors] = useState<Record<string, string | undefined>>({});
  const contractStyleEntries = useMemo<PropEntry[]>(
    () => getContractStylePropEntries(contract),
    [contract],
  );
  const propsRecord = useMemo(
    () => contractPropsToRecord(contract?.props) ?? EMPTY_CONTRACT_PROPS,
    [contract?.props],
  );

  useEffect(() => {
    setDraft(formatJsonValue(selectedNode?.style));
    setError(undefined);
  }, [selectedNode?.id, selectedNode?.style]);

  useEffect(() => {
    setPropDrafts({});
    setPropErrors({});
  }, [selectedNode?.id, contract?.componentType]);

  const commitContractStylePropChange = (
    propName: string,
    propMeta: ContractProp,
    next: unknown,
  ) => {
    try {
      const parsed = parseValueByContractType(next, propMeta);
      onPatchProps?.({ [propName]: parsed });
      setPropErrors((prev) => ({ ...prev, [propName]: undefined }));
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errors.propParseFailed');
      setPropErrors((prev) => ({ ...prev, [propName]: message }));
    }
  };

  if (!selectedNode) {
    return (
      <div className="p-4 text-[12px] text-text-secondary">{t('panel.selectNodeFirstCanvas')}</div>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-2 text-text-primary">
      {contractStyleEntries.length > 0 ? (
        <SetterGroup title={t('style.semanticStyleProps')}>
          <PropsGroup
            entries={contractStyleEntries}
            selectedNode={selectedNode}
            propsRecord={propsRecord}
            schema={schema}
            drafts={propDrafts}
            errors={propErrors}
            fieldErrors={{}}
            onChangeDraft={(propName, next) => {
              setPropDrafts((prev) => ({ ...prev, [propName]: next }));
            }}
            onCommit={commitContractStylePropChange}
          />
        </SetterGroup>
      ) : null}
      <SetterGroup title={t('ui.styleJson')}>
        <textarea
          aria-label={t('ui.styleJson')}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => {
            try {
              const nextStyle = parseStyleValue(event.target.value);
              onPatchStyle?.({ style: nextStyle });
              setError(undefined);
            } catch (err) {
              const message = err instanceof Error ? err.message : t('errors.styleJsonParseFailed');
              setError(message);
            }
          }}
          className="w-full min-h-[140px] bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
        />
        {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
        <div
          className="text-[11px] text-text-secondary"
          dangerouslySetInnerHTML={{ __html: t('style.supportHint') }}
        />
      </SetterGroup>
    </div>
  );
}

interface EventSetterProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  presentationContract?: ComponentContract;
  schema?: PageSchema;
  onPatchSchema?: (patch: Partial<PageSchema>) => void;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchEvents?: (patch: Record<string, unknown>) => void;
  onPatchEventMeta?: (patch: Record<string, unknown>) => void;
  pluginContext?: PluginContext;
  selectedNodeTreeId?: string | undefined;
  onEventAssistNavigate?: (target: EventAssistNavigateTarget) => void;
  eventAssistOpenRequest?: EventAssistOpenRequest | undefined;
}

function readBoundMethodName(actions: unknown): string {
  if (!Array.isArray(actions) || actions.length !== 1) {
    return '';
  }
  const first = actions[0];
  if (!first || typeof first !== 'object') {
    return '';
  }
  const action = first as Record<string, unknown>;
  if (action.type !== 'callMethod' || typeof action.name !== 'string') {
    return '';
  }
  return action.name.trim();
}

function normalizeWatchPathInput(raw: string, fallbackKind: 'state' | 'params'): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return `${fallbackKind}.`;
  }

  const expressionMatch = trimmed.match(/^\{\{\s*([\w.]+)\s*\}\}$/);
  const candidate = (expressionMatch?.[1] ?? trimmed).trim();
  if (!candidate) {
    return `${fallbackKind}.`;
  }
  if (candidate.startsWith('state.') || candidate.startsWith('params.')) {
    return candidate;
  }
  return `${fallbackKind}.${candidate}`;
}

function isSupportedWatchSource(path: string): boolean {
  return path.startsWith('state.') || path.startsWith('params.');
}

function isCompleteWatchSource(path: string): boolean {
  if (!isSupportedWatchSource(path)) {
    return false;
  }
  const suffix = path.startsWith('state.')
    ? path.slice('state.'.length)
    : path.slice('params.'.length);
  return suffix.trim().length > 0;
}

function normalizeWatchSource(path: string, fallbackKind: 'state' | 'params'): string | null {
  const normalized = normalizeWatchPathInput(path, fallbackKind);
  if (!isCompleteWatchSource(normalized)) {
    return null;
  }
  return normalized;
}

function normalizeWatcherSources(watcher: WatcherDef): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  const add = (raw: string | undefined | null) => {
    if (!raw) {
      return;
    }
    const normalized = normalizeWatchSource(String(raw), 'state');
    if (!normalized || seen.has(normalized)) {
      return;
    }
    seen.add(normalized);
    output.push(normalized);
  };

  if (Array.isArray(watcher.watch)) {
    watcher.watch.forEach((item) => add(typeof item === 'string' ? item : String(item ?? '')));
    return output;
  }
  if (typeof watcher.watch === 'string') {
    add(watcher.watch);
    return output;
  }
  if (watcher.sourcePath && watcher.sourcePath.trim()) {
    add(watcher.sourcePath);
  }
  return output;
}

function buildWatcherSourcePatch(sources: string[]): Pick<WatcherDef, 'watch' | 'sourcePath'> {
  return {
    watch: sources,
    sourcePath: sources[0] ?? '',
  };
}

function resolveWatcherRowKey(watcher: WatcherDef, index: number): string {
  const watcherId = watcher.id?.trim();
  return watcherId ? watcherId : `watcher-${index}`;
}

function normalizeWatcherMethod(watcher: WatcherDef): string {
  if (watcher.methodName && watcher.methodName.trim()) {
    return watcher.methodName.trim();
  }
  const first = Array.isArray(watcher.handler) ? watcher.handler[0] : undefined;
  if (first?.type === 'callMethod' && typeof first.name === 'string') {
    return first.name;
  }
  return '';
}

function isRootSelection(
  selectedNode: SchemaNode | undefined,
  schema: PageSchema | undefined,
): boolean {
  if (!schema || !selectedNode) {
    return !selectedNode;
  }
  const rootBody = Array.isArray(schema.body) ? undefined : schema.body;
  if (rootBody?.id && selectedNode.id === rootBody.id) {
    return true;
  }
  return selectedNode.id === 'root-container';
}

function hasMethodWriteToPath(methodBody: ActionChain | undefined, sourcePath: string): boolean {
  if (!sourcePath.startsWith('state.') || !Array.isArray(methodBody)) {
    return false;
  }
  const sourceKey = sourcePath.slice('state.'.length);
  return methodBody.some((action) => {
    if (action?.type !== 'setState') {
      return false;
    }
    const key = typeof action.key === 'string' ? action.key : '';
    return key === sourceKey || key.startsWith(`${sourceKey}.`) || sourceKey.startsWith(`${key}.`);
  });
}

type LifecycleName = keyof LifecycleDef;
type EventSectionId = 'lifecycle' | 'watchers' | 'componentEvents';
type EventFilterKey = 'all' | 'lifecycle' | 'watchers' | 'configured' | 'unconfigured';
type EventIcon = React.ComponentType<{ size?: number; className?: string }>;

const LIFECYCLE_EVENT_CONFIG: Array<{
  key: LifecycleName;
  Icon: EventIcon;
  descriptionKey: string;
}> = [
  { key: 'onLoad', Icon: Box, descriptionKey: 'pageEvents.onLoadDescription' },
  { key: 'onMount', Icon: Columns3, descriptionKey: 'pageEvents.onMountDescription' },
  { key: 'onShow', Icon: RotateCcw, descriptionKey: 'pageEvents.onShowDescription' },
  { key: 'onRefresh', Icon: RotateCcw, descriptionKey: 'pageEvents.onRefreshDescription' },
  { key: 'onUnmount', Icon: ArrowRight, descriptionKey: 'pageEvents.onUnmountDescription' },
];

const PAGE_EVENT_FILTER_OPTIONS: Array<{ key: EventFilterKey; icon: EventIcon; labelKey: string }> =
  [
    { key: 'all', icon: SlidersHorizontal, labelKey: 'pageEvents.filterAll' },
    { key: 'lifecycle', icon: Box, labelKey: 'pageEvents.filterLifecycle' },
    { key: 'watchers', icon: MousePointer2, labelKey: 'pageEvents.filterWatchers' },
  ];

const COMPONENT_EVENT_FILTER_OPTIONS: Array<{
  key: EventFilterKey;
  icon: EventIcon;
  labelKey: string;
}> = [
  { key: 'all', icon: SlidersHorizontal, labelKey: 'pageEvents.filterAll' },
  { key: 'configured', icon: Shield, labelKey: 'pageEvents.filterConfigured' },
  { key: 'unconfigured', icon: CircleHelp, labelKey: 'pageEvents.filterUnconfigured' },
];

function isLifecycleEnabled(meta: LifecycleMetaDef | undefined, key: LifecycleName): boolean {
  return meta?.[key]?.enabled !== false;
}

function buildLifecycleMetaPatch(
  current: LifecycleMetaDef | undefined,
  key: LifecycleName,
  enabled: boolean,
): LifecycleMetaDef {
  return {
    ...(current ?? {}),
    [key]: {
      ...(current?.[key] ?? {}),
      enabled,
    },
  };
}

function normalizeSearchText(value: string): string {
  return value.trim().toLowerCase();
}

function matchesSearch(parts: Array<string | undefined>, query: string): boolean {
  if (!query) {
    return true;
  }
  return parts.some((part) => part?.toLowerCase().includes(query));
}

function isActionChainConfigured(actions: unknown): boolean {
  return Array.isArray(actions) && actions.length > 0;
}

function resolveComponentEventIcon(eventName: string): EventIcon {
  const normalized = eventName.toLowerCase();
  if (normalized.includes('rowselection') || normalized.includes('select')) {
    return Shield;
  }
  if (normalized.includes('change') || normalized.includes('input')) {
    return ArrowUpDown;
  }
  if (normalized.includes('click') || normalized.includes('mouse')) {
    return MousePointer2;
  }
  if (normalized.includes('focus') || normalized.includes('blur')) {
    return Search;
  }
  if (normalized.includes('submit') || normalized.includes('load')) {
    return ArrowRight;
  }
  return MousePointer2;
}

function resolveComponentEventDescription(
  t: (key: string) => string,
  eventName: string,
  contractDescription: string | undefined,
): string {
  if (contractDescription?.trim()) {
    return contractDescription;
  }
  const normalized = eventName.toLowerCase();
  if (normalized.includes('rowselection')) {
    return t('pageEvents.componentEventDescriptions.rowSelection');
  }
  if (normalized.includes('select')) {
    return t('pageEvents.componentEventDescriptions.select');
  }
  if (normalized.includes('change')) {
    return t('pageEvents.componentEventDescriptions.change');
  }
  if (normalized.includes('input')) {
    return t('pageEvents.componentEventDescriptions.input');
  }
  if (normalized.includes('click')) {
    return t('pageEvents.componentEventDescriptions.click');
  }
  if (normalized.includes('focus')) {
    return t('pageEvents.componentEventDescriptions.focus');
  }
  if (normalized.includes('blur')) {
    return t('pageEvents.componentEventDescriptions.blur');
  }
  if (normalized.includes('submit')) {
    return t('pageEvents.componentEventDescriptions.submit');
  }
  return t('pageEvents.componentEventDescriptions.default');
}

function normalizeModelCustomEventName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^[A-Za-z][A-Za-z0-9_]*$/.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith('on') && trimmed.length > 2 && !/^on[A-Z]/.test(trimmed)) {
    return null;
  }
  const candidate = /^on[A-Z]/.test(trimmed)
    ? trimmed
    : `on${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}`;
  return /^on[A-Z][A-Za-z0-9_]*$/.test(candidate) ? candidate : null;
}

function formatEventCount(count: number): string {
  return i18n.t('pageEvents.itemsCount', { ns: 'pluginSetter', count });
}

const EVENT_ASSIST_CATEGORY_OPTIONS: Array<{
  key: EventAssistCategory;
  labelKey: string;
  icon: EventIcon;
}> = [
  { key: 'method', labelKey: 'eventAssists.categories.method', icon: Code },
  { key: 'dialog', labelKey: 'eventAssists.categories.dialog', icon: Box },
  { key: 'drawer', labelKey: 'eventAssists.categories.drawer', icon: Columns3 },
  { key: 'data', labelKey: 'eventAssists.categories.data', icon: ArrowUpDown },
  { key: 'form', labelKey: 'eventAssists.categories.form', icon: Shield },
  { key: 'navigation', labelKey: 'eventAssists.categories.navigation', icon: ArrowRight },
  { key: 'feedback', labelKey: 'eventAssists.categories.feedback', icon: MessageSquare },
];

function EventAssistDialog({
  eventName,
  assists,
  schema,
  pluginContext,
  onApply,
  onClose,
}: {
  eventName: string | null;
  assists: EventAssist[];
  schema?: PageSchema | undefined;
  pluginContext?: PluginContext | undefined;
  onApply: (assist: EventAssist, draft: EventAssistDraft) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const [searchValue, setSearchValue] = useState('');
  const [activeCategory, setActiveCategory] = useState<EventAssistCategory | 'all'>('all');
  const [selectedAssist, setSelectedAssist] = useState<EventAssist | null>(null);
  const [draft, setDraft] = useState<EventAssistDraft | null>(null);
  const [issues, setIssues] = useState<EventAssistValidationIssue[]>([]);
  const formatAssistText = (
    key: string,
    params?: Record<string, string | number> | undefined,
  ): string => (params ? t(key, params) : t(key));

  useEffect(() => {
    setSearchValue('');
    setActiveCategory('all');
    setSelectedAssist(null);
    setDraft(null);
    setIssues([]);
  }, [eventName]);

  if (!eventName) {
    return null;
  }

  const filesystem = pluginContext ? getPluginStorageAccess(pluginContext).filesystem : undefined;
  const isSimpleClickMode = eventName.toLowerCase().includes('click') && !selectedAssist;
  const searchQuery = normalizeSearchText(searchValue);
  const categoryCounts = assists.reduce<Record<string, number>>((counts, assist) => {
    counts[assist.category] = (counts[assist.category] ?? 0) + 1;
    return counts;
  }, {});
  const filteredAssists = assists.filter((assist) => {
    if (activeCategory !== 'all' && assist.category !== activeCategory) {
      return false;
    }
    if (!searchQuery) {
      return true;
    }
    const title = formatAssistText(assist.titleKey, assist.titleParams);
    const description = formatAssistText(assist.descriptionKey, assist.descriptionParams);
    return matchesSearch([title, description, ...assist.keywords], searchQuery);
  });
  const pageOptions = (filesystem?.queryFileOptions?.('page') ?? [])
    .map((option: unknown) => {
      if (!isRecord(option)) {
        return undefined;
      }
      const value = getFileOptionRuntimeId(option);
      if (!value) {
        return undefined;
      }
      return {
        value,
        label: String(option.label ?? option.name ?? value),
      };
    })
    .filter((option): option is { value: string; label: string } => Boolean(option));
  const overlayOptions = (schema?.dialogs ?? [])
    .filter((node) => !draft?.overlayComponent || node.component === draft.overlayComponent)
    .map((node) => ({
      value: node.id ?? '',
      label: (() => {
        const title = node.props?.title;
        if (typeof title === 'string' && title.trim()) {
          const trimmed = title.trim();
          if (!trimmed.includes('{{') && trimmed.length <= 24) {
            return trimmed;
          }
        }
        return node.id ?? node.component;
      })(),
    }))
    .filter((option) => option.value);
  const issueMap = issues.reduce<Record<string, EventAssistValidationIssue>>((map, issue) => {
    map[issue.field] = issue;
    return map;
  }, {});
  const renderIssue = (field: keyof EventAssistDraft | 'general') => {
    const issue = issueMap[field];
    return issue ? (
      <div className="text-[10px] leading-3 text-red-500">
        {formatAssistText(issue.messageKey, issue.messageParams)}
      </div>
    ) : null;
  };
  const updateDraft = (patch: Partial<EventAssistDraft>) => {
    setDraft((current) => (current ? { ...current, ...patch } : current));
    setIssues([]);
  };
  const applyAssist = (assist: EventAssist, nextDraft: EventAssistDraft) => {
    const nextIssues = assist.validateDraft(nextDraft);
    if (nextIssues.length > 0) {
      setIssues(nextIssues);
      return;
    }
    onApply(assist, nextDraft);
  };
  const handleSelectAssist = (assist: EventAssist) => {
    const nextDraft = assist.createDraft();
    if (!assist.requiresConfirm) {
      applyAssist(assist, nextDraft);
      return;
    }
    setSelectedAssist(assist);
    setDraft(nextDraft);
    setIssues([]);
  };
  const renderFieldLabel = (labelKey: string) => (
    <span className="text-[10px] uppercase text-text-secondary">{t(labelKey)}</span>
  );
  const renderTextField = (
    field: keyof EventAssistDraft,
    labelKey: string,
    placeholderKey?: string,
  ) => (
    <label className="flex min-w-0 flex-col gap-1">
      {renderFieldLabel(labelKey)}
      <input
        aria-label={t(labelKey)}
        value={typeof draft?.[field] === 'string' ? draft[field] : ''}
        placeholder={placeholderKey ? t(placeholderKey) : undefined}
        onChange={(event) =>
          updateDraft({ [field]: event.target.value } as Partial<EventAssistDraft>)
        }
        className="h-8 w-full min-w-0 rounded border border-border-ide bg-bg-canvas px-2 text-[12px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
      />
      {renderIssue(field)}
    </label>
  );
  const renderSelectField = (
    field: keyof EventAssistDraft,
    labelKey: string,
    options: Array<{ value: string; label: string }>,
  ) => (
    <label className="flex min-w-0 flex-col gap-1">
      {renderFieldLabel(labelKey)}
      <select
        aria-label={t(labelKey)}
        value={typeof draft?.[field] === 'string' ? draft[field] : ''}
        onChange={(event) =>
          updateDraft({ [field]: event.target.value } as Partial<EventAssistDraft>)
        }
        className="h-8 w-full min-w-0 rounded border border-border-ide bg-bg-canvas px-2 text-[12px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {renderIssue(field)}
    </label>
  );
  const renderOverlayDraft = () => {
    if (!draft || draft.kind !== 'overlay') {
      return null;
    }
    const isNew = (draft.overlayMode ?? 'new') === 'new';
    const overlayName =
      draft.overlayComponent === 'Drawer'
        ? t('eventAssists.overlayNames.drawer')
        : t('eventAssists.overlayNames.dialog');
    const selectedOverlayLabel =
      overlayOptions.find((option) => option.value === draft.existingOverlayId)?.label ??
      t('eventAssists.noExistingOverlay');
    const hasExistingOverlay = overlayOptions.length > 0;
    const renderChoiceCard = ({
      active,
      title,
      description,
      onClick,
      disabled = false,
    }: {
      active: boolean;
      title: string;
      description: string;
      onClick: () => void;
      disabled?: boolean;
    }) => (
      <button
        type="button"
        aria-pressed={active}
        disabled={disabled}
        className={`flex min-h-[58px] min-w-0 flex-col items-start justify-center rounded border px-3 py-2 text-left transition-colors ${
          active
            ? 'border-primary/45 bg-primary/10 text-primary shadow-[0_0_0_1px_rgba(37,99,235,0.08)]'
            : 'border-border-ide bg-bg-canvas text-text-primary hover:border-primary/30 hover:bg-primary/[0.035]'
        } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
        onClick={onClick}
      >
        <span className="text-[12px] font-semibold leading-4">{title}</span>
        <span className="mt-0.5 text-[11px] leading-[15px] text-text-secondary">{description}</span>
      </button>
    );
    return (
      <div className="flex flex-col gap-3">
        <div className="rounded border border-border-ide/80 bg-bg-sidebar p-2">
          <div className="grid grid-cols-2 gap-2">
            {renderChoiceCard({
              active: isNew,
              title: t('eventAssists.overlayModes.new'),
              description: t('eventAssists.overlayModeHints.new', { overlay: overlayName }),
              onClick: () => updateDraft({ overlayMode: 'new' }),
            })}
            {renderChoiceCard({
              active: !isNew,
              title: t('eventAssists.overlayModes.existing'),
              description: t('eventAssists.overlayModeHints.existing', { overlay: overlayName }),
              disabled: !hasExistingOverlay,
              onClick: () => updateDraft({ overlayMode: 'existing' }),
            })}
          </div>
          {!isNew && overlayOptions.length === 0 ? (
            <div className="mt-2 text-[11px] text-text-secondary">
              {t('eventAssists.noExistingOverlay')}
            </div>
          ) : null}
        </div>
        {isNew ? (
          renderTextField('title', 'eventAssists.fields.title')
        ) : (
          <div className="grid grid-cols-1 gap-2">
            {renderSelectField(
              'existingOverlayId',
              'eventAssists.fields.existingOverlayId',
              overlayOptions.length > 0
                ? overlayOptions
                : [{ value: '', label: t('eventAssists.noExistingOverlay') }],
            )}
          </div>
        )}
        <div className="rounded border border-primary/15 bg-primary/[0.035] px-2 py-1.5 text-[11px] leading-[16px] text-text-secondary">
          {isNew
            ? t('eventAssists.overlayPreviewNew', {
                overlay: overlayName,
              })
            : t('eventAssists.overlayPreviewExisting', {
                overlay: overlayName,
                target: selectedOverlayLabel,
              })}
        </div>
      </div>
    );
  };
  const renderDirectDraft = () => {
    if (!draft || draft.kind !== 'direct') {
      return null;
    }
    if (draft.assistId.startsWith('message:')) {
      return (
        <div className="flex flex-col gap-3">
          {renderTextField('messageText', 'eventAssists.fields.messageText')}
          <div className="rounded border border-primary/15 bg-primary/[0.035] px-2 py-1.5 text-[11px] leading-[16px] text-text-secondary">
            {t('eventAssists.messagePreview', {
              text: draft.messageText || t('eventAssists.defaultMessageText'),
            })}
          </div>
        </div>
      );
    }
    if (draft.assistId.startsWith('navigate:')) {
      return (
        <div className="flex flex-col gap-3">
          {renderSelectField(
            'navigateTo',
            'eventAssists.fields.navigateTo',
            pageOptions.length > 0
              ? [{ value: '', label: t('eventAssists.selectPagePlaceholder') }, ...pageOptions]
              : [{ value: '', label: t('eventAssists.noPageOptions') }],
          )}
          <div className="rounded border border-primary/15 bg-primary/[0.035] px-2 py-1.5 text-[11px] leading-[16px] text-text-secondary">
            {t('eventAssists.navigatePreview')}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div
      className="event-assist-overlay fixed inset-0 z-[80] flex items-center justify-center bg-black/20 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('eventAssists.dialogTitle', { event: eventName })}
        data-testid="event-assist-dialog"
        className="event-assist-dialog flex max-h-[min(620px,calc(100vh-48px))] w-[min(520px,calc(100vw-32px))] flex-col overflow-hidden rounded-xl border border-border-ide bg-bg-sidebar shadow-2xl"
      >
        <div className="flex h-11 items-center gap-2 border-b border-border-ide/70 px-3">
          <Plus size={15} className="shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold text-text-primary">
              {selectedAssist
                ? formatAssistText(selectedAssist.titleKey, selectedAssist.titleParams)
                : isSimpleClickMode
                  ? t('eventAssists.simpleClickTitle')
                  : t('eventAssists.dialogTitle', { event: eventName })}
            </div>
            <div className="truncate text-[11px] text-text-secondary">
              {selectedAssist
                ? formatAssistText(selectedAssist.descriptionKey, selectedAssist.descriptionParams)
                : isSimpleClickMode
                  ? t('eventAssists.simpleClickDescription')
                  : t('eventAssists.dialogDescription')}
            </div>
          </div>
          <button
            type="button"
            aria-label={t('common.close')}
            className="flex size-7 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary"
            onClick={onClose}
          >
            <X size={15} />
          </button>
        </div>
        {!selectedAssist && !isSimpleClickMode ? (
          <div className="flex flex-col gap-2 border-b border-border-ide/70 bg-bg-sidebar/70 p-2">
            <label className="relative min-w-0">
              <Search
                size={13}
                className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-text-muted"
              />
              <input
                aria-label={t('eventAssists.searchAriaLabel')}
                value={searchValue}
                placeholder={t('eventAssists.searchPlaceholder')}
                onChange={(event) => setSearchValue(event.target.value)}
                className="h-8 w-full min-w-0 rounded border border-border-ide bg-bg-canvas pl-7 pr-2 text-[12px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
              />
            </label>
            <div className="flex min-w-0 flex-wrap items-center gap-1">
              <button
                type="button"
                aria-pressed={activeCategory === 'all'}
                className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] transition-colors ${
                  activeCategory === 'all'
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border-ide bg-bg-canvas text-text-secondary hover:border-primary/30 hover:text-text-primary'
                }`}
                onClick={() => setActiveCategory('all')}
              >
                <SlidersHorizontal size={12} />
                <span>{t('eventAssists.categories.all')}</span>
              </button>
              {EVENT_ASSIST_CATEGORY_OPTIONS.filter(
                (category) => (categoryCounts[category.key] ?? 0) > 0,
              ).map((category) => {
                const Icon = category.icon;
                return (
                  <button
                    key={category.key}
                    type="button"
                    aria-pressed={activeCategory === category.key}
                    className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] transition-colors ${
                      activeCategory === category.key
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border-ide bg-bg-canvas text-text-secondary hover:border-primary/30 hover:text-text-primary'
                    }`}
                    onClick={() => setActiveCategory(category.key)}
                  >
                    <Icon size={12} />
                    <span>{t(category.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        <div className={`min-h-0 flex-1 overflow-y-auto ${isSimpleClickMode ? 'p-5' : 'p-2'}`}>
          {selectedAssist && draft ? (
            <div className="flex flex-col gap-3">
              {renderIssue('general')}
              {renderOverlayDraft() ?? renderDirectDraft()}
            </div>
          ) : filteredAssists.length === 0 ? (
            <EventEmptyState>{t('eventAssists.noSuggestions')}</EventEmptyState>
          ) : (
            <div
              className={isSimpleClickMode ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-1.5'}
            >
              {filteredAssists.map((assist) => {
                const category = EVENT_ASSIST_CATEGORY_OPTIONS.find(
                  (item) => item.key === assist.category,
                );
                const Icon = category?.icon ?? Plus;
                const title = formatAssistText(assist.titleKey, assist.titleParams);
                const description = formatAssistText(
                  assist.descriptionKey,
                  assist.descriptionParams,
                );
                return (
                  <button
                    key={assist.id}
                    type="button"
                    className={`group min-w-0 rounded-md border border-border-ide/80 bg-bg-canvas transition-colors hover:border-primary/40 hover:bg-primary/[0.035] ${
                      isSimpleClickMode
                        ? 'flex min-h-[104px] flex-col items-center justify-center px-3 py-3 text-center'
                        : 'flex items-start gap-2 px-2 py-2 text-left'
                    }`}
                    onClick={() => handleSelectAssist(assist)}
                  >
                    <span
                      className={`flex shrink-0 items-center justify-center rounded border border-primary/25 bg-primary/10 text-primary ${
                        isSimpleClickMode ? 'mb-2 size-8' : 'mt-0.5 size-7'
                      }`}
                    >
                      <Icon size={14} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-text-primary">
                        {title}
                      </span>
                      <span
                        className={`mt-0.5 block text-[11px] leading-[15px] text-text-secondary ${
                          isSimpleClickMode ? 'line-clamp-2' : ''
                        }`}
                      >
                        {description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        {selectedAssist && draft ? (
          <div className="flex justify-between gap-2 border-t border-border-ide/70 bg-bg-sidebar/70 p-2">
            <button
              type="button"
              className="h-7 rounded border border-border-ide bg-bg-canvas px-2 text-[11px] text-text-secondary hover:border-primary/30 hover:text-text-primary"
              onClick={() => {
                setSelectedAssist(null);
                setDraft(null);
                setIssues([]);
              }}
            >
              {t('eventAssists.backToList')}
            </button>
            <button
              type="button"
              data-testid="event-assist-apply"
              className="h-7 rounded border border-primary/45 bg-primary px-3 text-[11px] font-semibold text-white hover:bg-primary/90"
              onClick={() => applyAssist(selectedAssist, draft)}
            >
              {t('eventAssists.apply')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function EventInspectorToolbar({
  currentLabel,
  currentName,
  currentId,
  searchValue,
  configuredOnly,
  filterOptions,
  activeFilter,
  onSearchChange,
  onConfiguredOnlyChange,
  onFilterChange,
}: {
  currentLabel: string;
  currentName: string;
  currentId?: string | undefined;
  searchValue: string;
  configuredOnly: boolean;
  filterOptions: Array<{ key: EventFilterKey; icon: EventIcon; labelKey: string }>;
  activeFilter: EventFilterKey;
  onSearchChange: (value: string) => void;
  onConfiguredOnlyChange: (value: boolean) => void;
  onFilterChange: (filter: EventFilterKey) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-w-0 items-center gap-1.5 rounded border border-border-ide/70 bg-bg-canvas px-2 py-1 text-[11px] leading-[15px] text-text-secondary">
        <span className="shrink-0 text-text-muted">{currentLabel}</span>
        <span className="min-w-0 truncate text-text-primary" title={currentName}>
          {currentName}
        </span>
        {currentId ? (
          <span className="min-w-0 truncate" title={currentId}>
            ID: {currentId}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-2 rounded border border-border-ide/70 bg-bg-canvas p-2">
        <div className="flex min-w-0 items-center gap-2">
          <label className="relative min-w-0 flex-1">
            <Search
              size={13}
              className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              aria-label={t('pageEvents.searchEvents')}
              value={searchValue}
              placeholder={t('pageEvents.searchEventsPlaceholder')}
              onChange={(event) => onSearchChange(event.target.value)}
              className="h-7 w-full min-w-0 rounded border border-border-ide bg-bg-sidebar pl-7 pr-2 text-[12px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
            />
          </label>
          <button
            type="button"
            aria-pressed={configuredOnly}
            onClick={() => onConfiguredOnlyChange(!configuredOnly)}
            className={`inline-flex h-7 shrink-0 items-center gap-1 rounded border px-2 text-[11px] transition-colors ${
              configuredOnly
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
            }`}
          >
            <SlidersHorizontal size={12} />
            <span>{t('pageEvents.onlyConfigured')}</span>
          </button>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {filterOptions.map((filter) => {
            const Icon = filter.icon;
            return (
              <button
                key={filter.key}
                type="button"
                aria-pressed={activeFilter === filter.key}
                onClick={() => onFilterChange(filter.key)}
                className={`inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] transition-colors ${
                  activeFilter === filter.key
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border-ide bg-bg-sidebar text-text-secondary hover:border-primary/30 hover:text-text-primary'
                }`}
              >
                <Icon size={12} className="shrink-0" />
                <span>{t(filter.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function EventSettingGroup({
  title,
  Icon,
  summary,
  open,
  action,
  children,
  onToggle,
}: {
  title: string;
  Icon: EventIcon;
  summary?: string | undefined;
  open: boolean;
  action?: React.ReactNode;
  children: React.ReactNode;
  onToggle: () => void;
}) {
  return (
    <div className="overflow-hidden rounded border border-border-ide bg-bg-canvas">
      <div
        className={`flex h-9 w-full items-center gap-2 px-2 ${
          open ? 'border-b border-border-ide/60' : ''
        }`}
      >
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={onToggle}
        >
          <Icon size={14} className="shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-primary">
            {title}
          </span>
          {summary ? (
            <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] text-primary">
              {summary}
            </span>
          ) : null}
        </button>
        {action}
        <button
          type="button"
          aria-label={setterText(open ? 'ui.collapse' : 'ui.expand', { label: title })}
          className="flex size-6 shrink-0 items-center justify-center rounded text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary"
          onClick={onToggle}
        >
          <ChevronDown size={14} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
      </div>
      {open ? <div className="p-2">{children}</div> : null}
    </div>
  );
}

function EventEnabledBadge({
  ariaLabel,
  checked,
  onChange,
}: {
  ariaLabel: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      title={ariaLabel}
      className={`inline-flex size-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
        checked
          ? 'border-primary/55 bg-primary/10 hover:bg-primary/15'
          : 'border-border-ide bg-bg-canvas hover:border-primary/30'
      }`}
      onClick={() => onChange(!checked)}
    >
      <span
        className={`size-1.5 rounded-full transition-colors ${
          checked ? 'bg-primary' : 'bg-text-muted/45'
        }`}
      />
    </button>
  );
}

function EventSettingRow({
  Icon,
  title,
  description,
  side,
  active,
  enabled,
  enabledAriaLabel,
  methodValue,
  methods,
  methodAriaLabel,
  assistCount = 0,
  assistAriaLabel,
  children,
  onOpenAssist,
  onEnabledChange,
  onMethodChange,
}: {
  Icon: EventIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  side?: React.ReactNode;
  active?: boolean | undefined;
  enabled?: boolean | undefined;
  enabledAriaLabel?: string | undefined;
  methodValue: string;
  methods: string[];
  methodAriaLabel: string;
  assistCount?: number | undefined;
  assistAriaLabel?: string | undefined;
  children?: React.ReactNode;
  onOpenAssist?: (() => void) | undefined;
  onEnabledChange?: ((checked: boolean) => void) | undefined;
  onMethodChange: (method: string) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const sideControl =
    onEnabledChange && typeof enabled === 'boolean' && enabledAriaLabel ? (
      <EventEnabledBadge
        ariaLabel={enabledAriaLabel}
        checked={enabled}
        onChange={onEnabledChange}
      />
    ) : side ? (
      side
    ) : null;

  return (
    <div
      className={`relative rounded border px-2 py-1.5 ${
        (onEnabledChange && enabled) || active
          ? 'border-primary/35 bg-primary/[0.035]'
          : 'border-border-ide/70 bg-bg-sidebar'
      }`}
    >
      <div className="event-setting-row-header flex min-w-0 items-start gap-1.5 pr-5">
        <Icon size={14} className="mt-0.5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
            <span className="max-w-full break-words text-[12px] font-semibold leading-4 text-text-primary">
              {title}
            </span>
            {description ? (
              <span className="min-w-[72px] flex-1 truncate text-[11px] leading-4 text-text-secondary">
                {description}
              </span>
            ) : null}
          </div>
          {children ? <div className="mt-1 min-w-0">{children}</div> : null}
          <div className="mt-1 flex min-w-0 items-center gap-1">
            {onOpenAssist && assistCount > 0 && !methodValue ? (
              <button
                type="button"
                aria-label={assistAriaLabel}
                title={assistAriaLabel}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-primary/35 bg-primary/10 px-2 text-[11px] font-medium text-primary transition-colors hover:border-primary/55 hover:bg-primary/15"
                onClick={onOpenAssist}
              >
                <Plus size={13} />
                <span>{t('eventAssists.quickAdd')}</span>
              </button>
            ) : null}
            <MethodBindInput
              value={methodValue}
              methods={methods}
              ariaLabel={methodAriaLabel}
              className="min-w-0 flex-1"
              onChange={onMethodChange}
            />
            {onOpenAssist && assistCount > 0 && methodValue ? (
              <button
                type="button"
                aria-label={assistAriaLabel}
                title={assistAriaLabel}
                className="flex size-7 shrink-0 items-center justify-center rounded border border-border-ide bg-bg-canvas text-text-secondary transition-colors hover:border-primary/35 hover:text-primary"
                onClick={onOpenAssist}
              >
                <Plus size={13} />
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {sideControl ? <div className="absolute right-1.5 top-1.5">{sideControl}</div> : null}
    </div>
  );
}

function EventEmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded border border-dashed border-border-ide p-3 text-[12px] text-text-secondary">
      {children}
    </div>
  );
}

function EventGroupBody({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-1.5">{children}</div>;
}

function WatcherEventRow({
  schema,
  sources,
  enabled,
  methodValue,
  methods,
  sourceAriaLabel,
  methodAriaLabel,
  enabledAriaLabel,
  deleteAriaLabel,
  confirmingDelete,
  onSourceChange,
  onEnabledChange,
  onMethodChange,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  schema: PageSchema;
  sources: string[];
  enabled: boolean;
  methodValue: string;
  methods: string[];
  sourceAriaLabel: string;
  methodAriaLabel: string;
  enabledAriaLabel: string;
  deleteAriaLabel: string;
  confirmingDelete: boolean;
  onSourceChange: (sources: string[]) => void;
  onEnabledChange: (checked: boolean) => void;
  onMethodChange: (method: string) => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}) {
  const { t } = useTranslation('pluginSetter');

  return (
    <div
      className={`rounded border px-2 py-1.5 ${
        enabled ? 'border-primary/35 bg-primary/[0.035]' : 'border-border-ide/70 bg-bg-sidebar'
      }`}
    >
      <div className="event-watcher-row-grid grid min-w-0 grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1">
        <div className="event-watcher-label min-w-0 text-[11px] text-text-secondary">
          <span className="truncate">{t('pageEvents.watchField')}</span>
        </div>
        <VariableSelectInput
          mode="multiple"
          schema={schema}
          value={sources}
          placeholder={t('pageEvents.watchPathPlaceholder')}
          ariaLabel={sourceAriaLabel}
          allowedCategories={['state', 'params']}
          allowMissingSelections={true}
          className="event-watcher-source-select min-w-0"
          onChange={onSourceChange}
        />
        <div className="event-watcher-actions flex shrink-0 items-center gap-1">
          <EventEnabledBadge
            ariaLabel={enabledAriaLabel}
            checked={enabled}
            onChange={onEnabledChange}
          />
          <button
            type="button"
            className="flex size-6 shrink-0 items-center justify-center rounded text-red-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
            aria-label={deleteAriaLabel}
            title={deleteAriaLabel}
            onClick={onRequestDelete}
          >
            <Trash2 size={13} />
          </button>
        </div>
        <div className="event-watcher-label min-w-0 text-[11px] text-text-secondary">
          {t('pageEvents.runMethod')}
        </div>
        <MethodBindInput
          value={methodValue}
          methods={methods}
          ariaLabel={methodAriaLabel}
          className="w-full"
          onChange={onMethodChange}
        />
      </div>
      {confirmingDelete ? (
        <div className="mt-1 flex flex-col gap-1 rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5">
          <div className="text-[11px] leading-[15px] text-red-600 dark:text-red-400">
            {t('pageEvents.deleteWatcherConfirm')}
          </div>
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              data-testid="cancel-delete-watcher"
              className="rounded px-2 py-1 text-[11px] leading-none text-text-secondary hover:bg-text-primary/5"
              onClick={onCancelDelete}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              data-testid="confirm-delete-watcher"
              className="rounded bg-red-500/10 px-2 py-1 text-[11px] font-medium leading-none text-red-600 hover:bg-red-500/20 dark:text-red-400"
              onClick={onConfirmDelete}
            >
              {t('compactList.delete')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function EventSetter({
  selectedNode,
  contract,
  presentationContract,
  schema,
  onPatchSchema,
  onPatchProps,
  onPatchEvents,
  onPatchEventMeta,
  pluginContext,
  onEventAssistNavigate,
  eventAssistOpenRequest,
}: EventSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [watcherWarnings, setWatcherWarnings] = useState<string[]>([]);
  const [searchValue, setSearchValue] = useState('');
  const [configuredOnly, setConfiguredOnly] = useState(false);
  const [activeEventFilter, setActiveEventFilter] = useState<EventFilterKey>('all');
  const [collapsedSections, setCollapsedSections] = useState<Set<EventSectionId>>(() => new Set());
  const [confirmingWatcherDeleteIndex, setConfirmingWatcherDeleteIndex] = useState<number | null>(
    null,
  );
  const [activeAssistEventName, setActiveAssistEventName] = useState<string | null>(null);
  const [customEventInput, setCustomEventInput] = useState('');
  const [customEventError, setCustomEventError] = useState('');

  const availableMethods = Object.keys(schema?.methods ?? {});
  const rootSelected = isRootSelection(selectedNode, schema);
  const showPageEvents = !selectedNode || rootSelected;

  useEffect(() => {
    setSearchValue('');
    setConfiguredOnly(false);
    setActiveEventFilter('all');
    setCollapsedSections(new Set());
    setConfirmingWatcherDeleteIndex(null);
    setActiveAssistEventName(null);
    setCustomEventInput('');
    setCustomEventError('');
  }, [showPageEvents, selectedNode?.id]);

  useEffect(() => {
    const eventName = eventAssistOpenRequest?.eventName;
    if (!eventName || showPageEvents || !contract?.events?.[eventName]) {
      return;
    }
    setActiveEventFilter('all');
    setConfiguredOnly(false);
    setCollapsedSections(new Set());
    setActiveAssistEventName(eventName);
  }, [
    contract?.events,
    eventAssistOpenRequest?.eventName,
    eventAssistOpenRequest?.requestId,
    showPageEvents,
  ]);

  useEffect(() => {
    if (!showPageEvents || !schema) {
      setWatcherWarnings([]);
      return;
    }
    const warnings: string[] = [];
    const methodMap = schema.methods ?? {};
    const watchers = schema.watchers ?? [];
    const duplicateSet = new Set<string>();
    watchers.forEach((watcher, index) => {
      if (watcher.enabled === false) {
        return;
      }
      const methodName = normalizeWatcherMethod(watcher);
      const sources = normalizeWatcherSources(watcher);
      if (!methodName || sources.length === 0) {
        return;
      }
      const methodBody = methodMap[methodName]?.body;
      sources.forEach((sourcePath) => {
        const duplicateKey = `${sourcePath}::${methodName}`;
        if (duplicateSet.has(duplicateKey)) {
          warnings.push(
            t('pageEvents.warningDuplicate', {
              index: index + 1,
              sourcePath,
              methodName,
            }),
          );
        } else {
          duplicateSet.add(duplicateKey);
        }
        if (hasMethodWriteToPath(methodBody, sourcePath)) {
          warnings.push(
            t('pageEvents.warningSelfLoop', {
              index: index + 1,
              sourcePath,
              methodName,
            }),
          );
        }
      });
    });
    setWatcherWarnings(warnings);
  }, [schema, showPageEvents, t]);

  if (showPageEvents) {
    if (!schema || !onPatchSchema) {
      return (
        <div className="p-4 text-[12px] text-text-secondary">
          {t('panel.selectNodeFirstCanvas')}
        </div>
      );
    }
    const lifecycle = schema.lifecycle ?? {};
    const watchers = schema.watchers ?? [];
    const lifecycleMeta = schema.lifecycleMeta ?? {};
    const searchQuery = normalizeSearchText(searchValue);
    const pageName = schema.name ?? schema.id ?? 'HomePage';
    const pageActiveFilter =
      activeEventFilter === 'lifecycle' || activeEventFilter === 'watchers'
        ? activeEventFilter
        : 'all';
    const isSectionOpen = (sectionId: EventSectionId) => !collapsedSections.has(sectionId);
    const toggleSection = (sectionId: EventSectionId) => {
      setCollapsedSections((current) => {
        const next = new Set(current);
        if (next.has(sectionId)) {
          next.delete(sectionId);
        } else {
          next.add(sectionId);
        }
        return next;
      });
    };
    const patchLifecycle = (key: LifecycleName, methodName: string) => {
      const trimmed = methodName.trim();
      const nextLifecycle: LifecycleDef = {
        ...lifecycle,
      };
      if (!trimmed) {
        delete nextLifecycle[key];
      } else {
        nextLifecycle[key] = [{ type: 'callMethod', name: trimmed }];
      }
      onPatchSchema({
        lifecycle: nextLifecycle,
      });
    };
    const patchLifecycleEnabled = (key: LifecycleName, enabled: boolean) => {
      onPatchSchema({
        lifecycleMeta: buildLifecycleMetaPatch(lifecycleMeta, key, enabled),
      });
    };

    const patchWatcherAt = (index: number, updater: (watcher: WatcherDef) => WatcherDef) => {
      const current = watchers[index] ?? {
        id: `watcher-${Date.now()}-${index}`,
        ...buildWatcherSourcePatch([]),
        methodName: '',
        enabled: true,
      };
      const nextWatchers = watchers.slice();
      const baseWatcher = watchers[index] ?? current;
      const nextWatcher = updater(baseWatcher);
      if (isSameValue(baseWatcher, nextWatcher)) {
        return;
      }
      nextWatchers[index] = nextWatcher;
      onPatchSchema({ watchers: nextWatchers });
    };

    const addWatcher = () => {
      setConfirmingWatcherDeleteIndex(null);
      const nextWatchers = [
        ...watchers,
        {
          id: `watcher-${Date.now()}`,
          ...buildWatcherSourcePatch([]),
          methodName: '',
          enabled: true,
        } satisfies WatcherDef,
      ];
      onPatchSchema({ watchers: nextWatchers });
    };

    const removeWatcher = (index: number) => {
      setConfirmingWatcherDeleteIndex(null);
      const nextWatchers = watchers.filter((_, watcherIndex) => watcherIndex !== index);
      onPatchSchema({ watchers: nextWatchers });
    };
    const lifecycleRows = LIFECYCLE_EVENT_CONFIG.map(({ key, Icon, descriptionKey }) => {
      const action = lifecycle[key]?.[0];
      const methodValue =
        action?.type === 'callMethod' && typeof action.name === 'string' ? action.name : '';
      return {
        key,
        Icon,
        descriptionKey,
        methodValue,
        enabled: isLifecycleEnabled(lifecycleMeta, key),
        configured: Boolean(methodValue) || lifecycleMeta[key]?.enabled === false,
      };
    });
    const filteredLifecycleRows = lifecycleRows.filter((row) => {
      if (pageActiveFilter !== 'all' && pageActiveFilter !== 'lifecycle') {
        return false;
      }
      if (configuredOnly && !row.configured) {
        return false;
      }
      return matchesSearch([row.key, t(`pageEvents.${row.key}`), row.methodValue], searchQuery);
    });
    const watcherRows = watchers.map((watcher, index) => {
      const sources = normalizeWatcherSources(watcher);
      const methodName = normalizeWatcherMethod(watcher);
      return {
        watcher,
        index,
        sources,
        methodName,
        configured: sources.length > 0 || Boolean(methodName) || watcher.enabled === false,
      };
    });
    const filteredWatchers = watcherRows.filter(({ sources, methodName, index, configured }) => {
      if (pageActiveFilter !== 'all' && pageActiveFilter !== 'watchers') {
        return false;
      }
      if (configuredOnly && !configured) {
        return false;
      }
      return matchesSearch(
        [t('pageEvents.watcherTitle', { index: index + 1 }), ...sources, methodName],
        searchQuery,
      );
    });
    const shouldShowLifecycleGroup = pageActiveFilter === 'all' || pageActiveFilter === 'lifecycle';
    const shouldShowWatcherGroup = pageActiveFilter === 'all' || pageActiveFilter === 'watchers';

    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-2 text-text-primary">
        <EventInspectorToolbar
          currentLabel={t('pageEvents.currentPage')}
          currentName={pageName}
          searchValue={searchValue}
          configuredOnly={configuredOnly}
          filterOptions={PAGE_EVENT_FILTER_OPTIONS}
          activeFilter={pageActiveFilter}
          onSearchChange={setSearchValue}
          onConfiguredOnlyChange={setConfiguredOnly}
          onFilterChange={setActiveEventFilter}
        />

        {shouldShowLifecycleGroup ? (
          <div className="flex flex-col gap-2 rounded border border-border p-2">
            <label className="text-[12px]">{t('pageEvents.workspaceTitle')}</label>
            <ExpressionInput
              value={typeof schema.workspace?.title === 'string' ? schema.workspace.title : ''}
              ariaLabel={t('pageEvents.workspaceTitle')}
              onChange={(value) =>
                onPatchSchema({ workspace: { ...schema.workspace, title: value } })
              }
            />
            <label className="text-[12px]">{t('pageEvents.workspaceDirty')}</label>
            <ExpressionInput
              value={typeof schema.workspace?.dirty === 'string' ? schema.workspace.dirty : ''}
              ariaLabel={t('pageEvents.workspaceDirty')}
              onChange={(value) =>
                onPatchSchema({ workspace: { ...schema.workspace, dirty: value || false } })
              }
            />
          </div>
        ) : null}
        {shouldShowLifecycleGroup ? (
          <EventSettingGroup
            title={t('pageEvents.lifecycleTitle')}
            Icon={Box}
            summary={formatEventCount(lifecycleRows.length)}
            open={isSectionOpen('lifecycle')}
            onToggle={() => toggleSection('lifecycle')}
          >
            <EventGroupBody>
              {filteredLifecycleRows.length === 0 ? (
                <EventEmptyState>{t('pageEvents.noSearchResults')}</EventEmptyState>
              ) : null}
              {filteredLifecycleRows.map(({ key, Icon, descriptionKey, enabled, methodValue }) => (
                <EventSettingRow
                  key={key}
                  Icon={Icon}
                  title={t(`pageEvents.${key}`)}
                  description={t(descriptionKey)}
                  enabled={enabled}
                  enabledAriaLabel={`${key} lifecycle handler ${t('pageEvents.enabled')}`}
                  methodValue={methodValue}
                  methods={availableMethods}
                  methodAriaLabel={`${key} lifecycle handler`}
                  onEnabledChange={(enabled) => patchLifecycleEnabled(key, enabled)}
                  onMethodChange={(methodName) => patchLifecycle(key, methodName)}
                />
              ))}
            </EventGroupBody>
          </EventSettingGroup>
        ) : null}

        {shouldShowWatcherGroup ? (
          <EventSettingGroup
            title={t('pageEvents.watchersTitle')}
            Icon={MousePointer2}
            summary={formatEventCount(watchers.length)}
            open={isSectionOpen('watchers')}
            onToggle={() => toggleSection('watchers')}
            action={
              <button
                type="button"
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-border-ide bg-bg-sidebar px-2 text-[11px] text-text-secondary transition-colors hover:border-primary/30 hover:text-text-primary"
                onClick={addWatcher}
              >
                {t('pageEvents.addWatcher')}
              </button>
            }
          >
            <EventGroupBody>
              {watchers.length === 0 ? (
                <EventEmptyState>{t('pageEvents.emptyWatchers')}</EventEmptyState>
              ) : null}
              {watchers.length > 0 && filteredWatchers.length === 0 ? (
                <EventEmptyState>{t('pageEvents.noSearchResults')}</EventEmptyState>
              ) : null}

              {filteredWatchers.map(({ watcher, index, sources, methodName }) => {
                const watcherRowKey = resolveWatcherRowKey(watcher, index);
                return (
                  <WatcherEventRow
                    key={watcherRowKey}
                    schema={schema}
                    sources={sources}
                    enabled={watcher.enabled !== false}
                    enabledAriaLabel={`watcher-${index + 1}-handler ${t('pageEvents.enabled')}`}
                    methodValue={methodName}
                    methods={availableMethods}
                    sourceAriaLabel={`watcher-${index + 1}-sources`}
                    methodAriaLabel={`watcher-${index + 1}-handler`}
                    onEnabledChange={(checked) => {
                      patchWatcherAt(index, (current) => ({
                        ...current,
                        enabled: checked,
                      }));
                    }}
                    onMethodChange={(nextMethod) => {
                      patchWatcherAt(index, (current) => ({
                        ...current,
                        methodName: nextMethod,
                        handler: nextMethod ? [{ type: 'callMethod', name: nextMethod }] : [],
                      }));
                    }}
                    onSourceChange={(nextSources) => {
                      patchWatcherAt(index, (current) => ({
                        ...current,
                        ...buildWatcherSourcePatch(nextSources),
                      }));
                    }}
                    deleteAriaLabel={t('pageEvents.deleteWatcherAriaLabel', { index: index + 1 })}
                    confirmingDelete={confirmingWatcherDeleteIndex === index}
                    onRequestDelete={() => {
                      setConfirmingWatcherDeleteIndex((current) =>
                        current === index ? null : index,
                      );
                    }}
                    onCancelDelete={() => setConfirmingWatcherDeleteIndex(null)}
                    onConfirmDelete={() => removeWatcher(index)}
                  />
                );
              })}

              {watcherWarnings.length > 0 ? (
                <div className="rounded border border-yellow-500/40 bg-yellow-500/10 p-2 text-[11px] text-yellow-300">
                  {watcherWarnings.map((warning, index) => (
                    <div key={`${warning}-${index}`}>{warning}</div>
                  ))}
                </div>
              ) : null}
            </EventGroupBody>
          </EventSettingGroup>
        ) : null}
      </div>
    );
  }

  if (!selectedNode) {
    return (
      <div className="p-4 text-[12px] text-text-secondary">{t('panel.selectNodeFirstCanvas')}</div>
    );
  }

  const eventRecord = selectedNode.events ?? {};
  const eventMeta = selectedNode.eventMeta ?? {};
  const contractEventNames = contract?.events ? Object.keys(contract.events) : [];
  const isModelComponent =
    selectedNode.component === 'Model' || contract?.componentType === 'Model';
  const schemaEventNames = Object.keys(eventRecord);
  const eventMetaNames = Object.keys(eventMeta);
  const eventNamesUnion = Array.from(
    new Set([...contractEventNames, ...schemaEventNames, ...eventMetaNames]),
  ).sort((a, b) => a.localeCompare(b));
  const hasContractEvents = contractEventNames.length > 0;
  const searchQuery = normalizeSearchText(searchValue);
  const componentActiveFilter =
    activeEventFilter === 'configured' || activeEventFilter === 'unconfigured'
      ? activeEventFilter
      : 'all';
  const isSectionOpen = (sectionId: EventSectionId) => !collapsedSections.has(sectionId);
  const toggleSection = (sectionId: EventSectionId) => {
    setCollapsedSections((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) {
        next.delete(sectionId);
      } else {
        next.add(sectionId);
      }
      return next;
    });
  };
  const componentEventRows = eventNamesUnion.map((eventName) => {
    const actions = eventRecord[eventName];
    const methodValue = readBoundMethodName(actions);
    const enabled = eventMeta[eventName]?.enabled !== false;
    const configured = isActionChainConfigured(actions) || eventMeta[eventName]?.enabled === false;
    const contractDescription =
      presentationContract?.events?.[eventName]?.description ??
      contract?.events?.[eventName]?.description;
    return {
      eventName,
      Icon: resolveComponentEventIcon(eventName),
      description: resolveComponentEventDescription(t, eventName, contractDescription),
      methodValue,
      enabled,
      configured,
    };
  });
  const filteredComponentEventRows = componentEventRows.filter(
    ({ eventName, methodValue, configured }) => {
      if (configuredOnly && !configured) {
        return false;
      }
      if (componentActiveFilter === 'configured' && !configured) {
        return false;
      }
      if (componentActiveFilter === 'unconfigured' && configured) {
        return false;
      }
      return matchesSearch([eventName, methodValue], searchQuery);
    },
  );
  const canUseEventAssists = Boolean(schema && selectedNode && onPatchEvents && onPatchSchema);
  const getComponentEventAssists = (eventName: string): EventAssist[] => {
    if (!canUseEventAssists || !schema || !selectedNode) {
      return [];
    }
    return getEventAssists({
      schema,
      selectedNode,
      ...(contract ? { contract } : {}),
      eventName,
    });
  };
  const activeEventAssists =
    activeAssistEventName && canUseEventAssists
      ? getComponentEventAssists(activeAssistEventName)
      : [];
  const applyComponentEventAssist = (assist: EventAssist, draft: EventAssistDraft) => {
    const result: EventAssistApplyResult = assist.apply(draft);
    if (result.schemaPatch && Object.keys(result.schemaPatch).length > 0) {
      onPatchSchema?.(result.schemaPatch);
    }
    if (result.propsPatch && Object.keys(result.propsPatch).length > 0) {
      onPatchProps?.(result.propsPatch);
    }
    if (result.eventsPatch && Object.keys(result.eventsPatch).length > 0) {
      onPatchEvents?.(result.eventsPatch);
    }
    if (result.navigateTarget) {
      if (onEventAssistNavigate) {
        onEventAssistNavigate(result.navigateTarget);
      } else {
        pluginContext?.notifications?.info?.(t('eventAssists.navigationUnavailable'));
      }
    }
    setActiveAssistEventName(null);
  };
  const addModelCustomEvent = () => {
    const eventName = normalizeModelCustomEventName(customEventInput);
    if (!eventName) {
      setCustomEventError(t('pageEvents.customEventInvalid'));
      return;
    }
    if (eventNamesUnion.includes(eventName)) {
      setCustomEventError(t('pageEvents.customEventDuplicate', { event: eventName }));
      return;
    }
    onPatchEvents?.({ [eventName]: [] });
    setCustomEventInput('');
    setCustomEventError('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-2 text-text-primary">
      <EventInspectorToolbar
        currentLabel={t('panel.currentNode')}
        currentName={selectedNode.component}
        currentId={selectedNode.id}
        searchValue={searchValue}
        configuredOnly={configuredOnly}
        filterOptions={COMPONENT_EVENT_FILTER_OPTIONS}
        activeFilter={componentActiveFilter}
        onSearchChange={setSearchValue}
        onConfiguredOnlyChange={setConfiguredOnly}
        onFilterChange={setActiveEventFilter}
      />

      <EventSettingGroup
        title={t('pageEvents.componentEvents')}
        Icon={MousePointer2}
        summary={formatEventCount(componentEventRows.length)}
        open={isSectionOpen('componentEvents')}
        onToggle={() => toggleSection('componentEvents')}
        action={
          isModelComponent ? (
            <div className="flex min-w-0 items-center gap-1">
              <input
                aria-label={t('pageEvents.customEventName')}
                value={customEventInput}
                placeholder={t('pageEvents.customEventPlaceholder')}
                onChange={(event) => {
                  setCustomEventInput(event.target.value);
                  setCustomEventError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addModelCustomEvent();
                  }
                }}
                className="h-6 w-28 min-w-0 rounded border border-border-ide bg-bg-canvas px-2 text-[11px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
              />
              <button
                type="button"
                aria-label={t('pageEvents.addCustomEvent')}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-border-ide bg-bg-sidebar px-2 text-[11px] text-text-secondary transition-colors hover:border-primary/30 hover:text-text-primary"
                onClick={addModelCustomEvent}
              >
                <Plus size={12} />
                {t('pageEvents.addCustomEvent')}
              </button>
            </div>
          ) : !hasContractEvents ? (
            <button
              type="button"
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-border-ide bg-bg-sidebar px-2 text-[11px] text-text-secondary transition-colors hover:border-primary/30 hover:text-text-primary"
              onClick={() => {
                if (eventRecord.onClick) {
                  setActiveAssistEventName('onClick');
                  return;
                }
                onPatchEvents?.({ onClick: [] });
                setActiveAssistEventName('onClick');
              }}
            >
              {t('pageEvents.addOnClick')}
            </button>
          ) : null
        }
      >
        <EventGroupBody>
          {customEventError ? (
            <div
              role="alert"
              className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-400"
            >
              {customEventError}
            </div>
          ) : null}
          {componentEventRows.length === 0 ? (
            <EventEmptyState>{t('empty.noEvents')}</EventEmptyState>
          ) : null}
          {componentEventRows.length > 0 && filteredComponentEventRows.length === 0 ? (
            <EventEmptyState>{t('pageEvents.noSearchResults')}</EventEmptyState>
          ) : null}
          {filteredComponentEventRows.map(
            ({ eventName, Icon, description, methodValue, enabled }) => {
              const assistCount = getComponentEventAssists(eventName).length;
              return (
                <EventSettingRow
                  key={eventName}
                  Icon={Icon}
                  title={eventName}
                  description={description}
                  enabled={enabled}
                  enabledAriaLabel={`${eventName} event handler ${t('pageEvents.enabled')}`}
                  methodValue={methodValue}
                  methods={availableMethods}
                  methodAriaLabel={`${eventName} method bind`}
                  assistCount={assistCount}
                  assistAriaLabel={t('eventAssists.openForEvent', { event: eventName })}
                  {...(assistCount > 0
                    ? {
                        onOpenAssist: () => setActiveAssistEventName(eventName),
                      }
                    : {})}
                  {...(onPatchEventMeta
                    ? {
                        onEnabledChange: (checked: boolean) => {
                          onPatchEventMeta({ [eventName]: { enabled: checked } });
                        },
                      }
                    : {})}
                  onMethodChange={(method) => {
                    const methodName = method.trim();
                    const nextChain = methodName ? [{ type: 'callMethod', name: methodName }] : [];
                    onPatchEvents?.({ [eventName]: nextChain });
                  }}
                />
              );
            },
          )}
        </EventGroupBody>
      </EventSettingGroup>
      <EventAssistDialog
        eventName={activeAssistEventName}
        assists={activeEventAssists}
        schema={schema}
        pluginContext={pluginContext}
        onApply={applyComponentEventAssist}
        onClose={() => setActiveAssistEventName(null)}
      />
    </div>
  );
}

interface LogicSetterProps {
  selectedNode?: SchemaNode;
  schema?: PageSchema;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchColumns?: (columns: unknown[]) => void;
  mode?: 'full' | 'props-json-only';
}

function PropsJsonSetter({
  selectedNode,
  onPatchProps,
  onPatchColumns,
}: {
  selectedNode?: SchemaNode;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchColumns?: (columns: unknown[]) => void;
}) {
  const { t } = useTranslation('pluginSetter');
  const [propsJsonDraft, setPropsJsonDraft] = useState('{}');
  const [propsJsonError, setPropsJsonError] = useState<string | undefined>(undefined);

  useEffect(() => {
    const propsForJson: Record<string, unknown> = {
      ...(selectedNode?.props ?? {}),
    };
    if (selectedNode?.component === 'Table' && Array.isArray(selectedNode.columns)) {
      propsForJson.columns = selectedNode.columns;
    }
    setPropsJsonDraft(formatJsonValue(propsForJson));
    setPropsJsonError(undefined);
  }, [selectedNode?.id, selectedNode?.props, selectedNode?.columns]);

  if (!selectedNode) {
    return null;
  }

  return (
    <SetterGroup title={t('panel.advancedProps')}>
      <div className="overflow-hidden rounded border border-border-ide bg-bg-canvas">
        <div className="flex h-9 items-center gap-2 border-b border-border-ide/60 px-2">
          <Code size={14} className="shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-text-primary">
            {t('props.jsonTitle')}
          </span>
        </div>
        <div className="flex flex-col gap-2 p-2">
          <textarea
            aria-label={t('ui.propsJson')}
            value={propsJsonDraft}
            onChange={(event) => setPropsJsonDraft(event.target.value)}
            onBlur={(event) => {
              try {
                const patch = parsePropsPatch(event.target.value);
                if (
                  selectedNode.component === 'Table' &&
                  Object.prototype.hasOwnProperty.call(patch, 'columns')
                ) {
                  const columnsValue = patch.columns;
                  if (!Array.isArray(columnsValue)) {
                    throw new Error(t('errors.propsColumnsMustBeArray'));
                  }
                  if (onPatchColumns) {
                    onPatchColumns(columnsValue as unknown[]);
                    delete patch.columns;
                  }
                }
                if (Object.keys(patch).length > 0) {
                  onPatchProps?.(patch);
                }
                setPropsJsonError(undefined);
              } catch (err) {
                const message =
                  err instanceof Error ? err.message : t('errors.propsJsonParseFailed');
                setPropsJsonError(message);
              }
            }}
            className="w-full min-h-[140px] bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
          />
          {propsJsonError ? <div className="text-[11px] text-red-400">{propsJsonError}</div> : null}
          <div className="text-[11px] text-text-secondary">{t('props.batchEditHint')}</div>
        </div>
      </div>
    </SetterGroup>
  );
}

function formatLogicFieldValue(value: unknown): string {
  if (value == null) {
    return '';
  }
  if (typeof value === 'string') {
    return value;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function normalizeLogicTextValue(raw: string): string | null {
  const trimmed = raw.trim();
  return trimmed ? trimmed : null;
}

function getLoopDirective(value: unknown): LoopDirective | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  return value as LoopDirective;
}

function buildLoopPatch(
  selectedNode: SchemaNode | undefined,
  patch: Partial<LoopDirective>,
): LoopDirective {
  return {
    ...(getLoopDirective(selectedNode?.loop) ?? { data: '' }),
    ...patch,
  };
}

interface LogicExpressionFieldProps {
  label: string;
  description: string;
  value: unknown;
  schema?: PageSchema | undefined;
  icon: EventIcon;
  placeholder: string;
  onCommit: (value: string | null) => void;
}

function LogicExpressionField({
  label,
  description,
  value,
  schema,
  icon: Icon,
  placeholder,
  onCommit,
}: LogicExpressionFieldProps) {
  const displayValue = formatLogicFieldValue(value);
  const [draft, setDraft] = useState(displayValue);

  useEffect(() => {
    setDraft(displayValue);
  }, [displayValue]);

  const commitDraft = () => {
    onCommit(normalizeLogicTextValue(draft));
  };

  return (
    <div className="rounded border border-border-ide/70 bg-bg-sidebar px-2 py-1.5">
      <div className="mb-1 flex min-w-0 items-start gap-1.5">
        <Icon size={14} className="mt-0.5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="text-[12px] font-semibold leading-4 text-text-primary">{label}</div>
          <div className="truncate text-[11px] leading-4 text-text-secondary">{description}</div>
        </div>
      </div>
      <div
        onInputCapture={(event) => {
          const target = event.target;
          if (!(target instanceof HTMLElement)) {
            return;
          }
          if (!target.classList.contains('expression-editor__editable')) {
            return;
          }
          if (target.querySelector('.expression-pill')) {
            return;
          }
          setDraft(target.textContent ?? '');
        }}
      >
        <ExpressionInput
          value={draft}
          ariaLabel={label}
          schema={schema}
          placeholder={placeholder}
          singleLine={true}
          onChange={setDraft}
          onBlur={commitDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitDraft();
            }
          }}
          className={`logic-expression-input w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS}`}
        />
      </div>
    </div>
  );
}

interface LogicTextFieldProps {
  label: string;
  value: unknown;
  placeholder: string;
  disabled?: boolean;
  onCommit: (value: string | null) => void;
}

function LogicTextField({
  label,
  value,
  placeholder,
  disabled = false,
  onCommit,
}: LogicTextFieldProps) {
  const displayValue = formatLogicFieldValue(value);
  const [draft, setDraft] = useState(displayValue);

  useEffect(() => {
    setDraft(displayValue);
  }, [displayValue]);

  const commitDraft = () => {
    onCommit(normalizeLogicTextValue(draft));
  };

  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] uppercase text-text-secondary">{label}</span>
      <input
        aria-label={label}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commitDraft}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commitDraft();
          }
        }}
        className="h-7 w-full min-w-0 rounded border border-border-ide bg-bg-sidebar px-2 text-[12px] text-text-primary outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-55"
      />
    </label>
  );
}

function LogicSetter({
  selectedNode,
  schema,
  onPatchLogic,
  onPatchProps,
  onPatchColumns,
  mode = 'full',
}: LogicSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [logicOpen, setLogicOpen] = useState(true);
  const loop = getLoopDirective(selectedNode?.loop);
  const nodeName = selectedNode?.component ?? t('panel.selectNodeFirstCanvas');

  useEffect(() => {
    setLogicOpen(true);
  }, [selectedNode?.id]);

  if (mode === 'props-json-only') {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-2 text-text-primary">
        <PropsJsonSetter
          {...(selectedNode ? { selectedNode } : {})}
          {...(onPatchProps ? { onPatchProps } : {})}
          {...(onPatchColumns ? { onPatchColumns } : {})}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-2 text-text-primary">
      <div className="flex min-w-0 items-center gap-1.5 rounded border border-border-ide/70 bg-bg-canvas px-2 py-1 text-[11px] leading-[15px] text-text-secondary">
        <span className="shrink-0 text-text-muted">{t('panel.currentNode')}</span>
        <span className="min-w-0 truncate text-text-primary" title={nodeName}>
          {nodeName}
        </span>
        {selectedNode?.id ? (
          <span className="min-w-0 truncate" title={selectedNode.id}>
            ID: {selectedNode.id}
          </span>
        ) : null}
      </div>

      <EventSettingGroup
        title={t('logic.conditionsTitle')}
        Icon={Shield}
        summary={formatEventCount(
          [selectedNode?.if, selectedNode?.show, loop?.data].filter((value) => value !== undefined)
            .length,
        )}
        open={logicOpen}
        onToggle={() => setLogicOpen((current) => !current)}
      >
        <EventGroupBody>
          <LogicExpressionField
            label="if"
            description={t('logic.ifDescription')}
            value={selectedNode?.if}
            schema={schema}
            icon={Link2}
            placeholder={t('logic.ifPlaceholder')}
            onCommit={(value) => onPatchLogic?.({ if: value })}
          />
          <LogicExpressionField
            label="show"
            description={t('logic.showDescription')}
            value={selectedNode?.show}
            schema={schema}
            icon={Link2}
            placeholder={t('logic.showPlaceholder')}
            onCommit={(value) => onPatchLogic?.({ show: value })}
          />
          <LogicExpressionField
            label="loop.data"
            description={t('logic.loopDataDescription')}
            value={loop?.data}
            schema={schema}
            icon={ArrowUpDown}
            placeholder={t('logic.loopDataPlaceholder')}
            onCommit={(value) => {
              if (value == null) {
                onPatchLogic?.({ loop: null });
                return;
              }
              onPatchLogic?.({ loop: buildLoopPatch(selectedNode, { data: value }) });
            }}
          />
          <div className="grid min-w-0 grid-cols-1 gap-2 rounded border border-border-ide/70 bg-bg-sidebar px-2 py-1.5 sm:grid-cols-3">
            <LogicTextField
              label="itemKey"
              value={loop?.itemKey}
              placeholder={t('logic.itemKeyPlaceholder')}
              disabled={!loop}
              onCommit={(value) => {
                if (!loop && value == null) {
                  return;
                }
                const nextLoop = buildLoopPatch(selectedNode, {});
                if (value == null) {
                  delete nextLoop.itemKey;
                } else {
                  nextLoop.itemKey = value;
                }
                onPatchLogic?.({ loop: nextLoop });
              }}
            />
            <LogicTextField
              label="indexKey"
              value={loop?.indexKey}
              placeholder={t('logic.indexKeyPlaceholder')}
              disabled={!loop}
              onCommit={(value) => {
                if (!loop && value == null) {
                  return;
                }
                const nextLoop = buildLoopPatch(selectedNode, {});
                if (value == null) {
                  delete nextLoop.indexKey;
                } else {
                  nextLoop.indexKey = value;
                }
                onPatchLogic?.({ loop: nextLoop });
              }}
            />
            <LogicTextField
              label="key"
              value={loop?.key}
              placeholder={t('logic.keyPlaceholder')}
              disabled={!loop}
              onCommit={(value) => {
                if (!loop && value == null) {
                  return;
                }
                const nextLoop = buildLoopPatch(selectedNode, {});
                if (value == null) {
                  delete nextLoop.key;
                } else {
                  nextLoop.key = value;
                }
                onPatchLogic?.({ loop: nextLoop });
              }}
            />
          </div>
          {!loop ? (
            <div className="text-[11px] text-text-secondary">{t('logic.loopMetaDisabledHint')}</div>
          ) : null}
        </EventGroupBody>
      </EventSettingGroup>

      <PropsJsonSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(onPatchProps ? { onPatchProps } : {})}
        {...(onPatchColumns ? { onPatchColumns } : {})}
      />
    </div>
  );
}

function SetterGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[11px] font-bold text-text-secondary uppercase mb-2">{title}</h3>
      <div className="flex flex-col gap-2">{children}</div>
    </div>
  );
}

function resolveCodeLanguageSourceKey(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (isRecord(value)) {
    const recordValue = value.value;
    if (
      typeof recordValue === 'string' ||
      typeof recordValue === 'number' ||
      typeof recordValue === 'boolean'
    ) {
      return String(recordValue);
    }
  }
  return undefined;
}

function resolveCodeLanguage(
  setterConfig: ContractPropSetterConfig | undefined,
  propValues: Record<string, unknown> | undefined,
): string {
  const staticLanguage = setterConfig?.language?.trim();
  const languageFrom = setterConfig?.languageFrom;
  if (languageFrom?.field) {
    const sourceKey = resolveCodeLanguageSourceKey(propValues?.[languageFrom.field]);
    const mappedLanguage = sourceKey ? languageFrom.map?.[sourceKey]?.trim() : undefined;
    const fallbackLanguage = languageFrom.fallback?.trim();
    return mappedLanguage || fallbackLanguage || staticLanguage || 'plaintext';
  }
  return staticLanguage || 'plaintext';
}

interface CodeDialogFieldProps {
  id?: string;
  ariaLabel: string;
  value: string;
  language: string;
  title: React.ReactNode;
  placeholder?: string | undefined;
  readOnly?: boolean;
  controlClassName: string;
  expressionClassName?: string;
  onCommit?: (next: string) => void;
}

function CodeDialogField({
  id,
  ariaLabel,
  value,
  language,
  title,
  placeholder,
  readOnly = false,
  controlClassName,
  expressionClassName = '',
  onCommit,
}: CodeDialogFieldProps) {
  const [open, setOpen] = useState(false);
  const previewRef = useRef<HTMLTextAreaElement | null>(null);
  const suppressNextFocusRef = useRef(false);
  const suppressFocusTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (suppressFocusTimerRef.current !== undefined) {
        window.clearTimeout(suppressFocusTimerRef.current);
      }
    };
  }, []);

  const suppressFocusRestore = () => {
    if (typeof window === 'undefined') {
      return;
    }
    suppressNextFocusRef.current = true;
    previewRef.current?.blur();
    if (suppressFocusTimerRef.current !== undefined) {
      window.clearTimeout(suppressFocusTimerRef.current);
    }
    suppressFocusTimerRef.current = window.setTimeout(() => {
      suppressNextFocusRef.current = false;
      suppressFocusTimerRef.current = undefined;
    }, 600);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      suppressFocusRestore();
    }
  };

  const openPreviewDialog = (openDialog: () => void) => {
    if (open || suppressNextFocusRef.current) {
      previewRef.current?.blur();
      return;
    }
    openDialog();
  };

  return (
    <MonacoDialog
      value={value}
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      language={language}
      width="calc(100vw - 64px)"
      height="calc(100vh - 220px)"
      readOnly={readOnly}
      autoFocusEditor
      formatCode={formatCode}
      onConfirm={(nextValue) => {
        if (!readOnly) {
          onCommit?.(nextValue);
        }
      }}
      trigger={(props) => (
        <textarea
          ref={previewRef}
          id={id}
          aria-label={ariaLabel}
          value={props.value}
          readOnly
          rows={3}
          placeholder={placeholder}
          onFocus={() => openPreviewDialog(props.openDialog)}
          onClick={() => openPreviewDialog(props.openDialog)}
          className={`flex-1 min-h-[80px] cursor-pointer resize-y bg-bg-canvas border rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:ring-1 w-full min-w-0 ${controlClassName} ${expressionClassName}`}
        />
      )}
    />
  );
}

interface PropertyFieldProps {
  label: string;
  hideLabel?: boolean;
  propKey?: string; // 原始英文属性名，用于 hover tooltip
  value: unknown;
  schema?: PageSchema | undefined;
  controlType?: PropControlType;
  options?: ContractProp['enum'];
  setterConfig?: ContractPropSetterConfig;
  enumVisibilityContext?: ContractPropVisibilityContext | undefined;
  propValues?: Record<string, unknown> | undefined;
  pluginContext?: PluginContext;
  preferButtonGroup?: boolean;
  isColor?: boolean;
  isExpression?: boolean;
  required?: boolean;
  description?: string;
  error?: string;
  canReset?: boolean;
  readOnly?: boolean;
  onReset?: () => void;
  onChange?: (next: unknown) => void;
  onCommit?: (next: unknown) => void;
}

function PropertyField({
  label,
  hideLabel = false,
  propKey,
  value,
  schema,
  controlType = 'input',
  options = [],
  setterConfig,
  enumVisibilityContext,
  propValues,
  pluginContext,
  preferButtonGroup = false,
  isColor = false,
  isExpression = false,
  required = false,
  description,
  error,
  canReset = false,
  readOnly = false,
  onReset,
  onChange,
  onCommit,
}: PropertyFieldProps) {
  const { t } = useTranslation('pluginSetter');
  // 使用翻译后的标签，若没有翻译则回退到原始 label
  const displayLabel = t(`propLabels.${label}`, label);
  const inputId = `setter-${label}`;
  const ariaLabel = propKey ?? label;
  const displayValue = typeof value === 'boolean' ? String(value) : formatValue(value, '');
  const expressionDraftRef = React.useRef(displayValue);
  useEffect(() => {
    expressionDraftRef.current = displayValue;
  }, [displayValue]);
  const isCommandSelect = setterConfig?.type === 'commandEnum';
  const commandId = isCommandSelect ? setterConfig.commandId?.trim() : undefined;
  const commandPayloadKey = React.useMemo(() => {
    if (!isCommandSelect) {
      return '';
    }
    try {
      return JSON.stringify(setterConfig.commandPayload ?? null);
    } catch {
      return '__unserializable__';
    }
  }, [isCommandSelect, setterConfig?.commandPayload]);
  const commandPayload = React.useMemo<Record<string, unknown> | undefined>(() => {
    if (!isCommandSelect || !setterConfig?.commandPayload) {
      return undefined;
    }
    return setterConfig.commandPayload;
  }, [commandPayloadKey, isCommandSelect, setterConfig?.commandPayload]);
  const executeCommand = pluginContext?.commands?.execute;
  const commandCacheKey = React.useMemo(
    () => createCommandEnumCacheKey(commandId, commandPayloadKey),
    [commandId, commandPayloadKey],
  );
  const [commandResult, setCommandResult] = useState<ContractCommandEnumResult>(() =>
    commandCacheKey
      ? (commandEnumResultCache.get(commandCacheKey) ?? { options: [] })
      : { options: [] },
  );
  const [commandLoading, setCommandLoading] = useState(false);
  const [commandError, setCommandError] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!isCommandSelect) {
      setCommandResult({ options: [] });
      setCommandLoading(false);
      setCommandError(undefined);
      return;
    }
    if (!commandId) {
      setCommandResult({ options: [] });
      setCommandLoading(false);
      setCommandError(t('errors.commandEnumMissingCommandId'));
      return;
    }
    if (!executeCommand) {
      setCommandResult({ options: [] });
      setCommandLoading(false);
      setCommandError(t('errors.commandEnumCommandUnavailable'));
      return;
    }

    const cachedResult = commandCacheKey ? commandEnumResultCache.get(commandCacheKey) : undefined;
    let cancelled = false;
    if (cachedResult) {
      setCommandResult(cachedResult);
    }
    setCommandLoading(!cachedResult);
    setCommandError(undefined);
    Promise.resolve()
      .then(() => executeCommand(commandId, commandPayload))
      .then((result) => {
        if (cancelled) {
          return;
        }
        const normalizedResult = normalizeCommandEnumResult(result);
        if (commandCacheKey) {
          commandEnumResultCache.set(commandCacheKey, normalizedResult);
        }
        setCommandResult(normalizedResult);
      })
      .catch((reason: unknown) => {
        if (cancelled) {
          return;
        }
        if (!cachedResult) {
          setCommandResult({ options: [] });
        }
        setCommandError(
          reason instanceof Error && reason.message
            ? reason.message
            : t('errors.commandEnumRequestFailed'),
        );
      })
      .finally(() => {
        if (!cancelled) {
          setCommandLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    commandCacheKey,
    commandId,
    commandPayload,
    commandPayloadKey,
    executeCommand,
    isCommandSelect,
    t,
  ]);

  const selectOptions = React.useMemo<SelectOption[]>(() => {
    const normalized = isCommandSelect
      ? commandResult.options.map((item) => ({
          domValue: encodeEnumDomValue(item.value),
          rawValue: item.value,
          label: item.label,
          ...(item.groupLabel ? { groupLabel: item.groupLabel } : {}),
          ...(item.disabled === true ? { disabled: true } : {}),
        }))
      : Array.isArray(options)
        ? normalizeStaticSelectOptions(t, propKey ?? label, options, enumVisibilityContext)
        : [];

    if (
      isEnumPrimitiveValue(value) &&
      !(isCommandSelect && value === '') &&
      !normalized.some((option) => areEnumValuesEqual(option.rawValue, value)) &&
      !isHiddenStaticEnumValue(value, options, enumVisibilityContext)
    ) {
      normalized.unshift({
        domValue: encodeEnumDomValue(value),
        rawValue: value,
        label: isCommandSelect
          ? String(value)
          : t(`propEnumLabels.${propKey ?? label}.${String(value)}`, String(value)),
      });
    }
    if (Array.isArray(value)) {
      value.forEach((item) => {
        if (
          isEnumPrimitiveValue(item) &&
          !normalized.some((option) => areEnumValuesEqual(option.rawValue, item)) &&
          !isHiddenStaticEnumValue(item, options, enumVisibilityContext)
        ) {
          normalized.push({
            domValue: encodeEnumDomValue(item),
            rawValue: item,
            label: isCommandSelect
              ? String(item)
              : t(`propEnumLabels.${propKey ?? label}.${String(item)}`, String(item)),
          });
        }
      });
    }

    return normalized;
  }, [
    commandResult.options,
    enumVisibilityContext,
    isCommandSelect,
    label,
    options,
    propKey,
    t,
    value,
  ]);
  const groupedSelectOptions = React.useMemo(() => {
    const ungrouped: SelectOption[] = [];
    const groups = new Map<string, SelectOption[]>();
    for (const option of selectOptions) {
      if (!option.groupLabel) {
        ungrouped.push(option);
        continue;
      }
      const group = groups.get(option.groupLabel) ?? [];
      group.push(option);
      groups.set(option.groupLabel, group);
    }
    return {
      ungrouped,
      groups: Array.from(groups.entries()),
    };
  }, [selectOptions]);
  const selectedOption = selectOptions.find((option) => areEnumValuesEqual(option.rawValue, value));
  const selectedOptionValue =
    selectedOption?.domValue ??
    (isEnumPrimitiveValue(value) && !(isCommandSelect && value === '')
      ? encodeEnumDomValue(value)
      : '');
  const selectPlaceholder = isCommandSelect
    ? selectOptions.length === 0
      ? commandLoading
        ? t('props.commandEnumLoading')
        : commandError
          ? t('props.commandEnumLoadFailed')
          : t('empty.commandEnumOptions')
      : selectedOptionValue === ''
        ? t('props.commandEnumPlaceholder')
        : undefined
    : undefined;
  const commandSelectionMissing =
    isCommandSelect &&
    !commandLoading &&
    isEnumPrimitiveValue(value) &&
    value !== '' &&
    !commandResult.options.some((option) => areEnumValuesEqual(option.value, value));
  const showStaticDiagnostics = React.useContext(SetterDiagnosticPresentationContext);
  const derivedCommandError =
    commandError ??
    (!showStaticDiagnostics
      ? undefined
      : isCommandSelect && !commandLoading && required && commandResult.options.length === 0
        ? t('errors.commandEnumRequiredOptionsEmpty')
        : commandSelectionMissing
          ? t('errors.commandEnumSelectedValueMissing')
          : undefined);
  const fieldError = error ?? derivedCommandError;
  const useButtonGroup =
    controlType === 'select' &&
    preferButtonGroup &&
    !isCommandSelect &&
    selectOptions.length > 0 &&
    selectOptions.every((option) => !option.groupLabel);
  const enumListSelectedValues = Array.isArray(value)
    ? value.filter((item): item is EnumPrimitiveValue => isEnumPrimitiveValue(item))
    : [];
  const enumListSelectionMode: EnumListSelectionMode =
    setterConfig?.enumListSelectionMode === 'singlePerGroup' ? 'singlePerGroup' : 'multiple';
  const forceExpressionInput = setterConfig?.type === 'expression';
  const useExpressionInput =
    (isExpression || forceExpressionInput) &&
    (controlType === 'input' || controlType === 'textarea');
  const showExpressionBadge = isExpression || forceExpressionInput;
  const codeLanguage = resolveCodeLanguage(setterConfig, propValues);
  const labelClassName = `text-[10px] uppercase block mb-1 flex justify-between items-center whitespace-nowrap overflow-hidden ${
    fieldError ? 'text-red-500' : 'text-text-secondary'
  }`;
  const controlClassName = fieldError
    ? 'border-red-400/70 focus:border-red-500 focus:ring-red-500/20'
    : 'border-border-ide focus:border-primary/50 focus:ring-primary/20';
  return (
    <div className="flex flex-col">
      <label
        htmlFor={inputId}
        title={propKey ?? label}
        className={hideLabel ? 'sr-only' : labelClassName}
      >
        <span className="truncate flex items-center gap-1">
          {displayLabel}
          {required ? <span className="text-red-500"> *</span> : null}
          {description ? (
            <SetterHelpTooltip
              propName={propKey ?? label}
              description={t(`propDescriptions.${label}`, description)}
            />
          ) : null}
        </span>
        {showExpressionBadge ? (
          <span className="bg-yellow-500/20 text-yellow-500 rounded px-1 flex items-center gap-0.5 ml-2 shrink-0">
            <Link2 size={10} />
            <span className="text-[9px]">{t('props.expression')}</span>
          </span>
        ) : null}
        {canReset ? (
          <button
            type="button"
            aria-label={setterText('ui.resetLabel', { label: displayLabel })}
            onClick={onReset}
            className="ml-2 rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
          >
            {t('common.reset')}
          </button>
        ) : null}
      </label>
      <div
        className="flex items-center gap-2 group relative"
        onInputCapture={(event) => {
          if (!useExpressionInput) {
            return;
          }
          const target = event.target;
          if (!(target instanceof HTMLElement)) {
            return;
          }
          if (!target.classList.contains('expression-editor__editable')) {
            return;
          }
          if (target.querySelector('.expression-pill')) {
            return;
          }
          const nextValue = target.textContent ?? '';
          expressionDraftRef.current = nextValue;
          onChange?.(nextValue);
        }}
      >
        {isColor ? (
          <div
            className="w-4 h-4 rounded-sm border border-border-ide shrink-0"
            style={{ backgroundColor: displayValue }}
          />
        ) : null}

        {controlType === 'checkbox' ? (
          <BooleanSwitch
            ariaLabel={ariaLabel}
            checked={Boolean(value)}
            disabled={readOnly}
            hasError={Boolean(fieldError)}
            onChange={(checked) => {
              onChange?.(checked);
              onCommit?.(checked);
            }}
          />
        ) : null}

        {controlType === 'input' && !useExpressionInput ? (
          <input
            id={inputId}
            aria-label={ariaLabel}
            value={displayValue}
            readOnly={readOnly}
            onChange={(event) => onChange?.(event.target.value)}
            onBlur={(event) => onCommit?.(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                onCommit?.((event.target as HTMLInputElement).value);
              }
            }}
            className={`flex-1 w-full min-w-0 ${SETTER_TEXT_CONTROL_CLASS} ${controlClassName} ${
              showExpressionBadge
                ? 'font-mono text-yellow-400 border-yellow-500/50 bg-yellow-500/5'
                : ''
            }`}
          />
        ) : null}

        {controlType === 'input' && useExpressionInput ? (
          <ExpressionInput
            value={displayValue}
            ariaLabel={ariaLabel}
            schema={schema}
            singleLine={true}
            disabled={readOnly}
            onChange={(text) => {
              expressionDraftRef.current = text;
              onChange?.(text);
            }}
            onBlur={() => {
              onCommit?.(expressionDraftRef.current);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                onCommit?.(expressionDraftRef.current);
              }
            }}
            className={`flex-1 w-full min-w-0 ${SETTER_EXPRESSION_FOCUS_EXPAND_CLASS} ${fieldError ? 'border-red-400/70 ring-1 ring-red-500/20 rounded' : ''} ${
              showExpressionBadge
                ? 'font-mono text-yellow-400 border-yellow-500/50 bg-yellow-500/5'
                : ''
            }`}
          />
        ) : null}

        {controlType === 'number' ? (
          <input
            id={inputId}
            aria-label={ariaLabel}
            type="number"
            value={displayValue}
            readOnly={readOnly}
            onChange={(event) => onChange?.(event.target.value)}
            onBlur={(event) => onCommit?.(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                onCommit?.((event.target as HTMLInputElement).value);
              }
            }}
            className={`flex-1 w-full min-w-0 ${SETTER_TEXT_CONTROL_CLASS} ${controlClassName} ${
              showExpressionBadge
                ? 'font-mono text-yellow-400 border-yellow-500/50 bg-yellow-500/5'
                : ''
            }`}
          />
        ) : null}

        {controlType === 'select' && useButtonGroup ? (
          <div
            id={inputId}
            role="radiogroup"
            aria-label={ariaLabel}
            className={`flex h-6 flex-1 min-w-0 rounded border bg-bg-canvas p-0.5 ${controlClassName}`}
          >
            {selectOptions.map((opt) => {
              const checked = areEnumValuesEqual(opt.rawValue, value);
              return (
                <button
                  key={opt.domValue}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  disabled={readOnly || opt.disabled}
                  className={`min-w-0 flex-1 truncate rounded px-1.5 text-[10.5px] leading-4 transition-colors ${
                    checked
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                  onClick={() => {
                    onChange?.(opt.rawValue);
                    onCommit?.(opt.rawValue);
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        ) : null}

        {controlType === 'select' && !useButtonGroup ? (
          <select
            id={inputId}
            aria-label={ariaLabel}
            value={selectedOptionValue}
            disabled={readOnly || (isCommandSelect && commandLoading && selectOptions.length === 0)}
            onChange={(event) => {
              const nextOption = selectOptions.find(
                (option) => option.domValue === event.target.value,
              );
              const nextValue =
                nextOption?.rawValue ??
                selectOptions.find((option) => String(option.rawValue) === event.target.value)
                  ?.rawValue ??
                event.target.value;
              onChange?.(nextValue);
              onCommit?.(nextValue);
            }}
            className={`flex-1 w-full min-w-0 ${SETTER_SELECT_CONTROL_CLASS} ${controlClassName}`}
          >
            {selectPlaceholder ? (
              <option value="" disabled>
                {selectPlaceholder}
              </option>
            ) : null}
            {groupedSelectOptions.ungrouped.map((opt) => (
              <option key={opt.domValue} value={opt.domValue} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))}
            {groupedSelectOptions.groups.map(([groupLabel, groupOptions]) => (
              <optgroup key={groupLabel} label={groupLabel}>
                {groupOptions.map((opt) => (
                  <option key={opt.domValue} value={opt.domValue} disabled={opt.disabled}>
                    {opt.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        ) : null}

        {controlType === 'enumList' ? (
          <div
            id={inputId}
            role="group"
            aria-label={ariaLabel}
            className={`flex min-h-6 flex-1 flex-wrap items-center gap-1 rounded border bg-bg-canvas px-1 py-0.5 ${controlClassName}`}
          >
            {selectOptions.length === 0 ? (
              <span className="text-[11px] text-text-secondary">
                {t('empty.commandEnumOptions')}
              </span>
            ) : null}
            {selectOptions.map((opt) => {
              const checked = enumListSelectedValues.some((item) =>
                areEnumValuesEqual(item, opt.rawValue),
              );
              return (
                <label
                  key={opt.domValue}
                  className={`inline-flex h-[18px] items-center gap-1 rounded border px-1.5 text-[10.5px] leading-none ${
                    checked
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border-ide bg-bg-sidebar text-text-secondary'
                  } ${readOnly || opt.disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-primary/30 hover:text-text-primary'}`}
                >
                  <input
                    aria-label={`${ariaLabel} ${opt.label}`}
                    type="checkbox"
                    checked={checked}
                    disabled={readOnly || opt.disabled}
                    onChange={(event) => {
                      const next = resolveEnumListNextValues(
                        enumListSelectedValues,
                        opt,
                        event.target.checked,
                        selectOptions,
                        enumListSelectionMode,
                      );
                      onChange?.(next);
                      onCommit?.(next);
                    }}
                    className="size-3 accent-primary"
                  />
                  <span>{opt.label}</span>
                </label>
              );
            })}
          </div>
        ) : null}

        {controlType === 'code' ? (
          <CodeDialogField
            id={inputId}
            ariaLabel={ariaLabel}
            value={displayValue}
            language={codeLanguage}
            title={t('ui.edit', { label: displayLabel })}
            placeholder={setterConfig?.placeholder ?? description ?? label}
            readOnly={readOnly}
            controlClassName={controlClassName}
            expressionClassName={
              showExpressionBadge ? 'text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
            }
            onCommit={(next) => onCommit?.(next)}
          />
        ) : null}

        {controlType === 'textarea' && !useExpressionInput ? (
          <textarea
            id={inputId}
            aria-label={ariaLabel}
            value={displayValue}
            readOnly={readOnly}
            onChange={(event) => onChange?.(event.target.value)}
            onBlur={(event) => onCommit?.(event.target.value)}
            className={`flex-1 min-h-[80px] bg-bg-canvas border rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:ring-1 w-full min-w-0 ${controlClassName} ${
              showExpressionBadge ? 'text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
            }`}
          />
        ) : null}

        {controlType === 'textarea' && useExpressionInput ? (
          <ExpressionInput
            value={displayValue}
            ariaLabel={ariaLabel}
            schema={schema}
            singleLine={false}
            disabled={readOnly}
            onChange={(text) => {
              expressionDraftRef.current = text;
              onChange?.(text);
            }}
            onBlur={() => {
              onCommit?.(expressionDraftRef.current);
            }}
            className={`flex-1 min-h-[80px] w-full min-w-0 ${fieldError ? 'border-red-400/70 ring-1 ring-red-500/20 rounded' : ''} ${
              showExpressionBadge ? 'text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
            }`}
          />
        ) : null}
      </div>
      {fieldError ? <div className="mt-1 text-[11px] text-red-400">{fieldError}</div> : null}
    </div>
  );
}
