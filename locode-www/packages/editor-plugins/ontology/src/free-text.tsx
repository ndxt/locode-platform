import { useCurrentLocale } from '@shenbi/i18n/core';
import { Input } from 'antd';
import React, { useEffect, useRef } from 'react';
import { record } from './model-graph';

// Panels pushed through store.setInspector / store.setPanel are rendered by
// the host tree via useSyncExternalStore, outside the plugin's own render
// path. A controlled input there gets its value rewritten by React on every
// host-tree re-render each keystroke triggers, which aborts the in-progress
// IME composition — Chinese input collapses to raw letters (the same defect
// as the review comment box, fixed 2026-09-29). Free-text inputs in those
// panels therefore stay uncontrolled: defaultValue seeds the DOM once and
// onChange reports every keystroke, so nothing ever writes the DOM while the
// user is composing.
type FieldElement = HTMLInputElement | HTMLTextAreaElement;

// antd forwards wrapper handles from Input/TextArea refs, not the raw
// elements: unwrap input / resizableTextArea.textArea / nativeElement down
// to the DOM node.
function unwrap(node: unknown): FieldElement | null {
  if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) return node;
  if (!record(node)) return null;
  const candidates = [
    node.input,
    node.textArea,
    node.nativeElement,
    record(node.resizableTextArea) ? node.resizableTextArea.textArea : undefined,
  ];
  for (const candidate of candidates) {
    if (candidate instanceof HTMLInputElement || candidate instanceof HTMLTextAreaElement)
      return candidate;
  }
  return null;
}

// External value changes (sibling row deletion shifting indices, JSON-view
// edits, batch repairs) must still reach the box — but only while the user is
// not typing in it: a focused write is exactly the composition abort above.
// Blur always precede mouse/keyboard interaction elsewhere, so focused
// staleness self-heals on the next blur.
function useExternalValueSync(node: React.RefObject<FieldElement | null>, value: string) {
  useEffect(() => {
    const element = node.current;
    if (element && element.value !== value && document.activeElement !== element) {
      element.value = value;
    }
  }, [node, value]);
}

interface FreeTextBaseProps {
  value: string;
  onChange: (value: string) => void;
}

export function FreeInput({
  value,
  onChange,
  ...rest
}: FreeTextBaseProps &
  Omit<React.ComponentProps<typeof Input>, 'value' | 'onChange' | 'defaultValue'>) {
  useCurrentLocale();
  const node = useRef<FieldElement | null>(null);
  useExternalValueSync(node, value);
  return (
    <Input
      {...rest}
      defaultValue={value}
      ref={(instance: unknown) => {
        node.current = unwrap(instance);
      }}
      onChange={(event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value)}
    />
  );
}

export function FreeTextArea({
  value,
  onChange,
  ...rest
}: FreeTextBaseProps &
  Omit<React.ComponentProps<typeof Input.TextArea>, 'value' | 'onChange' | 'defaultValue'>) {
  useCurrentLocale();
  const node = useRef<FieldElement | null>(null);
  useExternalValueSync(node, value);
  return (
    <Input.TextArea
      {...rest}
      defaultValue={value}
      ref={(instance: unknown) => {
        node.current = unwrap(instance);
      }}
      onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => onChange(event.target.value)}
    />
  );
}
