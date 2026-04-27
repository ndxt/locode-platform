import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  type ContractTypedValueKind,
  type LifecycleDef,
  type PageSchema,
  type SchemaNode,
  type WatcherDef,
  contractPropsToRecord,
  getContractPropEntries,
  isContractPropVisible,
} from '@shenbi/schema';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { i18n, useTranslation } from '@shenbi/i18n';
import {
  ExpressionInput,
  MethodBindInput,
  VariableSelectInput,
} from '@shenbi/expression-input';
import type { VariableOption } from '@shenbi/expression-input';
import { getPluginStorageAccess } from '@shenbi/editor-plugin-api';
import {
  ArrowRight,
  Check,
  CircleHelp,
  Code,
  Link2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';

export interface SetterPanelProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  schema?: PageSchema;
  fieldErrors?: Record<string, string | undefined>;
  onPatchSchema?: (patch: Partial<PageSchema>) => void;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchChildren?: (children: unknown) => void;
  onPatchColumns?: (columns: unknown[]) => void;
  onPatchStyle?: (patch: Record<string, unknown>) => void;
  onPatchEvents?: (patch: Record<string, unknown>) => void;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
  activeTab?: 'props' | 'style' | 'events' | 'logic';
  pluginContext?: PluginContext;
  variableOptions?: VariableOption[] | undefined;
  currentFileId?: string;
  showLogicSection?: boolean;
}

export function SetterPanel({
  selectedNode,
  contract,
  schema,
  fieldErrors,
  onPatchSchema,
  onPatchProps,
  onPatchChildren,
  onPatchColumns,
  onPatchStyle,
  onPatchEvents,
  onPatchLogic,
  activeTab = 'props',
  pluginContext,
  variableOptions,
  currentFileId,
  showLogicSection = true,
}: SetterPanelProps) {
  if (activeTab === 'props') {
    return (
      <PropsSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(contract ? { contract } : {})}
        {...(schema ? { schema } : {})}
        {...(fieldErrors ? { fieldErrors } : {})}
        {...(onPatchProps ? { onPatchProps } : {})}
        {...(onPatchChildren ? { onPatchChildren } : {})}
        {...(onPatchColumns ? { onPatchColumns } : {})}
        {...(onPatchLogic ? { onPatchLogic } : {})}
        {...(pluginContext ? { pluginContext } : {})}
        {...(variableOptions ? { variableOptions } : {})}
        {...(currentFileId ? { currentFileId } : {})}
        showLogicSection={showLogicSection}
      />
    );
  }
  if (activeTab === 'style') {
    return (
      <StyleSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(onPatchStyle ? { onPatchStyle } : {})}
      />
    );
  }
  if (activeTab === 'events') {
    return (
      <EventSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(contract ? { contract } : {})}
        {...(schema ? { schema } : {})}
        {...(onPatchSchema ? { onPatchSchema } : {})}
        {...(onPatchEvents ? { onPatchEvents } : {})}
      />
    );
  }

  if (activeTab === 'logic') {
    return (
      <LogicSetter
        {...(selectedNode ? { selectedNode } : {})}
        {...(onPatchLogic ? { onPatchLogic } : {})}
      />
    );
  }


  return null;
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
    value === undefined
    || value === null
    || typeof value === 'string'
    || typeof value === 'number'
    || typeof value === 'boolean'
    || (Array.isArray(value) && value.length === 0)
  );
}

function shouldShowChildrenField(
  selectedNode: SchemaNode,
  contract: ComponentContract,
): boolean {
  if (!contract.children) {
    return false;
  }
  if (contract.children.type === 'text') {
    return true;
  }
  return (
    contract.componentType === 'Button'
    && contract.children.type === 'mixed'
    && isEditableChildrenValue(selectedNode.children)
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
      throw new Error(i18n.t('pluginSetter:errors.mustBeArrayJsonForType', { type: contractProp.type }));
    }
    if (contractProp.type === 'array' && !Array.isArray(parsed)) {
      throw new Error(i18n.t('pluginSetter:errors.mustBeArrayJson'));
    }
    if (contractProp.type === 'object' && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))) {
      throw new Error(i18n.t('pluginSetter:errors.mustBeObjectJson'));
    }
    return parsed;
  }
  if (contractProp.type === 'any' && typeof raw === 'string') {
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
  }
  return raw;
}

type PropControlType = 'input' | 'select' | 'number' | 'checkbox' | 'textarea';
type PropEntry = [string, ContractProp];
type RuleObject = Record<string, unknown>;
type EnumPrimitiveValue = string | number | boolean;
type ContractStructuredColumn = NonNullable<ContractPropSetterConfig['columns']>[number];

const EMPTY_CONTRACT_PROPS: Record<string, ContractProp> = {};

type HiddenResetAction =
  | { type: 'set'; value: unknown }
  | { type: 'remove' };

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
    value
    && typeof value === 'object'
    && 'value' in value
    && isEnumPrimitiveValue((value as { value?: unknown }).value),
  );
}

function isCommandEnumOption(value: unknown): value is ContractCommandEnumOption {
  return Boolean(
    value
    && typeof value === 'object'
    && 'value' in value
    && isEnumPrimitiveValue((value as { value?: unknown }).value)
    && typeof (value as { label?: unknown }).label === 'string',
  );
}

function normalizeCommandEnumResult(value: unknown): ContractCommandEnumResult {
  if (!value || typeof value !== 'object' || !Array.isArray((value as { options?: unknown[] }).options)) {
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

function normalizeSetterConfig(contractProp: ContractProp): ContractPropSetterConfig | undefined {
  if (!contractProp.setter) {
    return undefined;
  }
  if (typeof contractProp.setter === 'string') {
    return { type: contractProp.setter };
  }
  return contractProp.setter;
}

function shouldUseExpressionEditor(contractProp: ContractProp, currentValue: unknown): boolean {
  const setter = normalizeSetterConfig(contractProp);
  if (setter?.type === 'expression' || setter?.type === 'rightValue') {
    return true;
  }
  return Boolean(
    contractProp.allowExpression
    && typeof currentValue === 'string'
    && isExpressionLiteral(currentValue)
  );
}

function resolvePropControlType(contractProp: ContractProp, currentValue: unknown): PropControlType {
  const setter = normalizeSetterConfig(contractProp);
  if (setter?.type === 'enum' || setter?.type === 'commandEnum') {
    return 'select';
  }
  if (setter?.type === 'textarea' || setter?.type === 'json') {
    return 'textarea';
  }
  if (setter?.type === 'text' || setter?.type === 'expression' || setter?.type === 'variable' || setter?.type === 'rightValue') {
    return 'input';
  }
  if (
    shouldUseExpressionEditor(contractProp, currentValue)
  ) {
    return 'input';
  }
  if (contractProp.type === 'enum' && Array.isArray(contractProp.enum) && contractProp.enum.length > 0) {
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
    setterType === 'typedValue'
    || setterType === 'file'
    || setterType === 'variable'
    || setterType === 'rightValue'
    || setterType === 'keyValueList'
    || setterType === 'objectList'
    || setterType === 'mapTable'
    || setterType === 'stringList'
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

function updateRulesRequired(rulesValue: unknown, required: boolean, requiredMessage?: string): RuleObject[] {
  const rules = normalizeRules(rulesValue);
  if (required) {
    if (rules.some((rule) => rule.required === true)) {
      return rules;
    }
    const message = requiredMessage?.trim() || i18n.t('pluginSetter:validation.requiredDefaultMessage');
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

interface PropsSetterProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  schema?: PageSchema | undefined;
  fieldErrors?: Record<string, string | undefined>;
  onPatchProps?: (patch: Record<string, unknown>) => void;
  onPatchChildren?: (children: unknown) => void;
  onPatchColumns?: (columns: unknown[]) => void;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
  pluginContext?: PluginContext | undefined;
  variableOptions?: VariableOption[] | undefined;
  currentFileId?: string;
  showLogicSection?: boolean;
}

function PropsSetter({
  selectedNode,
  contract,
  schema,
  fieldErrors = {},
  onPatchProps,
  onPatchChildren,
  onPatchColumns,
  onPatchLogic,
  pluginContext,
  variableOptions,
  currentFileId,
  showLogicSection = true,
}: PropsSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [showPropsJson, setShowPropsJson] = useState(false);
  const [propsJsonDraft, setPropsJsonDraft] = useState('{}');
  const [propsJsonError, setPropsJsonError] = useState<string | undefined>(undefined);
  const propsRecord = useMemo(
    () => contractPropsToRecord(contract?.props) ?? EMPTY_CONTRACT_PROPS,
    [contract?.props],
  );

  useEffect(() => {
    setDrafts({});
    setErrors({});
    setShowPropsJson(false);
  }, [selectedNode?.id, contract?.componentType]);

  useEffect(() => {
    const propsForJson: Record<string, unknown> = {
      ...(selectedNode?.props ?? {}),
    };
    if (selectedNode?.component === 'Table' && Array.isArray(selectedNode.columns)) {
      propsForJson.columns = selectedNode.columns;
    }
    setPropsJsonDraft(formatJsonValue(propsForJson));
    setPropsJsonError(undefined);
  }, [selectedNode?.id, selectedNode?.props, selectedNode?.columns, contract?.componentType]);

  const orderedPropEntries = useMemo(
    () => getContractPropEntries(contract).map(({ key, prop }) => [key, prop] as PropEntry),
    [contract],
  );

  const propsForVisibility = useMemo(
    () => getNodePropsForVisibility(selectedNode),
    [selectedNode],
  );

  const propVisibilityContext = useMemo<ContractPropVisibilityContext>(() => ({
    props: propsForVisibility,
    propsMeta: propsRecord,
    defaultScope: 'props',
    ...(schema ? { document: schema as unknown as Record<string, unknown> } : {}),
  }), [propsForVisibility, propsRecord, schema]);

  const visiblePropEntries = useMemo(
    () => orderedPropEntries.filter(([, propMeta]) => (
      isContractPropVisible(propMeta, propVisibilityContext)
    )),
    [propVisibilityContext, orderedPropEntries],
  );

  useEffect(() => {
    if (!selectedNode || !onPatchProps) {
      return;
    }
    const resetPatch = buildHiddenResetPatch(orderedPropEntries, selectedNode, propVisibilityContext);
    if (Object.keys(resetPatch).length > 0) {
      onPatchProps(resetPatch);
    }
  }, [onPatchProps, propVisibilityContext, selectedNode, orderedPropEntries]);

  const propEntriesForRender = useMemo(() => {
    const entries: PropEntry[] = [];
    for (const entry of visiblePropEntries) {
      const [propName] = entry;
      if (selectedNode?.component === 'Form.Item' && propName === 'required') {
        continue;
      }
      entries.push(entry);
    }
    return entries;
  }, [selectedNode?.component, visiblePropEntries]);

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
      }
      setErrors((prev) => ({ ...prev, [propName]: undefined }));
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errors.propParseFailed');
      setErrors((prev) => ({ ...prev, [propName]: message }));
    }
  };

  if (!selectedNode) {
    return (
      <div className="p-4 text-[12px] text-text-secondary">
        {t('panel.selectNodeFirst')}
      </div>
    );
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
    contract.children
    && Object.prototype.hasOwnProperty.call(contract.children, 'default'),
  );
  const childrenDefault = hasChildrenDefault ? contract.children?.default : '';
  const patchChildren = onPatchChildren ?? pluginContext?.document?.patchSelectedNode?.children;

  return (
    <div className="flex flex-col gap-4 p-3 text-text-primary">
      <SetterGroup title={t('panel.currentNode')}>
        <div className="text-[12px] text-text-secondary break-all">
          <div>{t('props.component')}：{selectedNode.component}</div>
          {selectedNode.id ? <div>ID：{selectedNode.id}</div> : null}
        </div>
      </SetterGroup>

      <SetterGroup title={t('panel.contractProps')}>
        {propEntriesForRender.length === 0 && !showChildrenField ? (
          <div className="text-[12px] text-text-secondary">{t('empty.noProps')}</div>
        ) : (
          <div className="flex flex-col gap-3">
            {showChildrenField && contract.children ? (
              <ChildrenField
                label={contract.children.description ?? '内容'}
                description={contract.children.description}
                schema={schema}
                value={drafts.__children__ ?? formatChildrenValue(selectedNode.children, childrenDefault)}
                currentValue={selectedNode.children}
                defaultValue={childrenDefault}
                hasDefault={hasChildrenDefault}
                error={fieldErrors.children}
                readOnly={!patchChildren}
                onChangeDraft={(next) => {
                  setDrafts((prev) => ({ ...prev, __children__: next }));
                  patchChildren?.(next);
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
            ) : null}

            {propEntriesForRender.length > 0 ? (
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
                onChangeDraft={(propName, next) => {
                  setDrafts((prev) => ({ ...prev, [propName]: next }));
                }}
                onCommit={commitPropChange}
              />
            ) : null}
          </div>
        )}
      </SetterGroup>

      {showLogicSection ? (
        <LogicSetter selectedNode={selectedNode} {...(onPatchLogic ? { onPatchLogic } : {})} />
      ) : null}

      <SetterGroup title={t('panel.advancedProps')}>
        <button
          type="button"
          onClick={() => setShowPropsJson((prev) => !prev)}
          className="w-full text-[12px] text-text-secondary border border-dashed border-border-ide p-3 rounded text-center flex items-center justify-center gap-2 cursor-pointer hover:bg-bg-activity-bar transition-colors"
        >
          <Code size={14} />
          <span>{showPropsJson ? t('props.hideJsonView') : t('props.showJsonView')}</span>
        </button>
        {showPropsJson ? (
          <div className="flex flex-col gap-2">
            <textarea
              aria-label="props json"
              value={propsJsonDraft}
              onChange={(event) => setPropsJsonDraft(event.target.value)}
              onBlur={(event) => {
                try {
                  const patch = parsePropsPatch(event.target.value);
                  if (selectedNode.component === 'Table' && Object.prototype.hasOwnProperty.call(patch, 'columns')) {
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
                  const message = err instanceof Error ? err.message : t('errors.propsJsonParseFailed');
                  setPropsJsonError(message);
                }
              }}
              className="w-full min-h-[140px] bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
            />
            {propsJsonError ? <div className="text-[11px] text-red-400">{propsJsonError}</div> : null}
            <div className="text-[11px] text-text-secondary">
              {t('props.batchEditHint')}
            </div>
          </div>
        ) : null}
      </SetterGroup>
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
  title: string;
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
}

function PropsGroup({
  title,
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
}: PropsGroupProps) {
  const storageAccess = useMemo(
    () => (pluginContext ? getPluginStorageAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const parentProps = useMemo(
    () => getNodePropsForVisibility(selectedNode),
    [selectedNode],
  );
  const documentValues = schema ? schema as unknown as Record<string, unknown> : undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="text-[11px] font-semibold text-text-secondary">{title}</div>
      <div className="flex flex-col gap-2">
        {entries.map(([propName, propMeta]) => {
          const currentValue = getNodePropCurrentValue(selectedNode, propName, propMeta.default);
          const canReset = propMeta.default !== undefined && !isSameValue(currentValue, propMeta.default);
          const isFormItemRulesField = (
            selectedNode.component === 'Form.Item'
            && propName === 'rules'
            && !(typeof currentValue === 'string' && isExpressionLiteral(currentValue))
          );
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
                    const nextName = typeof next === 'string'
                      ? parseFormItemName(next, currentValue)
                      : next;
                    onCommit(propName, propMeta, nextName);
                  }}
                />
              </div>
            );
          }

          // --- Model.fileId: file picker ---
          const isModelFileIdField = selectedNode.component === 'Model' && propName === 'fileId';
          if (isModelFileIdField) {
            const fileOptions = storageAccess?.filesystem?.queryFileOptions?.('page') ?? [];
            const rawValue = drafts[propName] ?? formatValue(currentValue, propMeta.default);
            const error = errors[propName] ?? fieldErrors[propName];
            return (
              <div key={propName} className="flex flex-col gap-1">
                <div className="flex items-center gap-1">
                  <span className="text-[10px] uppercase text-text-secondary">{propName}</span>
                  {propMeta.required && <span className="text-red-400 text-[10px]">*</span>}
                  <span className="text-[9px] text-text-muted ml-auto">EXPRESSION</span>
                </div>
                <VariableSelectInput
                  mode="single"
                  schema={undefined}
                  externalOptions={fileOptions}
                  value={String(rawValue)}
                  placeholder={propMeta.description ?? propName}
                  ariaLabel={`Model.${propName}`}
                  allowedCategories={['page']}
                  allowMissingSelections={true}
                  showTypeHint={false}
                  optionFilter={(option) => {
                    if (currentFileId && (option.rawValue === currentFileId || option.path === `page.${currentFileId}`)) {
                      return false;
                    }
                    return true;
                  }}
                  mapOptionToValue={(option) => (
                    option.path.startsWith('page.') ? option.path.slice('page.'.length) : option.rawValue ?? option.path
                  )}
                  mapOptionToLabel={(option) => (
                    option.label ?? option.rawValue ?? option.path
                  )}
                  onChange={(nextValue) => {
                    onChangeDraft(propName, nextValue);
                    onCommit(propName, propMeta, nextValue);
                  }}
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
                  canReset={canReset}
                  onReset={canReset ? () => onCommit(propName, propMeta, propMeta.default) : undefined}
                  onCommit={(next) => onCommit(propName, propMeta, next)}
                />
                {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
              </div>
            );
          }
          const setterConfig = normalizeSetterConfig(propMeta);
          const controlType = resolvePropControlType(propMeta, currentValue);
          const rawValue = drafts[propName] ?? formatValue(currentValue, propMeta.default);
          const error = errors[propName] ?? fieldErrors[propName];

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
                {...(pluginContext ? { pluginContext } : {})}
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
        })}
      </div>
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
    isRecord(value)
    && (value.__type__ === 'template' || value.__type__ === 'variable')
    && typeof value.value === 'string'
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
  const supportedKinds = configuredKinds.filter((kind): kind is MapTableValueKind => (
    kind === 'constant'
    || kind === 'variable'
    || kind === 'template'
  ));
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
  const supportedKinds = configuredKinds.filter((kind): kind is SupportedTypedValueKind => (
    kind === 'constant'
    || kind === 'template'
    || kind === 'variable'
    || kind === 'json-string'
    || kind === 'json-string-template'
    || kind === 'list-as-map'
  ));
  return supportedKinds.length > 0 ? Array.from(new Set(supportedKinds)) : ['constant', 'template', 'variable'];
}

function resolveTypedValueKind(
  value: unknown,
  supportedKinds: SupportedTypedValueKind[],
): SupportedTypedValueKind {
  if (
    isRecord(value)
    && value.__type__ === 'list-as-map'
    && Array.isArray(value.value)
    && supportedKinds.includes('list-as-map')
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
  if (isRecord(value) && value.__type__ === 'json-string' && supportedKinds.includes('json-string')) {
    return 'json-string';
  }
  if (
    isRecord(value)
    && value.__type__ === 'json-string-template'
    && supportedKinds.includes('json-string-template')
  ) {
    return 'json-string-template';
  }
  if (supportedKinds.includes('constant')) {
    return 'constant';
  }
  return supportedKinds[0] ?? 'constant';
}

function resolveTypedValueRaw(value: unknown, propMeta: ContractProp): string {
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
  const rawRows = isRecord(value) && value.__type__ === 'list-as-map' && Array.isArray(value.value)
    ? value.value
    : Array.isArray(value)
      ? value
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

    if (isRecord(entry.value) && entry.value.__type__ === 'variable' && typeof entry.value.value === 'string') {
      return {
        key: typeof entry.key === 'string' ? entry.key : '',
        kind: 'variable',
        rawValue: entry.value.value,
      } satisfies TypedValueListAsMapRow;
    }

    if (isRecord(entry.value) && entry.value.__type__ === 'template' && typeof entry.value.value === 'string') {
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
  const hasCurrentValue = options.some((option) => (
    option.rawValue === normalizedCurrentValue
    || option.path === normalizedCurrentValue
    || option.label === normalizedCurrentValue
  ));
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

type FileValueKind = 'variable' | 'fileId';

function resolveFileValueKind(value: unknown): FileValueKind {
  if (isRecord(value) && value.__type__ === 'variable') {
    return 'variable';
  }
  return 'fileId';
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

function FileValueField({
  label,
  propKey,
  propMeta,
  value,
  variableOptions,
  canReset,
  onReset,
  onCommit,
}: {
  label: string;
  propKey: string;
  propMeta: ContractProp;
  value: unknown;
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
  const currentKind = resolveFileValueKind(value);
  const currentRawValue = resolveFileValueRaw(value);

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase text-text-secondary">{t(`propLabels.${label}`, label)}</span>
        <div className="flex items-center gap-2">
          {required ? <span className="text-red-400 text-[10px]">*</span> : null}
          {canReset ? (
            <button
              type="button"
              aria-label={`${t(`propLabels.${label}`, label)}-reset`}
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
          aria-label={`${propKey}-file-kind`}
          value={currentKind}
          disabled={readOnly}
          onChange={(event) => {
            onCommit(buildFileValuePayload(event.target.value as FileValueKind, currentRawValue));
          }}
          className="bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
        >
          <option value="fileId">fileId</option>
          <option value="variable">variable</option>
        </select>
      </div>

      {currentKind === 'fileId' ? (
        <input
          aria-label={propKey}
          value={currentRawValue}
          readOnly={readOnly}
          placeholder={setter?.placeholder ?? '文件ID'}
          onChange={(event) => onCommit(buildFileValuePayload('fileId', event.target.value))}
          onBlur={(event) => onCommit(buildFileValuePayload('fileId', event.target.value))}
          className="bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
        />
      ) : null}

      {currentKind === 'variable' ? (
        <VariableSelectInput
          mode="single"
          schema={undefined}
          externalOptions={normalizeTypedValueVariableOptions(variableOptions, currentRawValue)}
          value={currentRawValue}
          placeholder={setter?.placeholder ?? '数据集名.变量名'}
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

      {description ? <div className="text-[11px] text-text-secondary">{t(`propDescriptions.${label}`, description)}</div> : null}
    </div>
  );
}

function TypedValueField({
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
  const [pendingListRowDeleteIndex, setPendingListRowDeleteIndex] = useState<number | undefined>(undefined);
  const [hoveredListRowIndex, setHoveredListRowIndex] = useState<number | undefined>(undefined);
  const [focusedListRowIndex, setFocusedListRowIndex] = useState<number | undefined>(undefined);

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase text-text-secondary">{t(`propLabels.${label}`, label)}</span>
        <div className="flex items-center gap-2">
          {required ? <span className="text-red-400 text-[10px]">*</span> : null}
          {canReset ? (
            <button
              type="button"
              aria-label={`${t(`propLabels.${label}`, label)}-reset`}
              title="重置"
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
            aria-label={`${propKey}-typed-kind`}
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

      {currentKind === 'constant' ? (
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
          onChange={(text) => setDraftValue(text)}
          onBlur={() => commitDirectDraft('template', draftValue)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              commitDirectDraft('template', draftValue);
            }
          }}
          className="w-full min-w-0"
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

      {currentKind === 'json-string' ? (
        <textarea
          aria-label={propKey}
          value={draftValue}
          readOnly={readOnly}
          placeholder={setter?.placeholder ?? description ?? label}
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
          onChange={(text) => setDraftValue(text)}
          onBlur={() => commitDirectDraft('json-string-template', draftValue)}
          className="w-full min-w-0 min-h-[88px]"
        />
      ) : null}

      {currentKind === 'list-as-map' ? (
        <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
          <div className="flex items-center justify-between">
            <span className="text-[10px] uppercase text-text-secondary">{t('typedValue.kinds.list-as-map')}</span>
            {!readOnly ? (
              <button
                type="button"
                aria-label={`${propKey}-add`}
                title="新增"
                onClick={() => {
                  setPendingListRowDeleteIndex(undefined);
                  commitListRows([
                    ...currentListRows,
                    createDefaultTypedValueListAsMapRow(),
                  ]);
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
              const rowVariableOptions = normalizeTypedValueVariableOptions(variableOptions, row.rawValue);
              const commitRow = (patch: Partial<TypedValueListAsMapRow>) => {
                const nextRows = currentListRows.map((currentRow, currentIndex) => (
                  currentIndex === rowIndex ? { ...currentRow, ...patch } : currentRow
                ));
                setPendingListRowDeleteIndex(undefined);
                commitListRows(nextRows);
              };

              return (
                <div
                  key={buildStructuredFieldId(propKey, rowIndex)}
                  className="group relative rounded border border-border-ide bg-bg-sidebar p-2"
                  onMouseEnter={() => setHoveredListRowIndex(rowIndex)}
                  onMouseLeave={() => setHoveredListRowIndex((current) => (current === rowIndex ? undefined : current))}
                  onFocus={() => setFocusedListRowIndex(rowIndex)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setFocusedListRowIndex((current) => (current === rowIndex ? undefined : current));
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
                            className="w-full min-w-0 !border-0 !bg-transparent !text-[12px] !shadow-none [&_.expression-editor__editable]:min-h-[30px] [&_.expression-editor__editable]:max-h-[30px] [&_.expression-editor__editable]:px-2 [&_.expression-editor__editable]:py-1 [&_.expression-editor__editable]:!text-[12px] [&_.expression-editor__editable_*]:!text-[12px] [&_.expression-editor__placeholder]:px-2 [&_.expression-editor__placeholder]:py-1 [&_.expression-editor__placeholder]:!text-[12px]"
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
                            mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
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

                  {(hoveredListRowIndex === rowIndex || focusedListRowIndex === rowIndex || pendingListRowDeleteIndex === rowIndex) ? (
                    <div
                      className="absolute -right-1 -top-1 z-10 flex items-center gap-1 rounded border border-border-ide bg-bg-canvas/95 p-0.5 shadow-sm"
                    >
                      <select
                        aria-label={buildStructuredFieldId(propKey, rowIndex, 'typed-kind')}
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
                            aria-label={`${propKey}-confirm-remove-${rowIndex}`}
                            title="确认删除"
                            className="inline-flex size-5 items-center justify-center rounded text-red-400 hover:text-red-300 hover:bg-red-500/10"
                            onClick={() => {
                              setPendingListRowDeleteIndex(undefined);
                              commitListRows(currentListRows.filter((_, currentIndex) => currentIndex !== rowIndex));
                            }}
                          >
                            <Check size={12} />
                          </button>
                          <button
                            type="button"
                            aria-label={`${propKey}-cancel-remove-${rowIndex}`}
                            title="取消删除"
                            className="inline-flex size-5 items-center justify-center rounded text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
                            onClick={() => setPendingListRowDeleteIndex(undefined)}
                          >
                            <X size={12} />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label={`${propKey}-remove-${rowIndex}`}
                          title="删除"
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

      {description ? <div className="text-[11px] text-text-secondary">{t(`propDescriptions.${label}`, description)}</div> : null}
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
              aria-label={`${propKey}-reset`}
              title="重置"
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
              aria-label={`${propKey}-add`}
              title="新增"
              onClick={() => {
                setPendingDeleteIndex(undefined);
                commitEntries([
                  ...entries,
                  { key: buildNextMapTableKey(entries), kind: 'constant', rawValue: '' },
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
            No mappings
          </div>
        ) : null}
        <div className={layout === 'table' ? 'overflow-hidden rounded border border-border-ide bg-bg-sidebar' : 'flex flex-col gap-2'}>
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
              onMouseLeave={() => setHoveredEntryIndex((current) => (current === index ? undefined : current))}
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
                        const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                          ...current,
                          key: event.target.value,
                        } : current);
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
                            const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                              ...current,
                              rawValue: event.target.value,
                            } : current);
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
                            const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                              ...current,
                              rawValue: text,
                            } : current);
                            setPendingDeleteIndex(undefined);
                            commitEntries(nextEntries);
                          }}
                          className="w-full min-w-0 !border-0 !bg-transparent !text-[12px] !shadow-none [&_.expression-editor__editable]:min-h-[32px] [&_.expression-editor__editable]:max-h-[32px] [&_.expression-editor__editable]:px-2 [&_.expression-editor__editable]:py-1 [&_.expression-editor__editable]:!text-[12px] [&_.expression-editor__editable_*]:!text-[12px] [&_.expression-editor__placeholder]:px-2 [&_.expression-editor__placeholder]:py-1 [&_.expression-editor__placeholder]:!text-[12px]"
                        />
                      ) : null}
                      {entry.kind === 'variable' ? (
                        <VariableSelectInput
                          mode="single"
                          schema={undefined}
                          externalOptions={normalizeTypedValueVariableOptions(variableOptions, entry.rawValue)}
                          value={entry.rawValue}
                          placeholder={setter?.placeholder ?? t('typedValue.variablePlaceholder')}
                          ariaLabel={buildStructuredFieldId(propKey, index, 'value')}
                          allowedCategories={['gateway']}
                          allowMissingSelections={Boolean(setter?.allowCustomVariable)}
                          showTypeHint={false}
                          mapOptionToValue={(option) => option.rawValue ?? option.path}
                          mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
                          disabled={readOnly}
                          className="[&_.var-select__shell]:!min-h-[32px] [&_.var-select__shell]:!border-0 [&_.var-select__shell]:!bg-transparent [&_.var-select__shell]:!text-[12px] [&_.var-select__shell]:!shadow-none [&_.var-select__shell]:!rounded-none [&_.var-select__input]:!text-[12px] [&_.var-select__tag]:!text-[12px] [&_.var-select__tag-text]:!text-[12px]"
                          inputClassName="!text-[12px] placeholder:!text-[12px]"
                          onChange={(nextValue) => {
                            const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                              ...current,
                              rawValue: nextValue,
                            } : current);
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
                          const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                            ...current,
                            key: event.target.value,
                          } : current);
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
                          const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                            ...current,
                            rawValue: event.target.value,
                          } : current);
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
                          const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                            ...current,
                            rawValue: text,
                          } : current);
                          setPendingDeleteIndex(undefined);
                          commitEntries(nextEntries);
                        }}
                        className="w-full min-w-0 !border-0 !bg-transparent !text-[12px] !shadow-none [&_.expression-editor__editable]:min-h-[30px] [&_.expression-editor__editable]:max-h-[30px] [&_.expression-editor__editable]:px-2 [&_.expression-editor__editable]:py-1 [&_.expression-editor__editable]:!text-[12px] [&_.expression-editor__editable_*]:!text-[12px] [&_.expression-editor__placeholder]:px-2 [&_.expression-editor__placeholder]:py-1 [&_.expression-editor__placeholder]:!text-[12px]"
                      />
                    ) : null}
                    {entry.kind === 'variable' ? (
                      <VariableSelectInput
                        mode="single"
                        schema={undefined}
                        externalOptions={normalizeTypedValueVariableOptions(variableOptions, entry.rawValue)}
                        value={entry.rawValue}
                        placeholder={setter?.placeholder ?? t('typedValue.variablePlaceholder')}
                        ariaLabel={buildStructuredFieldId(propKey, index, 'value')}
                        allowedCategories={['gateway']}
                        allowMissingSelections={Boolean(setter?.allowCustomVariable)}
                        showTypeHint={false}
                        mapOptionToValue={(option) => option.rawValue ?? option.path}
                        mapOptionToLabel={(option) => option.label ?? option.rawValue ?? option.path}
                        disabled={readOnly}
                        className="[&_.var-select__shell]:!min-h-[30px] [&_.var-select__shell]:!border-0 [&_.var-select__shell]:!bg-transparent [&_.var-select__shell]:!text-[12px] [&_.var-select__shell]:!shadow-none [&_.var-select__shell]:!rounded-none [&_.var-select__input]:!text-[12px] [&_.var-select__tag]:!text-[12px] [&_.var-select__tag-text]:!text-[12px]"
                        inputClassName="!text-[12px] placeholder:!text-[12px]"
                        onChange={(nextValue) => {
                          const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                            ...current,
                            rawValue: nextValue,
                          } : current);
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
              {(hoveredEntryIndex === index || focusedEntryIndex === index || pendingDeleteIndex === index) ? (
                <div
                  className="absolute -right-1 -top-1 z-10 flex items-center gap-1 rounded border border-border-ide bg-bg-canvas/95 p-0.5 shadow-sm"
                >
                  {showValueKindSelector ? (
                    <select
                      aria-label={buildStructuredFieldId(propKey, index, 'value-kind')}
                      className="h-5 w-[58px] rounded border-0 bg-transparent px-1 !text-[12px] text-text-primary outline-none"
                      style={{ fontSize: 12, lineHeight: '16px' }}
                      value={entry.kind}
                      disabled={readOnly}
                      onChange={(event) => {
                        const nextEntries = entries.map((current, itemIndex) => itemIndex === index ? {
                          ...current,
                          kind: event.target.value as MapTableValueKind,
                        } : current);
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
                        aria-label={`${propKey}-confirm-remove-${index}`}
                        title="确认删除"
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
                        aria-label={`${propKey}-cancel-remove-${index}`}
                        title="取消删除"
                        className="inline-flex size-5 items-center justify-center rounded text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
                        onClick={() => setPendingDeleteIndex(undefined)}
                      >
                        <X size={12} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      aria-label={`${propKey}-remove-${index}`}
                      title="删除"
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
  canReset,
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
  canReset: boolean | undefined;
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
        variableOptions={variableOptions}
        canReset={canReset}
        onReset={onReset}
        onCommit={onCommit}
      />
    );
  }

  if (setterType === 'file') {
    return (
      <FileValueField
        label={label}
        propKey={propKey}
        propMeta={propMeta}
        value={value}
        variableOptions={variableOptions}
        canReset={canReset}
        onReset={onReset}
        onCommit={onCommit}
      />
    );
  }

  if (setterType === 'variable' || setterType === 'rightValue') {
    return (
      <PropertyField
        label={label}
        propKey={propKey}
        value={variableValue}
        schema={schema}
        controlType="input"
        isExpression={Boolean(propMeta.allowExpression)}
        readOnly={readOnly}
        canReset={Boolean(canReset)}
        {...(onReset ? { onReset } : {})}
        {...(description ? { description } : {})}
        {...(required ? { required } : {})}
        onChange={(next) => onCommit({
          __type__: setterType,
          value: typeof next === 'string' ? next : String(next ?? ''),
        })}
        onCommit={(next) => onCommit({
          __type__: setterType,
          value: typeof next === 'string' ? next : String(next ?? ''),
        })}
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
                aria-label={`${label}-reset`}
                onClick={onReset}
                className="rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
              >
                Reset
              </button>
            ) : null}
            {!readOnly ? (
              <button
                type="button"
                onClick={() => onCommit([...items, ''])}
                className="text-[11px] text-primary hover:text-blue-300"
              >
                Add
              </button>
            ) : null}
          </div>
        </div>
        {items.length === 0 ? <div className="text-[11px] text-text-secondary">No items</div> : null}
        {items.map((item, index) => (
          <div key={buildStructuredFieldId(label, index)} className="flex items-center gap-2">
            <input
              aria-label={buildStructuredFieldId(label, index)}
              className="flex-1 bg-bg-sidebar border border-border-ide rounded px-2 py-1 text-[11px]"
              value={item}
              disabled={readOnly}
              onChange={(event) => {
                const nextItems = items.map((entry, itemIndex) => itemIndex === index ? event.target.value : entry);
                onCommit(nextItems);
              }}
            />
            {!readOnly ? (
              <button
                type="button"
                aria-label={`${label}-remove-${index}`}
                className="text-[11px] text-red-400 hover:text-red-300"
                onClick={() => onCommit(items.filter((_, itemIndex) => itemIndex !== index))}
              >
                Remove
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
                aria-label={`${label}-reset`}
                onClick={onReset}
                className="rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
              >
                Reset
              </button>
            ) : null}
            {!readOnly ? (
              <button
                type="button"
                onClick={() => onCommit([...rows, { ...rowTemplate }])}
                className="text-[11px] text-primary hover:text-blue-300"
              >
                Add
              </button>
            ) : null}
          </div>
        </div>
        {rows.length === 0 ? <div className="text-[11px] text-text-secondary">No rows</div> : null}
        {rows.map((row, rowIndex) => (
          <div key={buildStructuredFieldId(label, rowIndex)} className="rounded border border-border-ide p-2 bg-bg-sidebar flex flex-col gap-2">
            {columns.filter((column) => isContractPropVisible(column.prop, {
              props: parentProps,
              propsMeta,
              row,
              rowMeta,
              defaultScope: 'row',
              ...(documentValues ? { document: documentValues } : {}),
            })).map((column) => {
              const columnValue = row[column.key] ?? column.prop.default;
              const columnControlType = resolvePropControlType(column.prop, columnValue);
              const rawColumnValue = formatValue(columnValue, column.prop.default);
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
                  value={columnControlType === 'checkbox' ? Boolean(columnValue) : rawColumnValue}
                  schema={schema}
                  controlType={columnControlType}
                  isExpression={shouldUseExpressionEditor(column.prop, columnValue)}
                  readOnly={readOnly || Boolean(normalizeSetterConfig(column.prop)?.readOnly)}
                  {...(column.prop.description ? { description: column.prop.description } : {})}
                  {...(column.prop.required ? { required: true } : {})}
                  options={Array.isArray(column.prop.enum) ? column.prop.enum.map((item) => String(item)) : []}
                  onChange={(next) => {
                    if (columnControlType === 'checkbox' || columnControlType === 'select') {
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
                aria-label={`${label}-remove-${rowIndex}`}
                className="self-end text-[11px] text-red-400 hover:text-red-300"
                onClick={() => onCommit(rows.filter((_, currentIndex) => currentIndex !== rowIndex))}
              >
                Remove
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
      <label className="flex items-center gap-2 text-[12px] text-text-primary">
        <input
          aria-label="rules.required"
          type="checkbox"
          checked={required}
          onChange={(event) => {
            const nextRules = updateRulesRequired(rulesValue, event.target.checked, messageDraft);
            onChange(nextRules);
          }}
          className="size-4 accent-primary"
        />
        {t('validation.required')}
      </label>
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function updateColumnAt(
  columns: ColumnSchema[],
  index: number,
  updater: (column: ColumnSchema) => ColumnSchema,
): ColumnSchema[] {
  return columns.map((column, i) => (i === index ? updater(column) : column));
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

function TableColumnsField({
  label,
  columns,
  onChange,
}: {
  label: string;
  columns: ColumnSchema[];
  onChange: (columns: ColumnSchema[]) => void;
}) {
  const { t } = useTranslation('pluginSetter');

  const handleAddColumn = () => {
    const nextIndex = columns.length + 1;
    onChange([
      ...columns,
      { title: t('columns.columnWithIndex', { index: nextIndex }), dataIndex: `field${nextIndex}` },
    ]);
  };

  return (
    <div className="flex flex-col gap-2 rounded border border-border-ide p-2 bg-bg-canvas">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase text-text-secondary">{label}</span>
        <button
          type="button"
          className="text-[11px] text-primary hover:text-blue-300"
          onClick={handleAddColumn}
        >
          {t('columns.newColumn')}
        </button>
      </div>

      {columns.length === 0 ? (
        <div className="text-[11px] text-text-secondary">{t('empty.noColumns')}</div>
      ) : null}

      <div className="flex flex-col gap-2">
        {columns.map((column, index) => {
          const editable = toEditableColumn(column);
          const title = typeof editable.title === 'string' ? editable.title : '';
          const dataIndex = typeof editable.dataIndex === 'string' ? editable.dataIndex : '';
          const key = typeof editable.key === 'string' ? editable.key : '';
          const width = editable.width == null ? '' : String(editable.width);
          const align = editable.align === 'left' || editable.align === 'center' || editable.align === 'right'
            ? editable.align
            : '';

          return (
            <div key={`col-${index}`} className="rounded border border-border-ide p-2 bg-bg-sidebar">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] text-text-secondary">{t('columns.column')} {index + 1}</span>
                <button
                  type="button"
                  className="text-[11px] text-red-400 hover:text-red-300"
                  onClick={() => {
                    onChange(columns.filter((_, i) => i !== index));
                  }}
                >
                  {t('columns.delete')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label={t('columns.titleAriaLabel', { index: index + 1 })}
                  className="bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px]"
                  placeholder={t('columns.title')}
                  value={title}
                  onChange={(event) => {
                    onChange(updateColumnAt(columns, index, (prev) => ({
                      ...toEditableColumn(prev),
                      title: event.target.value,
                    })));
                  }}
                />
                <input
                  aria-label={t('columns.fieldAriaLabel', { index: index + 1 })}
                  className="bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px]"
                  placeholder="dataIndex"
                  value={dataIndex}
                  onChange={(event) => {
                    onChange(updateColumnAt(columns, index, (prev) => ({
                      ...toEditableColumn(prev),
                      dataIndex: event.target.value,
                    })));
                  }}
                />
                <input
                  aria-label={t('columns.keyAriaLabel', { index: index + 1 })}
                  className="bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px]"
                  placeholder="key"
                  value={key}
                  onChange={(event) => {
                    onChange(updateColumnAt(columns, index, (prev) => {
                      const next = { ...toEditableColumn(prev) };
                      const nextKey = event.target.value.trim();
                      if (!nextKey) {
                        delete next.key;
                      } else {
                        next.key = nextKey;
                      }
                      return next;
                    }));
                  }}
                />
                <input
                  aria-label={t('columns.widthAriaLabel', { index: index + 1 })}
                  className="bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px]"
                  placeholder="width"
                  value={width}
                  onChange={(event) => {
                    const parsedWidth = parseWidthValue(event.target.value);
                    onChange(updateColumnAt(columns, index, (prev) => {
                      const next = { ...toEditableColumn(prev) };
                      if (parsedWidth === undefined) {
                        delete next.width;
                      } else {
                        next.width = parsedWidth;
                      }
                      return next;
                    }));
                  }}
                />
                <select
                  aria-label={t('columns.alignAriaLabel', { index: index + 1 })}
                  className="bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px] col-span-2"
                  value={align}
                  onChange={(event) => {
                    const nextAlign = event.target.value;
                    onChange(updateColumnAt(columns, index, (prev) => {
                      const next = { ...toEditableColumn(prev) };
                      if (!nextAlign) {
                        delete next.align;
                      } else {
                        next.align = nextAlign as 'left' | 'center' | 'right';
                      }
                      return next;
                    }));
                  }}
                >
                  <option value="">{t('columns.defaultAlign')}</option>
                  <option value="left">left</option>
                  <option value="center">center</option>
                  <option value="right">right</option>
                </select>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface StyleSetterProps {
  selectedNode?: SchemaNode;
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

function StyleSetter({ selectedNode, onPatchStyle }: StyleSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    setDraft(formatJsonValue(selectedNode?.style));
    setError(undefined);
  }, [selectedNode?.id, selectedNode?.style]);

  if (!selectedNode) {
    return (
      <div className="p-4 text-[12px] text-text-secondary">
        {t('panel.selectNodeFirstCanvas')}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 p-3 text-text-primary">
      <SetterGroup title="Style JSON">
        <textarea
          aria-label="style json"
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
        <div className="text-[11px] text-text-secondary"
          dangerouslySetInnerHTML={{ __html: t('style.supportHint') }}
        />
      </SetterGroup>
    </div>
  );
}

interface EventSetterProps {
  selectedNode?: SchemaNode;
  contract?: ComponentContract;
  schema?: PageSchema;
  onPatchSchema?: (patch: Partial<PageSchema>) => void;
  onPatchEvents?: (patch: Record<string, unknown>) => void;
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

function isRootSelection(selectedNode: SchemaNode | undefined, schema: PageSchema | undefined): boolean {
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

function EventSetter({ selectedNode, contract, schema, onPatchSchema, onPatchEvents }: EventSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [watcherWarnings, setWatcherWarnings] = useState<string[]>([]);
  const [showPageEvents, setShowPageEvents] = useState(false);

  const availableMethods = Object.keys(schema?.methods ?? {});
  const rootSelected = isRootSelection(selectedNode, schema);

  useEffect(() => {
    setShowPageEvents(!selectedNode || rootSelected);
  }, [rootSelected, selectedNode]);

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
    const patchLifecycle = (key: keyof LifecycleDef, methodName: string) => {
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

    const patchWatcherAt = (
      index: number,
      updater: (watcher: WatcherDef) => WatcherDef,
    ) => {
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
      const nextWatchers = watchers.filter((_, watcherIndex) => watcherIndex !== index);
      onPatchSchema({ watchers: nextWatchers });
    };

    return (
      <div className="flex flex-col gap-4 p-3 text-text-primary">
        <div className="rounded-md border border-border-ide/80 overflow-hidden">
          <div className="px-3 py-2 text-[12px] font-semibold text-text-secondary uppercase border-b border-border-ide/60">
            {t('pageEvents.lifecycleTitle')}
          </div>
          <div className="p-3 flex flex-col gap-2">
            {(['onLoad', 'onMount', 'onUnmount'] as const).map((key) => {
              const action = lifecycle[key]?.[0];
              const methodValue =
                action?.type === 'callMethod' && typeof action.name === 'string' ? action.name : '';
              return (
                <div className="flex items-center gap-2 min-w-0">
                  <label
                    className="shrink-0 w-[56px] text-[12px] text-text-primary/90 truncate"
                    title={t(`pageEvents.${key}`)}
                  >
                    {t(`pageEvents.${key}`)}
                  </label>
                  <div className="min-w-0 flex-1">
                    <MethodBindInput
                      value={methodValue}
                      methods={availableMethods}
                      placeholder="bind method..."
                      ariaLabel={`${key} lifecycle handler`}
                      onChange={(methodName) => patchLifecycle(key, methodName)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-md border border-border-ide/80 overflow-hidden">
          <div className="px-3 py-2 flex items-center justify-between border-b border-border-ide/60">
            <span className="text-[12px] font-semibold text-text-secondary uppercase">
              {t('pageEvents.watchersTitle')}
            </span>
            <button
              type="button"
              className="text-[12px] text-primary hover:text-primary/80 transition-colors"
              onClick={addWatcher}
            >
              + {t('events.addNew')}
            </button>
          </div>
          <div className="p-3 flex flex-col gap-2">
            {watchers.length === 0 ? (
              <div className="text-[12px] text-text-secondary border border-dashed border-border-ide rounded p-3">
                {t('pageEvents.emptyWatchers')}
              </div>
            ) : null}

            {watchers.map((watcher, index) => {
              const watcherRowKey = resolveWatcherRowKey(watcher, index);
              const sources = normalizeWatcherSources(watcher);
              const methodName = normalizeWatcherMethod(watcher);
              return (
                <div key={watcherRowKey} className="rounded-lg border border-primary/60 bg-primary/5 overflow-hidden">
                  <div className="px-3 py-2 flex flex-col gap-2">
                    <div className="flex items-center min-w-0">
                      <VariableSelectInput
                        mode="multiple"
                        schema={schema}
                        value={sources}
                        placeholder={t('pageEvents.watchPathPlaceholder')}
                        ariaLabel={`watcher-${index + 1}-sources`}
                        allowedCategories={['state', 'params']}
                        allowMissingSelections={true}
                        onChange={(nextSources) => {
                          patchWatcherAt(index, (current) => ({
                            ...current,
                            ...buildWatcherSourcePatch(nextSources),
                          }));
                        }}
                      />
                    </div>
                    <div className="flex items-center gap-2 min-w-0">
                      <ArrowRight size={14} className="text-text-secondary shrink-0" />
                      <MethodBindInput
                        value={methodName}
                        methods={availableMethods}
                        placeholder="bind method..."
                        ariaLabel={`watcher-${index + 1}-handler`}
                        className="flex-1 min-w-0"
                        onChange={(nextMethod) => {
                          patchWatcherAt(index, (current) => ({
                            ...current,
                            methodName: nextMethod,
                            handler: nextMethod ? [{ type: 'callMethod', name: nextMethod }] : [],
                          }));
                        }}
                      />
                    </div>
                  </div>
                  <div className="px-3 py-2 border-t border-border-ide/60 flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-[12px] text-text-primary/90">
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-border-ide accent-primary"
                        checked={watcher.enabled !== false}
                        onChange={(event) => {
                          patchWatcherAt(index, (current) => ({
                            ...current,
                            enabled: event.target.checked,
                          }));
                        }}
                      />
                      {t('pageEvents.enabled')}
                    </label>
                    <button
                      type="button"
                      className="text-text-secondary hover:text-red-400 transition-colors"
                      onClick={() => removeWatcher(index)}
                      aria-label={t('columns.delete')}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}

            <div className="text-[12px] text-text-secondary">
              {t('pageEvents.watchersHint')}
            </div>

            {watcherWarnings.length > 0 ? (
              <div className="rounded border border-yellow-500/40 bg-yellow-500/10 p-2 text-[11px] text-yellow-300">
                {watcherWarnings.map((warning, index) => (
                  <div key={`${warning}-${index}`}>{warning}</div>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (!selectedNode) {
    return (
      <div className="p-4 text-[12px] text-text-secondary">
        {t('panel.selectNodeFirstCanvas')}
      </div>
    );
  }

  const eventRecord = selectedNode.events ?? {};
  const contractEventNames = contract?.events ? Object.keys(contract.events) : [];
  const schemaEventNames = Object.keys(eventRecord);
  const eventNamesUnion = Array.from(new Set([...contractEventNames, ...schemaEventNames])).sort((a, b) =>
    a.localeCompare(b),
  );
  const hasContractEvents = contractEventNames.length > 0;

  return (
    <div className="flex flex-col gap-3 p-3 text-text-primary">
      <div className="rounded-md border border-border-ide/80 overflow-hidden">
        <div className="px-3 py-2 flex justify-between items-center border-b border-border-ide/60">
          <span className="text-[12px] font-semibold text-text-secondary uppercase">{t('events.boundEvents')}</span>
          {!hasContractEvents ? (
            <button
              type="button"
              className="text-[12px] text-primary hover:text-primary/80 transition-colors"
              onClick={() => {
                if (eventRecord.onClick) {
                  return;
                }
                onPatchEvents?.({ onClick: [] });
              }}
            >
              + {t('events.addNew')}
            </button>
          ) : null}
        </div>
        <div className="p-3 flex flex-col gap-2">
          {eventNamesUnion.length === 0 ? (
            <div className="text-[12px] text-text-secondary border border-dashed border-border-ide rounded p-3">
              {t('empty.noEvents')}
            </div>
          ) : null}

          {eventNamesUnion.map((eventName) => {
            const actions = eventRecord[eventName];
            const simpleBoundMethod = readBoundMethodName(actions);
            return (
              <div key={eventName} className="rounded border border-border-ide/70 bg-bg-canvas">
                <div className="p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="shrink-0 w-[56px] text-[12px] text-text-primary/90 truncate"
                      title={eventName}
                    >
                      {eventName}
                    </span>
                    <div className="min-w-0 flex-1">
                      <MethodBindInput
                        value={simpleBoundMethod}
                        methods={availableMethods}
                        placeholder="bind method..."
                        ariaLabel={`${eventName} method bind`}
                        onChange={(method) => {
                          const methodName = method.trim();
                          const nextChain = methodName ? [{ type: 'callMethod', name: methodName }] : [];
                          onPatchEvents?.({ [eventName]: nextChain });
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface LogicSetterProps {
  selectedNode?: SchemaNode;
  onPatchLogic?: (patch: Record<string, unknown>) => void;
}

function parseLogicPatch(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }
  const parsed = JSON.parse(trimmed) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(i18n.t('pluginSetter:errors.logicMustBeObject'));
  }
  const source = parsed as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const key of ['if', 'show', 'loop']) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      result[key] = source[key];
    }
  }
  return result;
}

function formatLogicValue(node: SchemaNode | undefined): string {
  if (!node) {
    return '{}';
  }
  const payload: Record<string, unknown> = {};
  if (node.if !== undefined) {
    payload.if = node.if;
  }
  if (node.show !== undefined) {
    payload.show = node.show;
  }
  if (node.loop !== undefined) {
    payload.loop = node.loop;
  }
  return JSON.stringify(payload, null, 2);
}

function LogicSetter({ selectedNode, onPatchLogic }: LogicSetterProps) {
  const { t } = useTranslation('pluginSetter');
  const [draft, setDraft] = useState('{}');
  const [error, setError] = useState<string | undefined>(undefined);

  useEffect(() => {
    setDraft(formatLogicValue(selectedNode));
    setError(undefined);
  }, [selectedNode?.id, selectedNode?.if, selectedNode?.show, selectedNode?.loop]);

  return (
    <SetterGroup title="Logic JSON">
      <textarea
        aria-label="logic json"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => {
          try {
            const patch = parseLogicPatch(event.target.value);
            onPatchLogic?.(patch);
            setError(undefined);
          } catch (err) {
            const message = err instanceof Error ? err.message : t('errors.logicJsonParseFailed');
            setError(message);
          }
        }}
        className="w-full min-h-[140px] bg-bg-canvas border border-border-ide rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/20"
      />
      {error ? <div className="text-[11px] text-red-400">{error}</div> : null}
      <div className="text-[11px] text-text-secondary">
        {t('logic.editHint')}
      </div>
    </SetterGroup>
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

interface PropertyFieldProps {
  label: string;
  propKey?: string; // 原始英文属性名，用于 hover tooltip
  value: unknown;
  schema?: PageSchema | undefined;
  controlType?: PropControlType;
  options?: ContractProp['enum'];
  setterConfig?: ContractPropSetterConfig;
  pluginContext?: PluginContext;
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
  propKey,
  value,
  schema,
  controlType = 'input',
  options = [],
  setterConfig,
  pluginContext,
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
  const [commandResult, setCommandResult] = useState<ContractCommandEnumResult>({ options: [] });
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

    let cancelled = false;
    setCommandLoading(true);
    setCommandError(undefined);
    Promise.resolve()
      .then(() => executeCommand(commandId, commandPayload))
      .then((result) => {
        if (cancelled) {
          return;
        }
        setCommandResult(normalizeCommandEnumResult(result));
      })
      .catch((reason: unknown) => {
        if (cancelled) {
          return;
        }
        setCommandResult({ options: [] });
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
  }, [commandId, commandPayload, commandPayloadKey, executeCommand, isCommandSelect, t]);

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
        ? options.flatMap((item) => {
          if (isContractEnumOption(item)) {
            const rawValue = item.value;
            const fallbackLabel = item.label ?? String(rawValue);
            return [{
              domValue: encodeEnumDomValue(rawValue),
              rawValue,
              label: t(`propEnumLabels.${propKey ?? label}.${String(rawValue)}`, fallbackLabel),
            }];
          }
          if (isEnumPrimitiveValue(item)) {
            return [{
              domValue: encodeEnumDomValue(item),
              rawValue: item,
              label: t(`propEnumLabels.${propKey ?? label}.${String(item)}`, String(item)),
            }];
          }
          return [];
        })
        : [];

    if (
      isEnumPrimitiveValue(value)
      && !(isCommandSelect && value === '')
      && !normalized.some((option) => areEnumValuesEqual(option.rawValue, value))
    ) {
      normalized.unshift({
        domValue: encodeEnumDomValue(value),
        rawValue: value,
        label: isCommandSelect
          ? String(value)
          : t(`propEnumLabels.${propKey ?? label}.${String(value)}`, String(value)),
      });
    }

    return normalized;
  }, [commandResult.options, isCommandSelect, label, options, propKey, t, value]);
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
  const selectedOptionValue = selectedOption?.domValue ?? (
    isEnumPrimitiveValue(value) && !(isCommandSelect && value === '')
      ? encodeEnumDomValue(value)
      : ''
  );
  const selectPlaceholder = isCommandSelect && selectOptions.length === 0
    ? commandLoading
      ? t('props.commandEnumLoading')
      : commandError
        ? t('props.commandEnumLoadFailed')
        : t('empty.commandEnumOptions')
    : undefined;
  const commandSelectionMissing = isCommandSelect
    && !commandLoading
    && isEnumPrimitiveValue(value)
    && value !== ''
    && !commandResult.options.some((option) => areEnumValuesEqual(option.value, value));
  const derivedCommandError = commandError
    ?? (
      isCommandSelect
      && !commandLoading
      && required
      && commandResult.options.length === 0
        ? t('errors.commandEnumRequiredOptionsEmpty')
        : commandSelectionMissing
          ? t('errors.commandEnumSelectedValueMissing')
          : undefined
    );
  const fieldError = error ?? derivedCommandError;
  const useExpressionInput = isExpression && (controlType === 'input' || controlType === 'textarea');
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
        title={propKey ?? label} // hover 显示英文 key
        className={labelClassName}
      >
        <span className="truncate flex items-center gap-1">
          {displayLabel}
          {required ? <span className="text-red-500"> *</span> : null}
          {description ? (
            <span title={t(`propDescriptions.${label}`, description)} className="text-text-muted cursor-help">
              <CircleHelp size={10} />
            </span>
          ) : null}
        </span>
        {isExpression ? (
          <span className="bg-yellow-500/20 text-yellow-500 rounded px-1 flex items-center gap-0.5 ml-2 shrink-0">
            <Link2 size={10} />
            <span className="text-[9px]">{t('props.expression')}</span>
          </span>
        ) : null}
        {canReset ? (
          <button
            type="button"
            aria-label={`${displayLabel}-reset`}
            onClick={onReset}
            className="ml-2 rounded border border-border-ide px-1.5 py-0.5 text-[9px] text-text-secondary hover:text-text-primary hover:bg-bg-activity-bar"
          >
            {t('common.reset')}
          </button>
        ) : null}
      </label>
      <div className="flex items-center gap-2 group relative">
        {isColor ? (
          <div
            className="w-4 h-4 rounded-sm border border-border-ide shrink-0"
            style={{ backgroundColor: displayValue }}
          />
        ) : null}

        {controlType === 'checkbox' ? (
          <input
            id={inputId}
            aria-label={ariaLabel}
            type="checkbox"
            checked={Boolean(value)}
            disabled={readOnly}
            onChange={(event) => {
              onChange?.(event.target.checked);
              onCommit?.(event.target.checked);
            }}
            className={`size-4 accent-primary ${fieldError ? 'ring-1 ring-red-400' : ''}`}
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
            className={`flex-1 bg-bg-canvas border rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 w-full min-w-0 ${controlClassName} ${
              isExpression ? 'font-mono text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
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
            className={`flex-1 w-full min-w-0 ${fieldError ? 'border-red-400/70 ring-1 ring-red-500/20 rounded' : ''} ${
              isExpression ? 'font-mono text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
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
            className={`flex-1 bg-bg-canvas border rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 w-full min-w-0 ${controlClassName} ${
              isExpression ? 'font-mono text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
            }`}
          />
        ) : null}

        {controlType === 'select' ? (
          <select
            id={inputId}
            aria-label={ariaLabel}
            value={selectedOptionValue}
            disabled={readOnly || (isCommandSelect && commandLoading && selectOptions.length === 0)}
            onChange={(event) => {
              const nextOption = selectOptions.find((option) => option.domValue === event.target.value);
              const nextValue = nextOption?.rawValue ?? (
                selectOptions.find((option) => String(option.rawValue) === event.target.value)?.rawValue
                ?? event.target.value
              );
              onChange?.(nextValue);
              onCommit?.(nextValue);
            }}
            className={`flex-1 bg-bg-canvas border rounded px-2 py-1 text-[12px] text-text-primary focus:outline-none focus:ring-1 appearance-none w-full min-w-0 ${controlClassName}`}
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

        {controlType === 'textarea' && !useExpressionInput ? (
          <textarea
            id={inputId}
            aria-label={ariaLabel}
            value={displayValue}
            readOnly={readOnly}
            onChange={(event) => onChange?.(event.target.value)}
            onBlur={(event) => onCommit?.(event.target.value)}
            className={`flex-1 min-h-[88px] bg-bg-canvas border rounded px-2 py-1 text-[11px] font-mono text-text-primary focus:outline-none focus:ring-1 w-full min-w-0 ${controlClassName} ${
              isExpression ? 'text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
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
            className={`flex-1 min-h-[88px] w-full min-w-0 ${fieldError ? 'border-red-400/70 ring-1 ring-red-500/20 rounded' : ''} ${
              isExpression ? 'text-yellow-400 border-yellow-500/50 bg-yellow-500/5' : ''
            }`}
          />
        ) : null}
      </div>
      {fieldError ? <div className="mt-1 text-[11px] text-red-400">{fieldError}</div> : null}
    </div>
  );
}
