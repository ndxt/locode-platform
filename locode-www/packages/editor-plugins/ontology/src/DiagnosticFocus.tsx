import React, { createContext, useContext, useEffect, useId, useRef } from 'react';
import { record, rows, type ModelEntry } from './model-graph';
import type { OntologyDiagnostic } from './validation-report';
import { DiagnosticDetails } from './DiagnosticDetails';

/** A transient navigation hint, never another validation result or model copy. */
export interface OntologyDiagnosticFocus {
  target: string;
  path: string;
  code: string;
  message: string;
  source?: OntologyDiagnostic['source'] | undefined;
  sequence: number;
  /** File whose validation report produced this navigation, including cross-file reveals. */
  validationFileId?: string;
}
interface InspectorDiagnosticFocus extends OntologyDiagnosticFocus {
  /** Exact form control path, relative to the selected element. */
  field: string;
  relativePath?: string | undefined;
}
const Context = createContext<InspectorDiagnosticFocus | undefined>(undefined);
export const DiagnosticFocusProvider = Context.Provider;
export function useDiagnosticFocus() {
  const focus = useContext(Context);
  return { path: focus?.field, sequence: focus?.sequence };
}

/** Only paths actually editable by this form are mapped to controls. */
export function inspectorDiagnosticFocus(
  focus: OntologyDiagnosticFocus | undefined,
  selected: string | undefined,
  model: ModelEntry,
): InspectorDiagnosticFocus | undefined {
  if (!focus || focus.target.split(':').slice(0, 2).join(':') !== selected) return undefined;
  const [collection, index] = selected.split(':');
  const entry = rows(model[collection!])[Number(index)];
  if (!entry) return undefined;
  const path = focus.path.replace(/^\$\./, '');
  const prefix = [`${collection}[${index}]`, `${collection}.${entry.id}`].find(
    (candidate) => path === candidate || path.startsWith(`${candidate}.`),
  );
  const relative = prefix ? path.slice(prefix.length).replace(/^\./, '') : undefined;
  let field = '$advanced';
  if (relative === '') field = '$entry';
  else if (relative === 'id') field = 'id';
  else if (collection === 'objects' || collection === 'links') {
    if (['displayName', 'description'].includes(relative ?? '')) field = relative!;
    else if (collection === 'links' && ['from', 'to', 'cardinality'].includes(relative ?? ''))
      field = relative!;
    else if (collection === 'objects' && /^properties(?:\[\d+\]|\.|$)/.test(relative ?? ''))
      field = '$properties';
  } else if (collection === 'actions') {
    if (/^implementation(?:\.|\[|$)/.test(relative ?? '')) field = 'implementation';
    else if (
      /^(displayName|description|kind|target|security(?:\.(risk|policy|confirmation))?|audit(?:\.(required|eventType))?|idempotency(?:\.(key|duplicate))?)$/.test(
        relative ?? '',
      ) ||
      /^(parameters(?:\[\d+\](?:\.(id|type|description|required))?)?|preconditions(?:\[\d+\](?:\.expression)?)?)$/.test(
        relative ?? '',
      )
    )
      field = relative!;
  } else if (collection === 'policies') {
    // A tag/checkbox group edits its whole array, including item-level errors.
    if (/^(operations|roles)\[\d+\]$/.test(relative ?? ''))
      field = relative!.replace(/\[\d+\]$/, '');
    else if (/^propertyRules\[\d+\]\.roles\[\d+\]$/.test(relative ?? ''))
      field = relative!.replace(/\[\d+\]$/, '');
    else if (
      /^(object|operations|roles|condition|rowFilter(?:\.(kind|formulaCode|scopeCode|expression))?|propertyRules(?:\[\d+\](?:\.(property|roles))?)?)$/.test(
        relative ?? '',
      )
    )
      field = relative!;
  }
  // Malformed containers are shown by their own error control, not missing children.
  if (field !== '$advanced') {
    const container = field.split(/[.[]/, 1)[0]!;
    if (
      ['security', 'audit', 'idempotency', 'rowFilter'].includes(container) &&
      entry[container] !== undefined &&
      !record(entry[container])
    )
      field = '$advanced';
    if (
      ['parameters', 'preconditions', 'propertyRules'].includes(container) &&
      entry[container] !== undefined &&
      (!Array.isArray(entry[container]) || !(entry[container] as unknown[]).every(record))
    )
      field = '$advanced';
  }
  return { ...focus, field, relativePath: relative };
}

export function DiagnosticField({
  path,
  children,
  className,
  'aria-label': ariaLabel,
  as: Element = 'label',
}: {
  path: string;
  children: React.ReactNode;
  className?: string;
  'aria-label'?: string;
  as?: 'label' | 'section' | 'div' | 'fieldset';
}) {
  const focus = useContext(Context);
  const active = focus?.field === path;
  const ref = useRef<HTMLElement | null>(null);
  const messageId = useId();
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => {
      ref.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, focus?.sequence]);
  return (
    <Element
      ref={(element: HTMLElement | null) => {
        ref.current = element;
      }}
      className={[className, active ? 'ontology-diagnostic-target' : ''].filter(Boolean).join(' ')}
      data-ontology-field={path}
      aria-label={ariaLabel}
      aria-invalid={active || undefined}
      aria-describedby={active ? messageId : undefined}
    >
      {children}
      {active && (
        <div id={messageId} className="ontology-diagnostic-message" role="alert">
          <code>
            {focus.code} · {focus.path}
          </code>
          <span>{focus.message}</span>
          <DiagnosticDetails source={focus.source} />
        </div>
      )}
    </Element>
  );
}
