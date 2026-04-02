import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PageSchema } from '@shenbi/schema';
import { extractVariables, type VariableCategory, type VariableOption } from './utils/schema-extractor';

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

function defaultMapOptionToValue(option: VariableOption): string {
  return option.path;
}

function defaultMapOptionToLabel(option: VariableOption): string {
  return option.path;
}

export function VariableSelectInput(props: VariableSelectInputProps) {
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
    className,
    inputClassName,
  } = props;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [query, setQuery] = useState(mode === 'single' ? props.value : '');
  const [menuRect, setMenuRect] = useState<{ left: number; top: number; width: number } | null>(null);

  const options = useMemo(() => {
    const source = extractVariables(schema);
    if (!allowedCategories || allowedCategories.length === 0) {
      return source;
    }
    const allowed = new Set(allowedCategories);
    return source.filter((option) => allowed.has(option.category));
  }, [allowedCategories, schema]);

  const normalizedOptions = useMemo(
    () => options.map((option) => ({
      option,
      value: mapOptionToValue(option),
      label: mapOptionToLabel(option),
    })),
    [mapOptionToLabel, mapOptionToValue, options],
  );

  const selectedValues = mode === 'multiple' ? props.value : [];
  const singleValue = mode === 'single' ? props.value : '';
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);

  useEffect(() => {
    if (mode === 'single') {
      setQuery(singleValue);
    }
  }, [mode, singleValue]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        if (mode === 'single') {
          const nextValue = normalizeOnCommit ? normalizeOnCommit(query) : query;
          (props as SingleVariableSelectInputProps).onChange(nextValue);
          setQuery(nextValue);
        } else {
          setQuery('');
        }
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [mode, normalizeOnCommit, open, props, query]);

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
      setMenuRect({
        left: rect.left,
        top: rect.bottom + 4,
        width: rect.width,
      });
    };
    updateMenuRect();
    window.addEventListener('resize', updateMenuRect);
    window.addEventListener('scroll', updateMenuRect, true);
    return () => {
      window.removeEventListener('resize', updateMenuRect);
      window.removeEventListener('scroll', updateMenuRect, true);
    };
  }, [mode, open, query, selectedValues.length]);

  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return normalizedOptions.filter((entry) => {
      if (mode === 'multiple' && selectedSet.has(entry.value)) {
        return false;
      }
      if (!normalizedQuery) {
        return true;
      }
      return (
        entry.value.toLowerCase().includes(normalizedQuery)
        || entry.label.toLowerCase().includes(normalizedQuery)
        || entry.option.label.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [mode, normalizedOptions, query, selectedSet]);

  const matchedSingleEntry = useMemo(() => {
    if (mode !== 'single') {
      return null;
    }
    const normalizedQuery = query.trim();
    if (!normalizedQuery) {
      return null;
    }
    return normalizedOptions.find((entry) => entry.value === normalizedQuery || entry.label === normalizedQuery) ?? null;
  }, [mode, normalizedOptions, query]);

  const showSingleChip = mode === 'single' && !open && !!matchedSingleEntry;

  useEffect(() => {
    if (activeIndex < filteredOptions.length) {
      return;
    }
    setActiveIndex(0);
  }, [activeIndex, filteredOptions.length]);

  const commitSingleValue = (nextValue: string) => {
    const normalized = normalizeOnCommit ? normalizeOnCommit(nextValue) : nextValue;
    (props as SingleVariableSelectInputProps).onChange(normalized);
    setQuery(normalized);
  };

  const handleSelect = (entry: { option: VariableOption; value: string; label: string }) => {
    if (mode === 'single') {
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

  const rootClassName = ['var-select', mode === 'multiple' ? 'var-select--multiple' : 'var-select--single', className]
    .filter(Boolean)
    .join(' ');

  const inputElement = (
    <input
      ref={inputRef}
      value={showSingleChip ? '' : query}
      className={[
        'var-select__input',
        mode === 'multiple' ? 'var-select__input--multiple' : 'var-select__input--single',
        showSingleChip ? 'var-select__input--hidden-value' : '',
        inputClassName,
      ]
        .filter(Boolean)
        .join(' ')}
      placeholder={(mode === 'multiple' && selectedValues.length > 0) || showSingleChip ? '' : placeholder}
      aria-label={ariaLabel}
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open && filteredOptions.length > 0}
      onFocus={() => {
        if (disabled) {
          return;
        }
        setOpen(true);
      }}
      onChange={(event) => {
        if (disabled) {
          return;
        }
        setQuery(event.target.value);
        setOpen(true);
      }}
      onBlur={() => {
        if (mode === 'single') {
          commitSingleValue(query);
        }
      }}
      onKeyDown={(event) => {
        if (disabled) {
          return;
        }
        if (event.key === 'Backspace' && mode === 'multiple' && query.length === 0) {
          const last = props.value.at(-1);
          if (last) {
            event.preventDefault();
            props.onChange(props.value.filter((item) => item !== last));
          }
          return;
        }
        if (event.key === 'ArrowDown') {
          if (filteredOptions.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((previous) => (previous + 1) % filteredOptions.length);
          }
          return;
        }
        if (event.key === 'ArrowUp') {
          if (filteredOptions.length > 0) {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((previous) => (previous - 1 + filteredOptions.length) % filteredOptions.length);
          }
          return;
        }
        if (event.key === 'Enter' || (mode === 'multiple' && event.key === 'Tab')) {
          if (open && filteredOptions[activeIndex]) {
            event.preventDefault();
            handleSelect(filteredOptions[activeIndex]!);
            return;
          }
          if (mode === 'single') {
            event.preventDefault();
            commitSingleValue(query);
            setOpen(false);
          }
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
        if (mode === 'single') {
            setQuery(singleValue);
          } else {
            setQuery('');
          }
          setOpen(false);
        }
      }}
      disabled={disabled}
    />
  );

  return (
    <div ref={rootRef} className={rootClassName}>
      {mode === 'single' ? (
        <div
          className="var-select__shell"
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
          {showSingleChip && matchedSingleEntry ? (
            <span className="var-select__tag var-select__tag--single">
              <span className="var-select__tag-text">{matchedSingleEntry.label}</span>
            </span>
          ) : null}
          {inputElement}
        </div>
      ) : (
        <div
          className="var-select__shell var-select__shell--multiple"
          onClick={() => {
            if (disabled) {
              return;
            }
            setOpen(true);
            inputRef.current?.focus();
          }}
        >
          {props.value.map((item) => {
            const matched = normalizedOptions.find((entry) => entry.value === item);
            const label = matched?.label ?? item;
            return (
              <span key={item} className="var-select__tag">
                <span className="var-select__tag-text">{label}</span>
                <button
                  type="button"
                  className="var-select__tag-remove"
                  onClick={(event) => {
                    event.stopPropagation();
                    props.onChange(props.value.filter((current) => current !== item));
                  }}
                  aria-label={`remove ${label}`}
                >
                  ×
                </button>
              </span>
            );
          })}
          {inputElement}
        </div>
      )}
      {open && menuRect
        ? createPortal(
          <div
            className="var-select__menu"
            style={{
              position: 'fixed',
              left: menuRect.left,
              top: menuRect.top,
              width: menuRect.width,
              zIndex: 10020,
            }}
          >
            {filteredOptions.length > 0 ? (
              filteredOptions.map((entry, index) => {
                const selected = index === activeIndex;
                return (
                  <button
                    key={`${entry.option.path}-${entry.value}`}
                    type="button"
                    className={`var-select__menu-item${selected ? ' var-select__menu-item--selected' : ''}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      handleSelect(entry);
                    }}
                  >
                    <span className="var-select__menu-item-name">{entry.label}</span>
                    {showTypeHint && entry.option.typeHint ? (
                      <span className="var-select__menu-item-hint">{entry.option.typeHint}</span>
                    ) : null}
                  </button>
                );
              })
            ) : (
              <div className="var-select__menu-empty">No available options</div>
            )}
          </div>,
          document.body,
        )
        : null}
    </div>
  );
}
