import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import React, { useEffect, useRef, useState } from 'react';
import {
  cardinalities,
  isSemanticId,
  record as isRecord,
  type ModelEntry as RecordValue,
} from './model-graph';

const propertyTypes = [
  'string',
  'text',
  'integer',
  'number',
  'boolean',
  'date',
  'datetime',
  'enum',
  'money',
  'objectKey',
  'json',
];
const inputClass = 'rounded border bg-transparent px-2 py-1 min-w-0';
const isEntries = (value: unknown): value is RecordValue[] =>
  Array.isArray(value) && value.every((item) => isRecord(item) && typeof item.id === 'string');

function NewEntry({
  label,
  ids,
  onAdd,
}: {
  label: string;
  ids: string[];
  onAdd: (id: string, name: string) => void;
}) {
  useCurrentLocale();
  const [error, setError] = useState<Error | string>('');
  return (
    <form
      className="flex flex-wrap gap-2 items-center"
      aria-label={ontologyText('modelForm.addAria', { kind: label })}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const id = String(data.get('id') ?? '').trim();
        const name = String(data.get('name') ?? '').trim();
        if (!isSemanticId(id) || !name) {
          setError(new OntologyUiError('modelForm.NewEntry.onSubmit.enterAValidSemanticIdAndName'));
          return;
        }
        if (ids.includes(id)) {
          setError(new OntologyUiError('modelForm.NewEntry.onSubmit.theSemanticIdAlreadyExists'));
          return;
        }
        setError('');
        onAdd(id, name);
        form.reset();
      }}
    >
      <input
        className={inputClass}
        name="id"
        aria-label={ontologyText('modelForm.newIdAria', { kind: label })}
        placeholder={ontologyText('modelForm.NewEntry.placeholder.semanticId')}
        required
      />
      <input
        className={inputClass}
        name="name"
        aria-label={ontologyText('modelForm.newNameAria', { kind: label })}
        placeholder={ontologyText('modelForm.NewEntry.placeholder.name')}
        required
      />
      <button type="submit">{ontologyText('modelForm.addAria', { kind: label })}</button>
      {error && <span role="alert">{ontologyErrorText(error)}</span>}
    </form>
  );
}

function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: string) => void;
}) {
  useCurrentLocale();
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <input
        className={inputClass}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** Patch only edited fields; all other business rules, bindings and extensions survive. */
export function ModelForm({
  value,
  onChange,
  readOnly,
  reveal,
}: {
  value: object;
  onChange: (value: object) => void;
  readOnly: boolean;
  reveal?: { target: string; requestId: number } | undefined;
}) {
  useCurrentLocale();
  const root = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (!reveal) return;
    const element = Array.from(
      root.current?.querySelectorAll<HTMLElement>('[data-ontology-target]') ?? [],
    ).find((element) => element.dataset.ontologyTarget === reveal.target);
    if (!element) return;
    let details = element.closest('details');
    while (details) {
      details.open = true;
      details = details.parentElement?.closest('details') ?? null;
    }
    element.scrollIntoView?.({ block: 'center' });
    element.focus();
  }, [reveal]);
  if (
    !isRecord(value) ||
    value.$schema !== 'locode.business-ontology/v1' ||
    !isEntries(value.objects) ||
    !value.objects.every(
      (item) =>
        isEntries(item.properties) && isRecord(item.key) && Array.isArray(item.key.properties),
    ) ||
    (value.links !== undefined && !isEntries(value.links))
  ) {
    return (
      <div role="alert">
        {ontologyText('modelForm.ModelForm.theDocumentDoesNotMeetTheBasicModel')}
      </div>
    );
  }
  const objects = value.objects;
  const links = (value.links ?? []) as RecordValue[];
  const update = (collection: 'objects' | 'links', index: number, next: RecordValue) => {
    if (readOnly) return;
    const items = collection === 'objects' ? objects : links;
    onChange({ ...value, [collection]: items.map((item, i) => (i === index ? next : item)) });
  };
  return (
    <fieldset
      ref={root}
      disabled={readOnly}
      className="flex-1 min-h-0 overflow-auto space-y-4 border-0 p-1"
    >
      <p className="text-sm text-text-secondary">
        {ontologyText('modelForm.ModelForm.maintainBusinessMeaningAndGenerationRulesExistingIds')}
      </p>
      <TextField
        label={ontologyText('modelForm.ModelForm.label.modelName')}
        value={value.displayName}
        onChange={(displayName) => onChange({ ...value, displayName })}
      />
      <section
        aria-label={ontologyText('modelForm.ModelForm.aria-label.businessObjects')}
        className="space-y-3"
      >
        <h2>{ontologyText('modelForm.ModelForm.businessObjects')}</h2>
        {objects.map((item, index) => {
          const properties = item.properties as RecordValue[];
          const key = item.key as RecordValue;
          const keys = key.properties as unknown[];
          const patchProperty = (propertyIndex: number, next: RecordValue) =>
            update('objects', index, {
              ...item,
              properties: properties.map((property, i) => (i === propertyIndex ? next : property)),
            });
          return (
            <details
              key={`${index}:${item.id}`}
              open
              tabIndex={-1}
              data-ontology-target={`objects:${index}`}
              className="border rounded p-3 space-y-3"
            >
              <summary>
                {String(item.displayName ?? item.id)} · {String(item.id)}
              </summary>
              <TextField
                label={ontologyText('modelForm.ModelForm.label.objectName')}
                value={item.displayName}
                onChange={(displayName) => update('objects', index, { ...item, displayName })}
              />
              <TextField
                label={ontologyText('modelForm.ModelForm.label.objectDescription')}
                value={item.description}
                onChange={(description) => update('objects', index, { ...item, description })}
              />
              {!keys.length && (
                <p role="status">
                  {ontologyText(
                    'modelForm.ModelForm.selectThePrimaryKeyPropertiesThatIdentifyThis',
                  )}
                </p>
              )}
              {properties.map((property, propertyIndex) => (
                <fieldset
                  key={`${propertyIndex}:${property.id}`}
                  className="border rounded p-2 grid grid-cols-2 gap-2"
                  aria-label={ontologyText('modelForm.propertyAria', { id: String(property.id) })}
                  tabIndex={-1}
                  data-ontology-target={`objects:${index}:properties:${propertyIndex}`}
                >
                  <legend>
                    {String(property.displayName ?? property.id)} · {String(property.id)}
                  </legend>
                  <TextField
                    label={ontologyText('modelForm.ModelForm.label.propertyName')}
                    value={property.displayName}
                    onChange={(displayName) =>
                      patchProperty(propertyIndex, { ...property, displayName })
                    }
                  />
                  <TextField
                    label={ontologyText('modelForm.ModelForm.label.propertyDescription')}
                    value={property.description}
                    onChange={(description) =>
                      patchProperty(propertyIndex, { ...property, description })
                    }
                  />
                  <label>
                    {ontologyText('modelForm.ModelForm.type')}
                    <select
                      className={inputClass}
                      value={String(property.type ?? '')}
                      onChange={(event) =>
                        patchProperty(propertyIndex, { ...property, type: event.target.value })
                      }
                    >
                      <option value="" disabled>
                        {ontologyText('modelForm.ModelForm.selectAType')}
                      </option>
                      {propertyTypes.map((type) => (
                        <option key={type}>{type}</option>
                      ))}
                    </select>
                  </label>
                  <TextField
                    label={ontologyText('modelForm.ModelForm.label.unit')}
                    value={property.unit}
                    onChange={(unit) => {
                      const next = { ...property };
                      if (unit) next.unit = unit;
                      else delete next.unit;
                      patchProperty(propertyIndex, next);
                    }}
                  />
                  {(['integer', 'number', 'money'].includes(String(property.type)) ||
                    property.scale !== undefined) && (
                    <label>
                      {ontologyText('modelForm.ModelForm.decimalPlaces')}
                      <input
                        className={inputClass}
                        type="number"
                        min={0}
                        max={property.type === 'integer' ? 0 : 18}
                        step={1}
                        value={typeof property.scale === 'number' ? property.scale : ''}
                        onChange={(event) => {
                          const next = { ...property };
                          if (event.target.value === '') delete next.scale;
                          else if (event.target.validity.valid)
                            next.scale = event.target.valueAsNumber;
                          else return;
                          patchProperty(propertyIndex, next);
                        }}
                      />
                    </label>
                  )}
                  {property.scale !== undefined &&
                    (!['integer', 'number', 'money'].includes(String(property.type)) ||
                      (property.type === 'integer' && property.scale !== 0)) && (
                      <p role="alert">
                        {ontologyText(
                          'modelForm.ModelForm.theDecimalPrecisionDoesNotMatchTheCurrent',
                        )}
                      </p>
                    )}
                  {property.type === 'enum' && (
                    <TextField
                      label={ontologyText('modelForm.ModelForm.label.enumReference')}
                      value={property.enumRef}
                      onChange={(enumRef) => patchProperty(propertyIndex, { ...property, enumRef })}
                    />
                  )}
                  <label>
                    {ontologyText('modelForm.ModelForm.sensitivityLevel')}
                    <select
                      className={inputClass}
                      value={String(property.sensitive ?? 'none')}
                      onChange={(event) =>
                        patchProperty(propertyIndex, { ...property, sensitive: event.target.value })
                      }
                    >
                      <option value="none">{ontologyText('modelForm.ModelForm.normal')}</option>
                      <option value="mask">{ontologyText('modelForm.ModelForm.masked')}</option>
                      <option value="hide">{ontologyText('modelForm.ModelForm.hidden')}</option>
                    </select>
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={property.required === true}
                      onChange={(event) =>
                        patchProperty(propertyIndex, {
                          ...property,
                          required: event.target.checked,
                        })
                      }
                    />
                    {ontologyText('modelForm.ModelForm.required')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={keys.includes(property.id)}
                      onChange={(event) =>
                        update('objects', index, {
                          ...item,
                          key: {
                            ...key,
                            properties: event.target.checked
                              ? [...keys, property.id]
                              : keys.filter((id) => id !== property.id),
                          },
                        })
                      }
                    />
                    {ontologyText('modelForm.ModelForm.primaryKeyProperty')}
                  </label>
                </fieldset>
              ))}
              <NewEntry
                label={ontologyText('modelForm.ModelForm.label.property')}
                ids={properties.map((property) => String(property.id))}
                onAdd={(id, displayName) =>
                  update('objects', index, {
                    ...item,
                    properties: [...properties, { id, displayName, type: 'string' }],
                  })
                }
              />
            </details>
          );
        })}
        <NewEntry
          label={ontologyText('modelForm.ModelForm.label.object')}
          ids={objects.map((item) => String(item.id))}
          onAdd={(id, displayName) => {
            if (!readOnly)
              onChange({
                ...value,
                objects: [...objects, { id, displayName, key: { properties: [] }, properties: [] }],
              });
          }}
        />
      </section>
      <section
        aria-label={ontologyText('modelForm.ModelForm.aria-label.objectRelations')}
        className="space-y-3"
      >
        <h2>{ontologyText('modelForm.ModelForm.objectRelations')}</h2>
        {links.map((link, index) => (
          <fieldset
            key={`${index}:${link.id}`}
            className="border rounded p-3 grid grid-cols-2 gap-2"
            aria-label={ontologyText('modelForm.relationAria', { id: String(link.id) })}
            tabIndex={-1}
            data-ontology-target={`links:${index}`}
          >
            <legend>
              {String(link.displayName ?? link.id)} · {String(link.id)}
            </legend>
            <TextField
              label={ontologyText('modelForm.ModelForm.label.relationName')}
              value={link.displayName}
              onChange={(displayName) => update('links', index, { ...link, displayName })}
            />
            <TextField
              label={ontologyText('modelForm.ModelForm.label.relationDescription')}
              value={link.description}
              onChange={(description) => update('links', index, { ...link, description })}
            />
            {(['from', 'to'] as const).map((endpoint) => (
              <label key={endpoint}>
                {endpoint === 'from'
                  ? ontologyText('modelForm.ModelForm.sourceObject')
                  : ontologyText('modelForm.ModelForm.targetObject')}
                <select
                  className={inputClass}
                  value={String(link[endpoint] ?? '')}
                  onChange={(event) =>
                    update('links', index, { ...link, [endpoint]: event.target.value })
                  }
                >
                  <option value="">{ontologyText('modelForm.ModelForm.selectAnObject')}</option>
                  {link[endpoint] && !objects.some((item) => item.id === link[endpoint]) ? (
                    <option value={String(link[endpoint])}>
                      {ontologyText('modelForm.ModelForm.unresolved')}
                      {String(link[endpoint])}
                    </option>
                  ) : null}
                  {objects.map((item) => (
                    <option key={String(item.id)} value={String(item.id)}>
                      {String(item.displayName ?? item.id)}（{String(item.id)}）
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              {ontologyText('modelForm.ModelForm.relationCardinality')}
              <select
                className={inputClass}
                value={String(link.cardinality ?? '')}
                onChange={(event) =>
                  update('links', index, { ...link, cardinality: event.target.value })
                }
              >
                <option value="">{ontologyText('modelForm.ModelForm.selectCardinality')}</option>
                {cardinalities.map((cardinality) => (
                  <option key={cardinality}>{cardinality}</option>
                ))}
              </select>
            </label>
          </fieldset>
        ))}
        <NewEntry
          label={ontologyText('modelForm.ModelForm.label.relation')}
          ids={links.map((item) => String(item.id))}
          onAdd={(id, displayName) => {
            if (!readOnly)
              onChange({
                ...value,
                links: [...links, { id, displayName, from: '', to: '', cardinality: '' }],
              });
          }}
        />
      </section>
    </fieldset>
  );
}
