import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PageSchema } from '@shenbi/schema';
import { useTranslation } from '@shenbi/i18n';
import './i18n';
import {
  CATEGORY_META,
  extractVariables,
  type VariableCategory,
  type VariableOption,
} from './utils/schema-extractor';

import './styles/variable-select-input.css';

type VariableSelectMode = 'single' | 'multiple';

interface VariableSelectBaseProps {
  mode: VariableSelectMode;
  schema?: PageSchema | undefined;
  allowedCategories?: VariableCategory[] | undefined;
  placeholder?: string | undefined;
  ariaLabel?: string | undefined;
  disabled?: boolean | undefined;
  showTypeHint?: boolean | undefined;
  normalizeOnCommit?: ((value: string) => string) | undefined;
  mapOptionToValue?: ((option: VariableOption) => string) | undefined;
  mapOptionToLabel?: ((option: VariableOption) => string) | undefined;
  optionFilter?: ((option: VariableOption) => boolean) | undefined;
  externalOptions?: VariableOption[] | undefined;
  allowMissingSelections?: boolean | undefined;
  className?: string | undefined;
  inputClassName?: string | undefined;
}

export interface SingleVariableSelectInputProps extends VariableSelectBaseProps {
  mode: 'single';
  value: string;
  onChange: (value: string) => void;
}

export interface MultipleVariableSelectInputProps extends VariableSelectBaseProps {
  mode: 'multiple';
  value: string[];
  onChange: (value: string[]) => void;
}

export type VariableSelectInputProps =
  | SingleVariableSelectInputProps
  | MultipleVariableSelectInputProps;

interface NormalizedOption {
  option: VariableOption;
  value: string;
  label: string;
}

type GroupedOptions = Array<{
  category: VariableCategory;
  items: NormalizedOption[];
}>;

function defaultMapOptionToValue(option: VariableOption): string {
  return option.path;
}

function defaultMapOptionToLabel(option: VariableOption): string {
  return option.path;
}

function isSingleProps(props: VariableSelectInputProps): props is SingleVariableSelectInputProps {
  return props.mode === 'single';
}

function normalizeLookupValue(raw: string): string {
  return raw.trim();
}

function inferMissingCategory(
  rawValue: string,
  allowedCategories: VariableCategory[] | undefined,
): VariableCategory {
  const trimmed = rawValue.trim();
  const exactCategory = allowedCategories?.length === 1 ? allowedCategories[0] : undefined;
  if (exactCategory) {
    return exactCategory;
  }
  if (trimmed.startsWith('state.')) {
    return 'state';
  }
  if (trimmed.startsWith('params.')) {
    return 'params';
  }
  if (trimmed.startsWith('methods.')) {
    return 'methods';
  }
  if (trimmed.startsWith('computed.')) {
    return 'computed';
  }
  if (trimmed.startsWith('ds.')) {
    return 'ds';
  }
  return allowedCategories?.[0] ?? 'state';
}

function buildMissingOption(
  rawValue: string,
  allowedCategories: VariableCategory[] | undefined,
): VariableOption {
  const trimmed = rawValue.trim();
  const category = inferMissingCategory(trimmed, allowedCategories);

  if (category === 'methods') {
    const methodName = trimmed.startsWith('methods.') ? trimmed.slice('methods.'.length) : trimmed;
    return {
      label: methodName,
      path: `methods.${methodName}`,
      rawValue: methodName,
      category,
      status: 'missing',
      missingReason: 'not_found',
    };
  }

  const prefix = `${category}.`;
  const canonicalPath = trimmed.startsWith(prefix) ? trimmed : `${prefix}${trimmed}`;
  const label = trimmed.startsWith(prefix) ? trimmed.slice(prefix.length) : trimmed;
  const rawSelectionValue = trimmed.startsWith(prefix) ? label : trimmed;

  return {
    label,
    path: canonicalPath,
    rawValue: rawSelectionValue,
    category,
    status: 'missing',
    missingReason: 'not_found',
  };
}

export function VariableSelectInput(props: VariableSelectInputProps) {
  const { t } = useTranslation('expressionInput');
  const {
    mode,
    schema,
    allowedCategories,
    placeholder,
    ariaLabel,
    disabled = false,
    showTypeHint = true,
    normalizeOnCommit,
    mapOptionToValue = defaultMapOptionToValue,
    mapOptionToLabel = defaultMapOptionToLabel,
    optionFilter,
    externalOptions,
    allowMissingSelections = false,
    className,
    inputClassName,
  } = props;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [menuRect, setMenuRect] = useState<{
    left: number;
    top: number;
    width: number;
    maxHeight: number;
    placement: 'below' | 'above';
  } | null>(null);

  const options = useMemo(() => {
    let source = externalOptions ?? extractVariables(schema);
    if (allowedCategories && allowedCategories.length > 0) {
      const allowed = new Set(allowedCategories);
      source = source.filter((option) => allowed.has(option.category));
    }
    if (optionFilter) {
      source = source.filter(optionFilter);
    }
    return source;
  }, [allowedCategories, externalOptions, optionFilter, schema]);

  const normalizedOptions = useMemo<NormalizedOption[]>(
    () =>
      options.map((option) => ({
        option,
        value: mapOptionToValue(option),
        label: mapOptionToLabel(option),
      })),
    [mapOptionToLabel, mapOptionToValue, options],
  );

  const resolveSelection = (rawValue: string): NormalizedOption | null => {
    const normalizedRawValue = normalizeLookupValue(rawValue);
    if (!normalizedRawValue) {
      return null;
    }
    const matched = normalizedOptions.find(
      (entry) =>
        normalizeLookupValue(entry.value) === normalizedRawValue ||
        normalizeLookupValue(entry.label) === normalizedRawValue ||
        normalizeLookupValue(entry.option.path) === normalizedRawValue,
    );
    if (matched) {
      return matched;
    }
    if (!allowMissingSelections) {
      return null;
    }
    const missingOption = buildMissingOption(normalizedRawValue, allowedCategories);
    return {
      option: missingOption,
      value: mapOptionToValue(missingOption),
      label: mapOptionToLabel(missingOption),
    };
  };

  const singleValue = isSingleProps(props) ? props.value : '';
  const selectedValues = isSingleProps(props) ? [] : props.value;
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setQuery('');
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open, props]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const updateMenuRect = () => {
      const host = rootRef.current;
      if (!host) {
        return;
      }
      const rect = host.getBoundingClientRect();
      const margin = 8;
      const gap = 4;
      const preferredMax = 280;
      const width = Math.max(rect.width, 240);
      let left = rect.left;
      if (left + width > window.innerWidth - margin) {
        left = Math.max(margin, window.innerWidth - margin - width);
      }

      const spaceBelow = window.innerHeight - rect.bottom - margin - gap;
      const spaceAbove = rect.top - margin - gap;

      let placement: 'below' | 'above';
      let top: number;
      let maxHeight: number;

      const enoughBelow = spaceBelow >= 120;
      const enoughAbove = spaceAbove >= 120;

      if (enoughBelow && (!enoughAbove || spaceBelow >= spaceAbove)) {
        placement = 'below';
        top = rect.bottom + gap;
        maxHeight = Math.min(preferredMax, Math.max(spaceBelow, 64));
      } else if (enoughAbove) {
        placement = 'above';
        top = rect.top - gap;
        maxHeight = Math.min(preferredMax, Math.max(spaceAbove, 64));
      } else if (spaceBelow >= spaceAbove) {
        placement = 'below';
        top = rect.bottom + gap;
        maxHeight = Math.min(preferredMax, Math.max(spaceBelow, 48));
      } else {
        placement = 'above';
        top = rect.top - gap;
        maxHeight = Math.min(preferredMax, Math.max(spaceAbove, 48));
      }

      setMenuRect({ left, top, width, maxHeight, placement });
    };
    updateMenuRect();
    window.addEventListener('resize', updateMenuRect);
    window.addEventListener('scroll', updateMenuRect, true);
    return () => {
      window.removeEventListener('resize', updateMenuRect);
      window.removeEventListener('scroll', updateMenuRect, true);
    };
  }, [open, query, selectedValues.length]);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return normalizedOptions.filter((entry) => {
      if (!isSingleProps(props) && selectedSet.has(entry.value)) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return (
        entry.value.toLowerCase().includes(normalizedQuery) ||
        entry.label.toLowerCase().includes(normalizedQuery) ||
        entry.option.path.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [normalizedOptions, props, query, selectedSet]);

  const groupedOptions = useMemo<GroupedOptions>(() => {
    const order: VariableCategory[] =
      allowedCategories && allowedCategories.length > 0
        ? allowedCategories
        : ['state', 'params', 'methods', 'computed', 'ds'];
    return order
      .map((category) => ({
        category,
        items: filteredOptions.filter((entry) => entry.option.category === category),
      }))
      .filter((group) => group.items.length > 0);
  }, [allowedCategories, filteredOptions]);

  const flatOptions = useMemo(
    () => groupedOptions.flatMap((group) => group.items),
    [groupedOptions],
  );

  useEffect(() => {
    if (activeIndex < flatOptions.length) {
      return;
    }
    setActiveIndex(0);
  }, [activeIndex, flatOptions.length]);

  const selectedSingleEntry = useMemo(() => {
    if (!isSingleProps(props) || !props.value.trim()) {
      return null;
    }
    return resolveSelection(props.value);
  }, [
    props,
    normalizedOptions,
    allowMissingSelections,
    allowedCategories,
    mapOptionToLabel,
    mapOptionToValue,
  ]);

  const selectedMultipleEntries = useMemo(
    () =>
      isSingleProps(props)
        ? []
        : props.value
            .map((item) => resolveSelection(item))
            .filter((entry): entry is NormalizedOption => entry !== null),
    [
      props,
      normalizedOptions,
      allowMissingSelections,
      allowedCategories,
      mapOptionToLabel,
      mapOptionToValue,
    ],
  );

  const showSingleChip = isSingleProps(props) && !!selectedSingleEntry;
  const hideSingleInputValue = showSingleChip && query.length === 0;

  const commitSingleValue = (nextValue: string) => {
    if (!isSingleProps(props)) {
      return;
    }
    const normalized = normalizeOnCommit ? normalizeOnCommit(nextValue) : nextValue;
    props.onChange(normalized);
    setQuery('');
  };

  const handleSelect = (entry: NormalizedOption) => {
    if (isSingleProps(props)) {
      commitSingleValue(entry.value);
      setOpen(false);
      return;
    }
    props.onChange([...props.value, entry.value]);
    setQuery('');
    setOpen(true);
    setActiveIndex(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const hasValue = isSingleProps(props) ? Boolean(singleValue.trim()) : props.value.length > 0;
  const hasMissingSelection = isSingleProps(props)
    ? selectedSingleEntry?.option.status === 'missing'
    : selectedMultipleEntries.some((entry) => entry.option.status === 'missing');

  const rootClassName = [
    'var-select',
    mode === 'multiple' ? 'var-select--multiple' : 'var-select--single',
    hasValue ? 'var-select--has-value' : '',
    hasMissingSelection ? 'var-select--has-missing' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const inputElement = (
    <input
      ref={inputRef}
      value={query}
      className={[
        'var-select__input',
        mode === 'multiple' ? 'var-select__input--multiple' : 'var-select__input--single',
        hideSingleInputValue ? 'var-select__input--hidden-value' : '',
        inputClassName,
      ]
        .filter(Boolean)
        .join(' ')}
      placeholder={
        (mode === 'multiple' && selectedValues.length > 0) || showSingleChip ? '' : placeholder
      }
      aria-label={ariaLabel}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open && flatOptions.length > 0}
      onFocus={() => {
        if (!disabled) {
          setOpen(true);
        }
      }}
      onChange={(event) => {
        if (!disabled) {
          setQuery(event.target.value);
          setOpen(true);
        }
      }}
      onBlur={() => {
        requestAnimationFrame(() => {
          if (!rootRef.current?.contains(document.activeElement)) {
            setQuery('');
            setOpen(false);
          }
        });
      }}
      onKeyDown={(event) => {
        if (disabled) {
          return;
        }
        if (isSingleProps(props) && event.key === 'Backspace' && query.length === 0) {
          if (selectedSingleEntry) {
            event.preventDefault();
            props.onChange('');
            setQuery('');
            setOpen(false);
          }
          return;
        }
        if (!isSingleProps(props) && event.key === 'Backspace' && query.length === 0) {
          const last = props.value.at(-1);
          if (last) {
            event.preventDefault();
            props.onChange(props.value.filter((item) => item !== last));
          }
          return;
        }
        if (event.key === 'ArrowDown') {
          if (flatOptions.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((previous) => (previous + 1) % flatOptions.length);
          }
          return;
        }
        if (event.key === 'ArrowUp') {
          if (flatOptions.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((previous) => (previous - 1 + flatOptions.length) % flatOptions.length);
          }
          return;
        }
        if (event.key === 'Enter' || (!isSingleProps(props) && event.key === 'Tab')) {
          if (open && flatOptions[activeIndex]) {
            event.preventDefault();
            handleSelect(flatOptions[activeIndex]!);
            return;
          }
          if (query.trim()) {
            event.preventDefault();
            setQuery('');
            setOpen(false);
          }
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          setQuery('');
          setOpen(false);
        }
      }}
      disabled={disabled}
    />
  );

  const renderChip = (entry: NormalizedOption, removable: boolean) => {
    const meta = CATEGORY_META[entry.option.category];
    const isMissing = entry.option.status === 'missing';
    return (
      <span
        key={`${entry.option.category}-${entry.value}`}
        className={`var-select__tag${isMissing ? ' var-select__tag--missing' : ''}${mode === 'single' ? ' var-select__tag--single' : ''}`}
        style={{ '--var-select-color': meta.color } as React.CSSProperties}
      >
        <span className="var-select__tag-icon">{meta.icon}</span>
        <span className="var-select__tag-text">{entry.label}</span>
        {removable ? (
          <button
            type="button"
            className="var-select__tag-remove"
            onClick={(event) => {
              event.stopPropagation();
              if (isSingleProps(props)) {
                props.onChange('');
                setQuery('');
                setOpen(false);
              } else {
                props.onChange(props.value.filter((current) => current !== entry.value));
              }
            }}
            aria-label={t('remove', { label: entry.label })}
          >
            ×
          </button>
        ) : null}
      </span>
    );
  };

  return (
    <div ref={rootRef} className={rootClassName}>
      <div
        className={`var-select__shell${mode === 'multiple' ? ' var-select__shell--multiple' : ''}`}
        onClick={() => {
          if (disabled) {
            return;
          }
          setOpen(true);
          requestAnimationFrame(() => {
            inputRef.current?.focus();
          });
        }}
      >
        {showSingleChip && selectedSingleEntry ? renderChip(selectedSingleEntry, true) : null}
        {!isSingleProps(props)
          ? selectedMultipleEntries.map((entry) => renderChip(entry, true))
          : null}
        {inputElement}
      </div>
      {open && menuRect
        ? createPortal(
            <div
              style={{
                position: 'fixed',
                left: menuRect.left,
                top: menuRect.top,
                width: menuRect.width,
                zIndex: 10020,
                transform: menuRect.placement === 'above' ? 'translateY(-100%)' : undefined,
              }}
            >
              <div className="var-select__menu" style={{ maxHeight: menuRect.maxHeight }}>
                {groupedOptions.length > 0 ? (
                  groupedOptions.map((group) => {
                    const meta = CATEGORY_META[group.category];
                    return (
                      <div key={group.category} className="var-select__group">
                        <div
                          className="var-select__group-label"
                          style={{ '--var-select-color': meta.color } as React.CSSProperties}
                        >
                          <span className="var-select__group-icon">{meta.icon}</span>
                          <span>{t(meta.labelKey).toUpperCase()}</span>
                        </div>
                        {group.items.map((entry) => {
                          const currentIndex = flatOptions.findIndex((item) => item === entry);
                          const selected = currentIndex === activeIndex;
                          return (
                            <button
                              key={`${entry.option.path}-${entry.value}`}
                              type="button"
                              className={`var-select__menu-item${selected ? ' var-select__menu-item--selected' : ''}`}
                              style={{ '--var-select-color': meta.color } as React.CSSProperties}
                              onMouseEnter={() => setActiveIndex(currentIndex)}
                              onMouseDown={(event) => {
                                event.preventDefault();
                                handleSelect(entry);
                              }}
                            >
                              <span className="var-select__menu-item-main">
                                <span className="var-select__menu-item-name">{entry.label}</span>
                                {entry.option.path !== entry.label ? (
                                  <span className="var-select__menu-item-path">
                                    {entry.option.path}
                                  </span>
                                ) : null}
                              </span>
                              {showTypeHint && entry.option.typeHint ? (
                                <span className="var-select__menu-item-hint">
                                  {entry.option.typeHint}
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })
                ) : (
                  <div className="var-select__menu-empty">{t('noOptions')}</div>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export { VariableSelectInput as ReferenceSelectInput };
export type {
  VariableSelectInputProps as ReferenceSelectInputProps,
  SingleVariableSelectInputProps as SingleReferenceSelectInputProps,
  MultipleVariableSelectInputProps as MultipleReferenceSelectInputProps,
};
