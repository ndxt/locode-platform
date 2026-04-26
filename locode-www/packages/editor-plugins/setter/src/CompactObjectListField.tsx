import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { ContractEnumOption, ContractProp, ContractPropSetterColumn } from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import { ChevronDown, CircleHelp, GripVertical, Plus, Trash2 } from 'lucide-react';

export type CompactObjectListRow = Record<string, unknown>;

type CompactListControlType = 'input' | 'select' | 'number' | 'checkbox' | 'textarea' | 'enumList';
type CompactDropPosition = 'before' | 'after';

interface CompactDropTarget {
  index: number;
  position: CompactDropPosition;
  lineOffset: number;
}

export interface CompactObjectListFieldAdapter {
  getValue?: (row: CompactObjectListRow, column: ContractPropSetterColumn) => unknown;
  setValue?: (
    row: CompactObjectListRow,
    value: unknown,
    column: ContractPropSetterColumn,
  ) => CompactObjectListRow;
  parseValue?: (raw: unknown, column: ContractPropSetterColumn) => unknown;
  formatValue?: (value: unknown, column: ContractPropSetterColumn) => string;
}

export interface CompactObjectListFieldProps {
  label: string;
  rows: CompactObjectListRow[];
  columns: ContractPropSetterColumn[];
  rowTemplate?: CompactObjectListRow;
  readOnly?: boolean;
  sortable?: boolean;
  confirmDelete?: boolean;
  addLabel?: string;
  emptyLabel?: string;
  rowTitleKey?: string;
  rowKeyField?: string;
  unwrapWrapper?: boolean;
  showAdvancedSummary?: boolean;
  rowLabel?: (index: number) => string;
  testIdPrefix?: string;
  deleteTestIdPrefix?: string;
  fieldAdapters?: Record<string, CompactObjectListFieldAdapter>;
  onChange: (rows: CompactObjectListRow[]) => void;
}

interface CompactEnumOption {
  domValue: string;
  rawValue: string | number | boolean;
  label: string;
}

const COMPACT_INPUT_CLASS =
  'h-[22px] w-full max-w-full min-w-0 box-border truncate rounded border border-border-ide bg-bg-canvas px-1.5 text-[12px] font-normal leading-4 outline-none focus:border-primary focus:ring-1 focus:ring-primary/30';
const COMPACT_SELECT_CLASS =
  'h-[22px] w-full max-w-full min-w-0 box-border rounded border border-border-ide bg-bg-canvas px-1 text-[12px] font-normal leading-4 outline-none focus:border-primary focus:ring-1 focus:ring-primary/30';

function CompactBooleanSwitch({
  ariaLabel,
  checked,
  disabled,
  onChange,
}: {
  ariaLabel: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={checked}
      disabled={disabled}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
        checked ? 'border-primary bg-primary' : 'border-border-ide bg-bg-sidebar'
      } disabled:cursor-not-allowed disabled:opacity-60`}
      onClick={() => onChange(!checked)}
    >
      <span
        className={`size-4 rounded-full shadow-sm ring-1 ring-black/5 transition-transform ${
          checked ? 'translate-x-4 bg-white' : 'translate-x-0.5 bg-text-muted/70'
        }`}
      />
    </button>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isEnumOption(value: unknown): value is ContractEnumOption {
  return isRecord(value) && 'value' in value;
}

function isEnumPrimitive(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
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
    if (raw === '') {
      return undefined;
    }
    if (typeof raw === 'number') {
      return raw;
    }
    if (typeof raw === 'string') {
      const parsed = Number(raw);
      return Number.isNaN(parsed) ? raw : parsed;
    }
    return raw;
  }
  if (
    contractProp.type === 'object' ||
    contractProp.type === 'array' ||
    contractProp.type === 'SchemaNode'
  ) {
    if (typeof raw !== 'string') {
      return raw;
    }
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

function normalizeEnumOptions(prop: ContractProp): CompactEnumOption[] {
  if (!Array.isArray(prop.enum)) {
    return [];
  }
  return prop.enum
    .map((entry, index) => {
      const rawValue = isEnumOption(entry) ? entry.value : entry;
      if (!isEnumPrimitive(rawValue)) {
        return undefined;
      }
      return {
        rawValue,
        domValue: String(rawValue),
        label: isEnumOption(entry) ? (entry.label ?? String(rawValue)) : String(rawValue),
      };
    })
    .filter((entry): entry is CompactEnumOption => Boolean(entry));
}

function normalizePropSetter(prop: ContractProp) {
  return typeof prop.setter === 'string' ? { type: prop.setter } : prop.setter;
}

function resolveControlType(prop: ContractProp, value: unknown): CompactListControlType {
  const setter = normalizePropSetter(prop);
  if (prop.allowExpression && typeof value === 'string' && isExpressionLiteral(value)) {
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
    setter?.type === 'rightValue'
  ) {
    return 'input';
  }
  if (prop.type === 'enum' && Array.isArray(prop.enum) && prop.enum.length > 0) {
    return 'select';
  }
  if (prop.type === 'boolean') {
    return 'checkbox';
  }
  if (prop.type === 'number') {
    return 'number';
  }
  if (prop.type === 'object' || prop.type === 'array') {
    return 'textarea';
  }
  if (prop.type === 'SchemaNode' && value != null && typeof value !== 'string') {
    return 'textarea';
  }
  return 'input';
}

function moveRow<T>(
  rows: T[],
  fromIndex: number,
  toIndex: number,
  position: CompactDropPosition = fromIndex < toIndex ? 'after' : 'before',
): T[] {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= rows.length || toIndex >= rows.length) {
    return rows;
  }
  const next = [...rows];
  const [moved] = next.splice(fromIndex, 1);
  if (!moved) {
    return rows;
  }
  let insertIndex = position === 'after' ? toIndex + 1 : toIndex;
  if (fromIndex < insertIndex) {
    insertIndex -= 1;
  }
  if (insertIndex === fromIndex) {
    return rows;
  }
  next.splice(Math.max(0, Math.min(insertIndex, next.length)), 0, moved);
  return next;
}

function isActivePointerEvent(event: PointerEvent, drag: { pointerId: number }): boolean {
  return event.pointerId === drag.pointerId || event.pointerId == null || event.pointerId === 0;
}

function resolveDropTargetFromClientY(
  listElement: HTMLElement,
  clientY: number,
  sourceIndex: number | null,
): CompactDropTarget | null {
  const rowElements = Array.from(
    listElement.querySelectorAll<HTMLElement>('[data-compact-list-row-index]'),
  );
  if (rowElements.length === 0) {
    return null;
  }

  const listRect = listElement.getBoundingClientRect();
  let closest: CompactDropTarget | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;

  rowElements.forEach((rowElement) => {
    const index = Number(rowElement.dataset.compactListRowIndex);
    if (!Number.isInteger(index)) {
      return;
    }
    const rect = rowElement.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;
    const position = clientY >= midpoint ? 'after' : 'before';
    const targetY = position === 'after' ? rect.bottom : rect.top;
    const distance = Math.abs(clientY - targetY);
    if (distance < closestDistance) {
      closestDistance = distance;
      const resolvedPosition =
        rect.height > 0
          ? position
          : sourceIndex != null && sourceIndex < index
            ? 'after'
            : 'before';
      closest = {
        index,
        position: resolvedPosition,
        lineOffset: (resolvedPosition === 'after' ? rect.bottom : rect.top) - listRect.top,
      };
    }
  });

  return closest;
}

function getColumnLabel(column: ContractPropSetterColumn): string {
  return column.label ?? column.key;
}

function getColumnValue(
  row: CompactObjectListRow,
  column: ContractPropSetterColumn,
  adapter: CompactObjectListFieldAdapter | undefined,
): unknown {
  if (adapter?.getValue) {
    return adapter.getValue(row, column);
  }
  return row[column.key] ?? column.prop.default;
}

function setColumnValue(
  row: CompactObjectListRow,
  column: ContractPropSetterColumn,
  adapter: CompactObjectListFieldAdapter | undefined,
  value: unknown,
): CompactObjectListRow {
  if (adapter?.setValue) {
    return adapter.setValue(row, value, column);
  }
  const next = { ...row };
  if (value === undefined) {
    delete next[column.key];
  } else {
    next[column.key] = value;
  }
  return next;
}

function resolveSummaryValue(column: ContractPropSetterColumn, value: unknown): string | undefined {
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
      return getColumnLabel(column);
    }
    return `${getColumnLabel(column)}:false`;
  }
  const text = formatValue(value, '');
  if (!text.trim()) {
    return undefined;
  }
  const prefix = typeof summary === 'object' ? (summary.prefix ?? '') : '';
  return `${prefix}${text}`;
}

export function CompactObjectListField({
  label,
  rows,
  columns,
  rowTemplate = {},
  readOnly = false,
  sortable = true,
  confirmDelete = true,
  addLabel,
  emptyLabel,
  rowTitleKey,
  rowKeyField,
  unwrapWrapper = false,
  showAdvancedSummary = true,
  rowLabel,
  testIdPrefix = 'compact-list',
  deleteTestIdPrefix,
  fieldAdapters,
  onChange,
}: CompactObjectListFieldProps) {
  const { t } = useTranslation('pluginSetter');
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<CompactDropTarget | null>(null);
  const [confirmingDeleteIndex, setConfirmingDeleteIndex] = useState<number | null>(null);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const listRef = useRef<HTMLDivElement | null>(null);
  const rowsRef = useRef(rows);
  const dropTargetRef = useRef<CompactDropTarget | null>(null);
  const pointerDragRef = useRef<{ sourceIndex: number; pointerId: number } | null>(null);
  const pointerDragCleanupRef = useRef<((resetUi?: boolean) => void) | null>(null);

  const primaryColumns = columns.filter((column) => column.placement !== 'advanced');
  const advancedColumns = columns.filter((column) => column.placement === 'advanced');
  const columnKeysSignature = columns.map((column) => column.key).join('\u001f');
  const canSort = sortable && !readOnly && rows.length > 1;
  const canMutate = !readOnly;

  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);

  useEffect(() => {
    setDraftValues({});
  }, [rows, columnKeysSignature]);

  useEffect(() => {
    return () => {
      pointerDragCleanupRef.current?.(false);
    };
  }, []);

  const resolveRowLabel = (index: number) => {
    if (rowLabel) {
      return rowLabel(index);
    }
    const row = rows[index];
    const rowTitle =
      rowTitleKey && row && typeof row[rowTitleKey] === 'string' ? row[rowTitleKey].trim() : '';
    return rowTitle || `${label} ${index + 1}`;
  };

  const setActiveDropTarget = (target: CompactDropTarget | null) => {
    dropTargetRef.current = target;
    setDropTarget((current) =>
      current?.index === target?.index &&
      current?.position === target?.position &&
      current?.lineOffset === target?.lineOffset
        ? current
        : target,
    );
  };

  const commitRowValue = (
    rowIndex: number,
    column: ContractPropSetterColumn,
    rawValue: unknown,
  ) => {
    const adapter = fieldAdapters?.[column.key];
    const currentRow = rows[rowIndex];
    if (!currentRow) {
      return;
    }
    const parsed = adapter?.parseValue
      ? adapter.parseValue(rawValue, column)
      : parseValueByContractType(rawValue, column.prop);
    const currentValue = getColumnValue(currentRow, column, adapter);
    if (isSameValue(parsed, currentValue)) {
      return;
    }
    onChange(
      rows.map((row, index) =>
        index === rowIndex ? setColumnValue(row, column, adapter, parsed) : row,
      ),
    );
  };

  const getDraftKey = (rowIndex: number, column: ContractPropSetterColumn) =>
    `${rowIndex}:${column.key}`;

  const setDraftValue = (draftKey: string, nextValue: string) => {
    setDraftValues((current) =>
      current[draftKey] === nextValue ? current : { ...current, [draftKey]: nextValue },
    );
  };

  const clearDraftValue = (draftKey: string) => {
    setDraftValues((current) => {
      if (!(draftKey in current)) {
        return current;
      }
      const next = { ...current };
      delete next[draftKey];
      return next;
    });
  };

  const commitDraftValue = (
    rowIndex: number,
    column: ContractPropSetterColumn,
    draftKey: string,
    rawValue: string,
  ) => {
    commitRowValue(rowIndex, column, rawValue);
    clearDraftValue(draftKey);
  };

  const handleAdd = () => {
    setConfirmingDeleteIndex(null);
    setExpandedIndex(null);
    const nextRow = { ...rowTemplate };
    if (rowKeyField && typeof nextRow[rowKeyField] === 'string') {
      const baseValue = nextRow[rowKeyField].trim() || rowKeyField;
      const existingValues = new Set(rows.map((row) => String(row[rowKeyField] ?? '')));
      let nextValue = `${baseValue}${rows.length + 1}`;
      let suffix = rows.length + 1;
      while (existingValues.has(nextValue)) {
        suffix += 1;
        nextValue = `${baseValue}${suffix}`;
      }
      nextRow[rowKeyField] = nextValue;
    }
    onChange([...rows, nextRow]);
  };

  const handleDelete = (index: number) => {
    setConfirmingDeleteIndex(null);
    setExpandedIndex(null);
    onChange(rows.filter((_, rowIndex) => rowIndex !== index));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLButtonElement>, sourceIndex: number) => {
    if (!canSort || (event.button != null && event.button !== 0)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    pointerDragCleanupRef.current?.();
    const handleElement = event.currentTarget;
    const ownerDocument = handleElement.ownerDocument;
    const ownerWindow = ownerDocument.defaultView ?? window;
    const previousCursor = ownerDocument.body.style.cursor;
    const previousUserSelect = ownerDocument.body.style.userSelect;
    const pointerId = event.pointerId;

    try {
      handleElement.setPointerCapture(pointerId);
    } catch {
      // Pointer capture can fail in test environments; document listeners still drive the drag.
    }

    let cleanedUp = false;
    const cleanupPointerDrag = (resetUi = true) => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      ownerWindow.removeEventListener('pointermove', handlePointerMove);
      ownerWindow.removeEventListener('pointerup', handlePointerUp);
      ownerWindow.removeEventListener('pointercancel', handlePointerCancel);
      try {
        if (handleElement.hasPointerCapture(pointerId)) {
          handleElement.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors from browsers or test environments without full pointer capture.
      }
      pointerDragRef.current = null;
      if (pointerDragCleanupRef.current === cleanupPointerDrag) {
        pointerDragCleanupRef.current = null;
      }
      ownerDocument.body.style.cursor = previousCursor;
      ownerDocument.body.style.userSelect = previousUserSelect;
      if (resetUi) {
        setDraggingIndex(null);
        setActiveDropTarget(null);
      }
    };

    const handlePointerMove = (pointerEvent: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag || !isActivePointerEvent(pointerEvent, drag)) {
        return;
      }
      pointerEvent.preventDefault();
      const listElement = listRef.current;
      if (!listElement) {
        setActiveDropTarget(null);
        return;
      }
      setActiveDropTarget(
        resolveDropTargetFromClientY(listElement, pointerEvent.clientY, sourceIndex),
      );
    };

    const handlePointerUp = (pointerEvent: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag || !isActivePointerEvent(pointerEvent, drag)) {
        return;
      }
      pointerEvent.preventDefault();
      const listElement = listRef.current;
      const target =
        dropTargetRef.current ??
        (listElement
          ? resolveDropTargetFromClientY(listElement, pointerEvent.clientY, drag.sourceIndex)
          : null);
      const currentRows = rowsRef.current;
      const nextRows = target
        ? moveRow(currentRows, drag.sourceIndex, target.index, target.position)
        : currentRows;
      cleanupPointerDrag();
      if (nextRows !== currentRows) {
        onChange(nextRows);
      }
    };

    const handlePointerCancel = (pointerEvent: PointerEvent) => {
      const drag = pointerDragRef.current;
      if (!drag || !isActivePointerEvent(pointerEvent, drag)) {
        return;
      }
      cleanupPointerDrag();
    };

    pointerDragRef.current = { sourceIndex, pointerId };
    pointerDragCleanupRef.current = cleanupPointerDrag;
    ownerDocument.body.style.cursor = 'grabbing';
    ownerDocument.body.style.userSelect = 'none';
    ownerWindow.addEventListener('pointermove', handlePointerMove, { passive: false });
    ownerWindow.addEventListener('pointerup', handlePointerUp, { passive: false });
    ownerWindow.addEventListener('pointercancel', handlePointerCancel, { passive: false });
    setDraggingIndex(sourceIndex);
    setActiveDropTarget(null);
    setConfirmingDeleteIndex(null);
    setExpandedIndex(null);
  };

  const renderControl = (
    row: CompactObjectListRow,
    rowIndex: number,
    column: ContractPropSetterColumn,
  ) => {
    const adapter = fieldAdapters?.[column.key];
    const value = getColumnValue(row, column, adapter);
    const controlType = resolveControlType(column.prop, value);
    const fieldLabel = getColumnLabel(column);
    const ariaLabel = `${resolveRowLabel(rowIndex)} ${fieldLabel}`;
    const displayValue = adapter?.formatValue
      ? adapter.formatValue(value, column)
      : formatValue(value, '');
    const draftKey = getDraftKey(rowIndex, column);
    const draftValue = draftValues[draftKey] ?? displayValue;

    if (controlType === 'checkbox') {
      return (
        <CompactBooleanSwitch
          ariaLabel={ariaLabel}
          checked={Boolean(value)}
          disabled={readOnly}
          onChange={(checked) => commitRowValue(rowIndex, column, checked)}
        />
      );
    }

    if (controlType === 'select') {
      const options = normalizeEnumOptions(column.prop);
      const setter = normalizePropSetter(column.prop);
      const selectedOption = options.find((option) => isSameValue(option.rawValue, value));
      const hideDefaultOption = setter?.hideDefaultOption === true;
      const canUseSegmented =
        options.length > 0 && options.length <= 4 && options.every((option) => option.label.length <= 8);
      if (canUseSegmented) {
        const isDefaultSelected =
          !hideDefaultOption && selectedOption === undefined && value === undefined;
        return (
          <div
            role="radiogroup"
            aria-label={ariaLabel}
            className="flex h-[22px] min-w-0 rounded border border-border-ide bg-bg-canvas p-0.5"
          >
            {!hideDefaultOption ? (
              <button
                type="button"
                role="radio"
                aria-checked={isDefaultSelected}
                disabled={readOnly}
                className={`min-w-0 flex-1 rounded px-1 text-[10.5px] leading-4 transition-colors ${
                  isDefaultSelected
                    ? 'bg-primary text-white'
                    : 'text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary'
                } disabled:cursor-not-allowed disabled:opacity-60`}
                onClick={() => commitRowValue(rowIndex, column, undefined)}
              >
                {t('compactList.defaultOption')}
              </button>
            ) : null}
            {options.map((option, index) => {
              const selected = isSameValue(option.rawValue, value);
              return (
                <button
                  key={`${option.domValue}-${index}`}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={readOnly}
                  className={`min-w-0 flex-1 truncate rounded px-1 text-[10.5px] leading-4 transition-colors ${
                    selected
                      ? 'bg-primary text-white'
                      : 'text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                  onClick={() => commitRowValue(rowIndex, column, option.rawValue)}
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
          className={COMPACT_SELECT_CLASS}
          value={selectedOption?.domValue ?? ''}
          disabled={readOnly}
          onChange={(event) => {
            const selectedOption = options.find((option) => option.domValue === event.target.value);
            const selectedValue =
              selectedOption?.rawValue ??
              (event.target.value === '' ? undefined : event.target.value);
            commitRowValue(rowIndex, column, selectedValue);
          }}
        >
          {!hideDefaultOption ? <option value="">{t('compactList.defaultOption')}</option> : null}
          {options.map((option, index) => (
            <option key={`${option.domValue}-${index}`} value={option.domValue}>
              {option.label}
            </option>
          ))}
        </select>
      );
    }

    if (controlType === 'enumList') {
      const options = normalizeEnumOptions(column.prop);
      const selectedValues = Array.isArray(value)
        ? value.filter((item): item is string | number | boolean => isEnumPrimitive(item))
        : [];
      const displayOptions = [...options];
      selectedValues.forEach((item) => {
        if (!displayOptions.some((option) => isSameValue(option.rawValue, item))) {
          displayOptions.push({
            domValue: String(item),
            rawValue: item,
            label: String(item),
          });
        }
      });

      return (
        <div
          role="group"
          aria-label={ariaLabel}
          className="flex min-h-[22px] w-full min-w-0 flex-wrap items-center gap-1 rounded border border-border-ide bg-bg-canvas px-1 py-0.5"
        >
          {displayOptions.length === 0 ? (
            <span className="text-[11px] text-text-secondary">
              {t('compactList.defaultOption')}
            </span>
          ) : null}
          {displayOptions.map((option, optionIndex) => {
            const checked = selectedValues.some((item) => isSameValue(item, option.rawValue));
            return (
              <label
                key={`${option.domValue}-${optionIndex}`}
                className={`inline-flex h-[18px] items-center gap-1 rounded border px-1.5 text-[10.5px] leading-none ${
                  checked
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border-ide bg-bg-sidebar text-text-secondary'
                } ${readOnly ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-primary/30 hover:text-text-primary'}`}
              >
                <input
                  aria-label={`${ariaLabel} ${option.label}`}
                  type="checkbox"
                  className="size-3 accent-primary"
                  checked={checked}
                  disabled={readOnly}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...selectedValues, option.rawValue]
                      : selectedValues.filter((item) => !isSameValue(item, option.rawValue));
                    commitRowValue(rowIndex, column, next);
                  }}
                />
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
      );
    }

    if (controlType === 'textarea') {
      return (
        <textarea
          aria-label={ariaLabel}
          className="min-h-[48px] w-full min-w-0 rounded border border-border-ide bg-bg-canvas px-1.5 py-1 text-[11px] font-normal leading-4"
          placeholder={fieldLabel}
          value={draftValue}
          disabled={readOnly}
          onChange={(event) => setDraftValue(draftKey, event.target.value)}
          onBlur={(event) => commitDraftValue(rowIndex, column, draftKey, event.target.value)}
        />
      );
    }

    return (
      <input
        aria-label={ariaLabel}
        type={controlType === 'number' ? 'number' : 'text'}
        className={COMPACT_INPUT_CLASS}
        placeholder={fieldLabel}
        value={draftValue}
        disabled={readOnly}
        onChange={(event) => setDraftValue(draftKey, event.target.value)}
        onBlur={(event) => commitDraftValue(rowIndex, column, draftKey, event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commitDraftValue(rowIndex, column, draftKey, event.currentTarget.value);
          }
        }}
      />
    );
  };

  const gridColumns = [
    canSort ? '18px' : undefined,
    ...primaryColumns.map(() => 'minmax(0, 1fr)'),
    advancedColumns.length > 0
      ? showAdvancedSummary
        ? 'minmax(58px, auto)'
        : '24px'
      : undefined,
    canMutate ? '24px' : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={
        unwrapWrapper
          ? 'flex flex-col gap-1.5'
          : 'flex flex-col gap-1.5 rounded border border-border-ide bg-bg-canvas p-1.5'
      }
    >
      {!unwrapWrapper || canMutate ? (
        <div
          className={`flex items-center px-0.5 ${
            unwrapWrapper ? 'justify-end' : 'justify-between'
          }`}
        >
          {!unwrapWrapper ? (
            <span className="text-[9.5px] uppercase text-text-secondary">{label}</span>
          ) : null}
          {canMutate ? (
            <button
              type="button"
              aria-label={addLabel ?? t('compactList.add')}
              title={addLabel ?? t('compactList.add')}
              className="flex size-6 items-center justify-center rounded text-primary hover:bg-primary/10 hover:text-blue-300"
              onClick={handleAdd}
            >
              <Plus size={14} />
            </button>
          ) : null}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <div className="text-[11px] text-text-secondary">
          {emptyLabel ?? t('compactList.empty')}
        </div>
      ) : null}

      <div
        ref={listRef}
        className={`relative flex flex-col gap-1 ${
          draggingIndex != null ? 'cursor-grabbing select-none [&_*]:!cursor-grabbing' : ''
        }`}
        data-testid={`${testIdPrefix}-list`}
      >
        {draggingIndex != null && dropTarget != null && dropTarget.index !== draggingIndex ? (
          <div
            data-drop-position={dropTarget.position}
            data-testid={`${testIdPrefix}-drop-indicator`}
            className="pointer-events-none absolute left-1 right-1 z-20 h-0.5 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_0_1px_rgba(37,99,235,0.22)]"
            style={{ top: dropTarget.lineOffset }}
          />
        ) : null}
        {rows.map((row, index) => {
          const rowName = resolveRowLabel(index);
          const advancedOpen = expandedIndex === index;
          const summaryLabels = showAdvancedSummary
            ? advancedColumns
                .map((column) =>
                  resolveSummaryValue(
                    column,
                    getColumnValue(row, column, fieldAdapters?.[column.key]),
                  ),
                )
                .filter((summary): summary is string => Boolean(summary))
            : [];

          return (
            <div
              key={`${testIdPrefix}-${index}`}
              data-compact-list-row-index={index}
              data-testid={`${testIdPrefix}-row-${index}`}
              className={`grid items-center gap-1 rounded border bg-bg-sidebar p-1 transition-colors ${
                draggingIndex === index ? 'border-primary/60 opacity-70' : 'border-border-ide'
              }`}
              style={{ gridTemplateColumns: gridColumns }}
            >
              {canSort ? (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-drag-${index}`}
                  aria-label={t('compactList.dragAriaLabel', { item: rowName })}
                  title={rowName}
                  onPointerDown={(event) => handlePointerDown(event, index)}
                  className={`flex size-6 touch-none cursor-grab select-none items-center justify-center rounded text-text-secondary hover:bg-text-primary/[0.06] hover:text-text-primary active:cursor-grabbing ${
                    draggingIndex === index ? 'cursor-grabbing text-primary' : ''
                  }`}
                >
                  <GripVertical size={14} />
                </button>
              ) : null}

              {primaryColumns.map((column) => (
                <div key={column.key} className="min-w-0">
                  {renderControl(row, index, column)}
                </div>
              ))}

              {advancedColumns.length > 0 ? (
                <button
                  type="button"
                  aria-label={t(
                    advancedOpen
                      ? 'compactList.collapseAdvancedAriaLabel'
                      : 'compactList.expandAdvancedAriaLabel',
                    { item: rowName },
                  )}
                  title={t(
                    advancedOpen
                      ? 'compactList.collapseAdvancedAriaLabel'
                      : 'compactList.expandAdvancedAriaLabel',
                    { item: rowName },
                  )}
                  className={`flex h-[22px] min-w-0 items-center rounded border text-[10.5px] leading-[14px] ${
                    showAdvancedSummary ? 'justify-end gap-1 px-1' : 'justify-center px-0'
                  } ${
                    advancedOpen
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border-ide bg-bg-canvas text-text-secondary hover:border-primary/30 hover:text-text-primary'
                  }`}
                  onClick={() => {
                    setConfirmingDeleteIndex(null);
                    setExpandedIndex((current) => (current === index ? null : index));
                  }}
                >
                  {showAdvancedSummary ? (
                    <span className="flex min-w-0 flex-1 items-center justify-end gap-0.5 overflow-hidden">
                      {summaryLabels.length > 0 ? (
                        summaryLabels.slice(0, 2).map((summary) => (
                          <span
                            key={summary}
                            className="max-w-[42px] truncate rounded bg-text-primary/[0.06] px-1 text-text-secondary"
                            title={summary}
                          >
                            {summary}
                          </span>
                        ))
                      ) : (
                        <span className="truncate">{t('compactList.advanced')}</span>
                      )}
                    </span>
                  ) : null}
                  <ChevronDown
                    size={12}
                    className={`shrink-0 transition-transform ${advancedOpen ? 'rotate-180' : ''}`}
                  />
                </button>
              ) : null}

              {canMutate ? (
                <button
                  type="button"
                  aria-label={t('compactList.deleteItemAriaLabel', { item: rowName })}
                  title={t('compactList.deleteItemAriaLabel', { item: rowName })}
                  className="flex size-6 items-center justify-center rounded text-red-400 hover:bg-red-500/10 hover:text-red-300"
                  onClick={() => {
                    setExpandedIndex(null);
                    setConfirmingDeleteIndex((current) => (current === index ? null : index));
                  }}
                >
                  <Trash2 size={13} />
                </button>
              ) : null}

              {advancedOpen ? (
                <div
                  className="mt-0.5 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-1 rounded border border-border-ide/70 bg-bg-canvas/80 p-1.5"
                  style={{ gridColumn: '1 / -1' }}
                >
                  {advancedColumns.map((column) => {
                    const description = column.prop.description;

                    return (
                      <label key={column.key} className="flex min-w-0 flex-col gap-0.5">
                        <span
                          title={column.key}
                          className="flex min-w-0 items-center gap-1 text-[10px] leading-4 text-text-secondary"
                        >
                          <span className="truncate">{getColumnLabel(column)}</span>
                          {description ? (
                            <span
                              title={description}
                              aria-label={description}
                              className="shrink-0 cursor-help text-text-muted"
                            >
                              <CircleHelp size={10} />
                            </span>
                          ) : null}
                        </span>
                        <div className="min-w-0 flex-1">{renderControl(row, index, column)}</div>
                      </label>
                    );
                  })}
                </div>
              ) : null}

              {confirmingDeleteIndex === index && confirmDelete ? (
                <div
                  className="mt-0.5 flex flex-col gap-1 rounded border border-red-500/30 bg-red-500/5 px-2 py-1.5"
                  style={{ gridColumn: '1 / -1' }}
                >
                  <div className="text-[11px] leading-[15px] text-red-600 dark:text-red-400">
                    {t('compactList.deleteConfirm', { item: rowName })}
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      data-testid={`cancel-${deleteTestIdPrefix ?? testIdPrefix}-${index}`}
                      className="rounded px-2 py-1 text-[11px] leading-none text-text-secondary hover:bg-text-primary/5"
                      onClick={() => setConfirmingDeleteIndex(null)}
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="button"
                      data-testid={`confirm-${deleteTestIdPrefix ?? testIdPrefix}-${index}`}
                      className="rounded bg-red-500/10 px-2 py-1 text-[11px] font-medium leading-none text-red-600 hover:bg-red-500/20 dark:text-red-400"
                      onClick={() => handleDelete(index)}
                    >
                      {t('compactList.delete')}
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
