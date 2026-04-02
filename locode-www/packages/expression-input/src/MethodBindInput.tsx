import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import './styles/method-bind-input.css';

export interface MethodBindInputProps {
  value: string;
  methods: string[];
  onChange: (method: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export function MethodBindInput({
  value,
  methods,
  onChange,
  placeholder = 'bind method...',
  className = '',
  ariaLabel,
  disabled = false,
}: MethodBindInputProps) {
  const [isEditing, setIsEditing] = useState(value.trim().length === 0);
  const [draft, setDraft] = useState(value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuIdRef = useRef(`method-bind-menu-${Math.random().toString(36).slice(2, 10)}`);
  const [menuRect, setMenuRect] = useState<{ left: number; top: number; width: number } | null>(null);

  useEffect(() => {
    setDraft(value);
    if (!isEditing) {
      setIsEditing(value.trim().length === 0);
    }
  }, [isEditing, value]);

  const filteredMethods = useMemo(() => {
    const query = draft.trim().toLowerCase();
    const unique = [...new Set(methods)];
    if (!query) {
      return unique;
    }
    return unique.filter((method) => method.toLowerCase().includes(query));
  }, [draft, methods]);

  useEffect(() => {
    if (activeIndex >= filteredMethods.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, filteredMethods.length]);

  const updateMenuPosition = useCallback(() => {
    const input = inputRef.current;
    if (!input) {
      return;
    }
    const rect = input.getBoundingClientRect();
    setMenuRect({
      left: rect.left,
      top: rect.bottom + 4,
      width: Math.max(rect.width, 220),
    });
  }, []);

  useEffect(() => {
    if (!open || !isEditing) {
      return;
    }
    updateMenuPosition();
    const handleWindowChange = () => updateMenuPosition();
    window.addEventListener('resize', handleWindowChange);
    window.addEventListener('scroll', handleWindowChange, true);
    return () => {
      window.removeEventListener('resize', handleWindowChange);
      window.removeEventListener('scroll', handleWindowChange, true);
    };
  }, [isEditing, open, updateMenuPosition]);

  const commit = useCallback((next: string) => {
    onChange(next.trim());
  }, [onChange]);

  const handleSelect = useCallback((method: string) => {
    setDraft(method);
    commit(method);
    setIsEditing(false);
    setOpen(false);
  }, [commit]);

  const beginEdit = useCallback(() => {
    if (disabled) {
      return;
    }
    setIsEditing(true);
    setOpen(true);
    setTimeout(() => {
      inputRef.current?.focus();
      updateMenuPosition();
    }, 0);
  }, [disabled, updateMenuPosition]);

  const hasPopup = isEditing && open && filteredMethods.length > 0;
  const activeDescendant = hasPopup ? `${menuIdRef.current}-item-${activeIndex}` : undefined;
  const rootClass = className ? `method-bind ${className}` : 'method-bind';

  if (!isEditing && value.trim().length > 0) {
    return (
      <div className={rootClass}>
        <span className="method-bind__chip" onClick={beginEdit} role="button" tabIndex={0}>
          <span className="method-bind__chip-icon">🔗</span>
          <span className="method-bind__chip-name">{value}()</span>
          <button
            type="button"
            className="method-bind__chip-clear"
            onClick={(event) => {
              event.stopPropagation();
              commit('');
              setDraft('');
              setIsEditing(true);
              setOpen(true);
            }}
            aria-label="clear method binding"
            disabled={disabled}
          >
            ×
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className={rootClass}>
      <input
        ref={inputRef}
        className="method-bind__input"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          updateMenuPosition();
        }}
        onBlur={() => {
          commit(draft);
          setOpen(false);
          if (draft.trim()) {
            setIsEditing(false);
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            if (filteredMethods.length > 0) {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((prev) => (prev + 1) % filteredMethods.length);
            }
            return;
          }
          if (event.key === 'ArrowUp') {
            if (filteredMethods.length > 0) {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((prev) => (prev - 1 + filteredMethods.length) % filteredMethods.length);
            }
            return;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            if (hasPopup && filteredMethods[activeIndex]) {
              handleSelect(filteredMethods[activeIndex]!);
              return;
            }
            commit(draft);
            setOpen(false);
            if (draft.trim()) {
              setIsEditing(false);
            }
            return;
          }
          if (event.key === 'Escape') {
            event.preventDefault();
            setDraft(value);
            setOpen(false);
            setIsEditing(value.trim().length === 0);
          }
        }}
        placeholder={placeholder}
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={hasPopup}
        aria-controls={menuIdRef.current}
        {...(activeDescendant ? { 'aria-activedescendant': activeDescendant } : {})}
        disabled={disabled}
      />
      {hasPopup && menuRect && createPortal(
        <div
          id={menuIdRef.current}
          role="listbox"
          className="method-bind__menu"
          style={{ left: menuRect.left, top: menuRect.top, width: menuRect.width }}
        >
          <div className="method-bind__menu-header">
            <span className="method-bind__menu-header-icon">🔗</span>
            <span>METHODS</span>
          </div>
          {filteredMethods.map((method, index) => {
            const selected = index === activeIndex;
            return (
              <button
                key={method}
                id={`${menuIdRef.current}-item-${index}`}
                type="button"
                role="option"
                aria-selected={selected}
                className={`method-bind__menu-item${selected ? ' method-bind__menu-item--selected' : ''}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseDown={(event) => {
                  event.preventDefault();
                  handleSelect(method);
                }}
              >
                <span className="method-bind__menu-item-name">{method}</span>
                <span className="method-bind__menu-item-hint">()</span>
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}
