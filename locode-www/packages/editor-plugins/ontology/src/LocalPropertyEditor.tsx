import React, { useLayoutEffect, useRef, useState } from 'react';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { Alert, Button, Popconfirm } from 'antd';
import { record } from './model-graph';
import { ontologyErrorText, ontologyText, type OntologyTextKey } from './i18n';

interface PropertyDraft {
  base: string;
  text: string;
}
/** Kept by the inspector, so selecting another element cannot apply or lose this draft. */
export type LocalPropertyDrafts = Map<string, PropertyDraft>;
const serialize = (value: unknown) => JSON.stringify(value, null, 2) ?? '';

/** Native uncontrolled input keeps one value while typing; no library state can replay a cancelled draft on focus. */
function PropertyJsonInput({
  value,
  onChange,
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
} & Omit<React.ComponentProps<'textarea'>, 'value' | 'defaultValue' | 'onChange'>) {
  const node = useRef<HTMLTextAreaElement>(null);
  const initialValue = useRef(value);
  useLayoutEffect(() => {
    if (node.current && node.current.value !== value && document.activeElement !== node.current)
      node.current.value = value;
  }, [value]);
  return (
    <textarea
      {...props}
      ref={node}
      defaultValue={initialValue.current}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function LocalPropertyEditor({
  identity,
  property,
  value,
  drafts,
  readOnly,
  implementation = false,
  onApply,
  onSave,
  onReveal,
}: {
  identity: string;
  property: string;
  value: unknown;
  drafts: LocalPropertyDrafts;
  readOnly: boolean;
  implementation?: boolean;
  onApply: (value: unknown) => void;
  onSave?: (() => unknown | Promise<unknown>) | undefined;
  onReveal?: (() => unknown | Promise<unknown>) | undefined;
}) {
  useCurrentLocale();
  const [, refresh] = useState(0);
  const [error, setError] = useState<{ identity: string; key: OntologyTextKey }>();
  const [saveError, setSaveError] = useState<Error | string>('');
  const [saving, setSaving] = useState(false);
  const source = serialize(value);
  const draft = drafts.get(identity);
  const text = draft?.text ?? source;
  const dirty = text !== source;
  const conflict = draft !== undefined && draft.base !== source && dirty;
  const apply = (next: unknown) => {
    if (readOnly || conflict) return;
    drafts.delete(identity);
    setError(undefined);
    setSaveError('');
    onApply(next);
    refresh((n) => n + 1);
  };
  return (
    <section
      className="ontology-property-editor"
      aria-label={ontologyText(
        implementation ? 'propertyEditor.implementation' : 'propertyEditor.title',
        {
          property,
        },
      )}
    >
      <strong>
        {ontologyText(implementation ? 'propertyEditor.implementation' : 'propertyEditor.title', {
          property,
        })}
      </strong>
      <p className="ontology-muted">
        {ontologyText(implementation ? 'propertyEditor.trackingHint' : 'propertyEditor.localHint')}
      </p>
      <PropertyJsonInput
        key={identity}
        className="ontology-property-editor__json"
        aria-label={ontologyText('propertyEditor.json', { property })}
        value={text}
        spellCheck={false}
        rows={8}
        disabled={readOnly || saving}
        onChange={(next) => {
          drafts.set(identity, { base: draft?.base ?? source, text: next });
          setError(undefined);
          setSaveError('');
          refresh((n) => n + 1);
        }}
      />
      {error?.identity === identity && (
        <Alert type="error" showIcon title={ontologyText(error.key)} />
      )}
      {conflict && (
        <Alert type="warning" showIcon title={ontologyText('propertyEditor.conflict')} />
      )}
      {saveError && <Alert type="error" showIcon title={ontologyErrorText(saveError)} />}
      <div className="ontology-property-editor__actions">
        <Button
          size="small"
          type="primary"
          disabled={readOnly || !dirty || conflict || saving}
          onClick={() => {
            let next: unknown;
            try {
              next = JSON.parse(text);
            } catch {
              setError({ identity, key: 'propertyEditor.invalidJson' });
              return;
            }
            if (implementation && !record(next)) {
              setError({ identity, key: 'propertyEditor.objectRequired' });
              return;
            }
            apply(next);
          }}
        >
          {ontologyText('propertyEditor.apply')}
        </Button>
        <Button
          size="small"
          aria-label={ontologyText('cancel')}
          disabled={readOnly || (!draft && !error) || saving}
          onClick={() => {
            drafts.delete(identity);
            setError(undefined);
            setSaveError('');
            refresh((n) => n + 1);
          }}
        >
          {ontologyText('cancel')}
        </Button>
        {value !== undefined && (
          <Popconfirm
            title={ontologyText('propertyEditor.removeConfirm', { property })}
            okText={ontologyText('propertyEditor.remove')}
            cancelText={ontologyText('cancel')}
            disabled={readOnly || conflict || saving}
            onConfirm={() => apply(undefined)}
          >
            <Button size="small" danger disabled={readOnly || conflict || saving}>
              {ontologyText(
                implementation ? 'propertyEditor.removeTracking' : 'propertyEditor.remove',
              )}
            </Button>
          </Popconfirm>
        )}
        {onSave && (
          <Button
            size="small"
            disabled={readOnly || dirty || saving}
            loading={saving}
            onClick={() => {
              setSaving(true);
              setSaveError('');
              Promise.resolve()
                .then(onSave)
                .catch((cause: unknown) =>
                  setSaveError(cause instanceof Error ? cause : String(cause)),
                )
                .finally(() => setSaving(false));
            }}
          >
            {ontologyText('propertyEditor.saveFile')}
          </Button>
        )}
        {onReveal && (
          <Button
            size="small"
            disabled={dirty || saving}
            onClick={() => {
              setSaveError('');
              Promise.resolve()
                .then(onReveal)
                .catch((cause: unknown) =>
                  setSaveError(cause instanceof Error ? cause : String(cause)),
                );
            }}
          >
            {ontologyText('implementationNavigation.reveal')}
          </Button>
        )}
      </div>
      <p className="ontology-muted" role="status">
        {ontologyText(dirty ? 'propertyEditor.pending' : 'propertyEditor.applySaveHint')}
      </p>
    </section>
  );
}
