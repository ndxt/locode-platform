import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText, OntologyUiError, ontologyErrorText } from './i18n';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Collapse, Input, InputNumber, Modal, Select } from 'antd';
import { addModelLink } from './model-link';
import {
  cardinalities,
  cardinalityNames,
  isSemanticId,
  label,
  record,
  rows,
  type ModelEntry,
} from './model-graph';
import { addDefinition, patchEntry, propertyTypes, propertyPrecisionError } from './model-edit';
import {
  definitionReferences,
  deleteDefinitions,
  deleteProperty,
  propertyReferences,
  pasteDefinitions,
  remapDefinitions,
  selectedDefinitions,
  renameDefinition,
  externalReferences,
  type ReferenceHit,
} from './model-selection';
import type { ModelSource } from './model-sources';
import { LifecycleGraph } from './LifecycleGraph';

export type ModelDialog =
  | { kind: 'rename'; target: string }
  | { kind: 'object' }
  | { kind: 'property'; object: number }
  | { kind: 'relation'; from?: string; to?: string }
  | { kind: 'property-config'; object: number; property: number; entry: ModelEntry }
  | { kind: 'paste'; fragment: ModelEntry }
  | { kind: 'delete-property'; object: number; property: number }
  | { kind: 'delete'; targets: string[] }
  | { kind: 'lifecycle'; entry: ModelEntry };
const dialogNames = {
  get rename() {
    return ontologyText('modelDialogs.dialogNames.rename.changeSemanticId');
  },
  get object() {
    return ontologyText('modelDialogs.dialogNames.object.addObject');
  },
  get property() {
    return ontologyText('modelDialogs.dialogNames.property.addProperty');
  },
  get relation() {
    return ontologyText('modelDialogs.dialogNames.relation.addRelation');
  },
  get 'property-config'() {
    return ontologyText('modelDialogs.dialogNames.property-config.fieldSettings');
  },
  get paste() {
    return ontologyText('modelDialogs.dialogNames.paste.reviewPastedDefinitions');
  },
  get delete() {
    return ontologyText('modelDialogs.dialogNames.delete.deleteDefinitions');
  },
  get 'delete-property'() {
    return ontologyText('modelDialogs.dialogNames.delete-property.deleteProperty');
  },
  get lifecycle() {
    return ontologyText('modelDialogs.dialogNames.lifecycle.stateGraphExpandedView');
  },
};

/** Dialog draft is deliberately local; only Confirm emits a single canonical document change. */
export function ModelDialogs({
  dialog,
  model,
  readOnly,
  onChange,
  onClose,
  onReveal,
  loadSources,
  fileId,
  onRevealExternal,
}: {
  dialog: ModelDialog;
  model: ModelEntry;
  readOnly: boolean;
  onChange: (model: object) => void;
  onClose: () => void;
  onReveal: (target: string) => void;
  fileId?: string;
  loadSources?: (() => Promise<ModelSource[]>) | undefined;
  onRevealExternal?: ((fileId: string, target?: string) => void) | undefined;
}) {
  useCurrentLocale();
  const mounted = useRef(true);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [draft, setDraft] = useState<ModelEntry>(() =>
    dialog.kind === 'rename'
      ? {
          id: label(
            rows(model[dialog.target.split(':')[0]!])[Number(dialog.target.split(':')[1])]?.id,
          ),
        }
      : dialog.kind === 'property-config'
        ? { ...dialog.entry }
        : dialog.kind === 'relation'
          ? {
              id: '',
              displayName: '',
              from: dialog.from ?? '',
              to: dialog.to ?? '',
              cardinality: 'one-to-many',
            }
          : { id: '', displayName: '', ...(dialog.kind === 'property' ? { type: 'string' } : {}) },
  );
  const fingerprint = () => {
    if (dialog.kind === 'delete' || dialog.kind === 'rename')
      return JSON.stringify(
        selectedDefinitions(
          model,
          dialog.kind === 'rename' ? [dialog.target] : dialog.targets,
          false,
        ),
      );
    if ('object' in dialog) {
      const object = rows(model.objects)[dialog.object];
      return JSON.stringify([
        object?.id,
        'property' in dialog ? rows(object?.properties)[dialog.property] : undefined,
      ]);
    }
    return '';
  };
  const [originalTarget] = useState(fingerprint);
  const [error, setError] = useState<Error | string>('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [objects, setObjects] = useState<ModelEntry[]>(() =>
    dialog.kind === 'paste'
      ? rows(dialog.fragment.objects).map((entry) => ({
          ...entry,
          id: `${label(entry.id)}Copy`,
          displayName: `${label(entry.displayName) || label(entry.id)} 副本`,
        }))
      : [],
  );
  const [links, setLinks] = useState<ModelEntry[]>(() =>
    dialog.kind === 'paste'
      ? rows(dialog.fragment.links).map((entry) => ({ ...entry, id: `${label(entry.id)}Copy` }))
      : [],
  );
  const [actions, setActions] = useState<ModelEntry[]>(() =>
    dialog.kind === 'paste'
      ? rows(dialog.fragment.actions).map((entry) => ({ ...entry, id: `${label(entry.id)}Copy` }))
      : [],
  );
  const [policies, setPolicies] = useState<ModelEntry[]>(() =>
    dialog.kind === 'paste'
      ? rows(dialog.fragment.policies).map((entry) => ({ ...entry, id: `${label(entry.id)}Copy` }))
      : [],
  );
  const [sources, setSources] = useState<ModelSource[]>([]);
  const [sourceError, setSourceError] = useState<Error | string>('');
  const [sourceLoading, setSourceLoading] = useState(Boolean(loadSources));
  const [submitting, setSubmitting] = useState(false);
  const [sourceRetry, setSourceRetry] = useState(0);
  const guarded = ['rename', 'delete', 'delete-property', 'paste'].includes(dialog.kind);
  const modelStamp = JSON.stringify(model);
  const latestStamp = useRef(modelStamp);
  latestStamp.current = modelStamp;
  useEffect(() => {
    if (!guarded || !loadSources) {
      setSourceLoading(false);
      return;
    }
    let active = true;
    setSourceLoading(true);
    setSourceError('');
    void loadSources()
      .then((result) => {
        if (active) setSources(result);
      })
      .catch((cause) => {
        if (active)
          setSourceError(
            cause instanceof Error
              ? cause
              : new OntologyUiError(
                  'modelDialogs.ModelDialogs.theCompleteReferenceScopeCannotBeRead',
                ),
          );
      })
      .finally(() => {
        if (active) setSourceLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadSources, guarded, sourceRetry]);
  const collectHits = (sourceDocuments: ModelSource[]): ReferenceHit[] => {
    const local =
      dialog.kind === 'delete' || dialog.kind === 'rename'
        ? definitionReferences(model, dialog.kind === 'rename' ? [dialog.target] : dialog.targets)
        : dialog.kind === 'delete-property'
          ? propertyReferences(model, dialog.object, dialog.property)
          : [];
    const external = sourceDocuments
      .filter((source) => source.fileId !== fileId)
      .flatMap((source) => {
        let hits: ReferenceHit[] = [];
        if (dialog.kind === 'rename' || dialog.kind === 'delete')
          hits = externalReferences(
            model,
            dialog.kind === 'rename' ? [dialog.target] : dialog.targets,
            source.definition,
          );
        if (dialog.kind === 'delete-property') {
          const objects = rows(source.definition.objects);
          hits = propertyReferences(
            { ...source.definition, objects: [...objects, rows(model.objects)[dialog.object]] },
            objects.length,
            dialog.property,
          ).filter((hit) => !hit.path.startsWith(`$.objects[${objects.length}]`));
        }
        return hits.map((hit) => ({ ...hit, fileId: source.fileId, fileName: source.name }));
      });
    return [...local, ...external];
  };
  const hits = collectHits(sources);
  const blocks = (hit: ReferenceHit) =>
    dialog.kind !== 'rename' || hit.kind === 'text' || Boolean(hit.fileId);
  const deleting = dialog.kind === 'delete' || dialog.kind === 'delete-property';
  const patch = (field: string, value: unknown) =>
    setDraft((previous) => ({ ...previous, [field]: value }));
  const input = (name: string, field: string, readonly = false) => (
    <label className="ontology-control">
      <span>{name}</span>
      <Input
        aria-label={name}
        autoFocus={field === 'id' && !readonly}
        disabled={readOnly}
        readOnly={readonly}
        value={label(draft[field])}
        onChange={(event) => patch(field, event.target.value)}
      />
    </label>
  );
  const endpointOptions = rows(model.objects).map((entry) => ({
    value: label(entry.id),
    label: `${label(entry.displayName) || label(entry.id)} (${label(entry.id)})`,
  }));
  const submit = async () => {
    if (readOnly || submitting || sourceLoading || sourceError) return;
    setSubmitting(true);
    try {
      if (fingerprint() !== originalTarget)
        throw new OntologyUiError(
          'modelDialogs.submit.theTargetDefinitionChangedCloseTheDialogAnd',
        );
      if (guarded && loadSources) {
        const fresh = await loadSources();
        if (!mounted.current) return;
        if (latestStamp.current !== modelStamp)
          throw new OntologyUiError(
            'modelDialogs.submit.theBodyChangedDuringReviewReopenTheOperation',
          );
        const currentHits = collectHits(fresh);
        setSources(fresh);
        if (currentHits.some(blocks))
          throw new OntologyUiError(
            'modelDialogs.submit.referencesOrTextRequiringReviewRemainResolveThe',
          );
        if (dialog.kind === 'rename') {
          const collection = dialog.target.split(':')[0]!;
          if (
            fresh.some(
              (source) =>
                source.fileId !== fileId &&
                rows(source.definition[collection]).some((entry) => entry.id === draft.id),
            )
          )
            throw new OntologyUiError('modelDialogs.submit.thisIdAlreadyExistsInAnotherFileIn');
        }
        if (
          dialog.kind === 'paste' &&
          fresh.some(
            (source) =>
              source.fileId !== fileId &&
              Object.entries({ objects, links, actions, policies }).some(([collection, entries]) =>
                entries.some((entry) =>
                  rows(source.definition[collection]).some((other) => other.id === entry.id),
                ),
              ),
          )
        )
          throw new OntologyUiError('modelDialogs.submit.aPastedIdConflictsWithAnotherFileIn');
      }
      let next: object = model;
      switch (dialog.kind) {
        case 'rename':
          next = renameDefinition(model, dialog.target, label(draft.id));
          break;
        case 'object':
          next = addDefinition(model, 'objects', draft);
          break;
        case 'property':
          next = addDefinition(model, 'properties', draft, dialog.object);
          break;
        case 'relation':
          next = addModelLink(model, draft);
          break;
        case 'property-config': {
          if (!label(draft.displayName).trim())
            throw new OntologyUiError('modelDialogs.submit.enterAFieldName');
          if (propertyPrecisionError(draft)) throw new Error(propertyPrecisionError(draft));
          if (
            draft.scale !== undefined &&
            (!Number.isInteger(draft.scale) ||
              Number(draft.scale) < 0 ||
              Number(draft.scale) > 18 ||
              (draft.type === 'integer' && draft.scale !== 0))
          )
            throw new OntologyUiError('modelDialogs.submit.precisionMustBeAnIntegerFrom0To');
          const entry = draft;
          next = patchEntry(model, `objects:${dialog.object}:properties:${dialog.property}`, entry);
          break;
        }
        case 'paste': {
          if (!acknowledged)
            throw new OntologyUiError(
              'modelDialogs.submit.reviewIdsRelationEndpointsAndOriginalExtensions',
            );
          if (
            objects.some((entry) => !isSemanticId(entry.id) || !label(entry.displayName).trim()) ||
            links.some((entry) => !label(entry.displayName).trim())
          )
            throw new OntologyUiError('modelDialogs.submit.enterAValidNewIdAndName');
          next = pasteDefinitions(
            model,
            JSON.stringify(remapDefinitions(dialog.fragment, objects, links, actions, policies)),
          );
          break;
        }
        case 'delete-property':
          next = deleteProperty(model, dialog.object, dialog.property);
          break;
        case 'delete':
          next = deleteDefinitions(model, dialog.targets);
          break;
        default:
          return;
      }
      onChange(next);
      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause : new OntologyUiError('modelDialogs.submit.operationFailed'),
      );
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  };
  const graphOnly = dialog.kind === 'lifecycle';
  return (
    <Modal
      open
      title={dialogNames[dialog.kind]}
      width={graphOnly ? 1000 : dialog.kind === 'paste' ? 800 : 560}
      className="ontology-dialog ontology-ui"
      onCancel={onClose}
      onOk={() => void submit()}
      confirmLoading={submitting}
      okText={
        deleting
          ? ontologyText('modelDialogs.ModelDialogs.okText.confirmDeletion')
          : ontologyText('confirm')
      }
      cancelText={ontologyText('cancel')}
      keyboard
      maskClosable={false}
      focusTriggerAfterClose
      destroyOnHidden
      cancelButtonProps={{
        get 'aria-label'() {
          return ontologyText('cancel');
        },
      }}
      okButtonProps={{
        'aria-label': deleting
          ? ontologyText('modelDialogs.ModelDialogs.okButtonProps.aria-label.confirmDeletion')
          : ontologyText('confirm'),
        disabled: readOnly || sourceLoading || Boolean(sourceError) || hits.some(blocks),
        danger: deleting,
      }}
      {...(graphOnly ? { footer: <Button onClick={onClose}>{ontologyText('close')}</Button> } : {})}
    >
      {sourceLoading && (
        <p role="status">
          {ontologyText('modelDialogs.ModelDialogs.checkingModuleFilesAndReferences')}
        </p>
      )}
      {sourceError && (
        <Alert
          type="error"
          title={ontologyErrorText(sourceError)}
          action={
            <Button size="small" onClick={() => setSourceRetry((n) => n + 1)}>
              {ontologyText('modelDialogs.ModelDialogs.action.retryReferenceCheck')}
            </Button>
          }
        />
      )}
      {dialog.kind === 'rename' && (
        <>
          {input(ontologyText('modelDialogs.ModelDialogs.newId'), 'id')}
          <p>
            {ontologyText('modelDialogs.ModelDialogs.explicitReferencesInThisFileAreUpdatedWith')}
          </p>
        </>
      )}
      {error && <Alert type="error" showIcon title={ontologyErrorText(error)} />}
      {'object' in dialog && (
        <p className="ontology-muted">
          {ontologyText('modelDialogs.ModelDialogs.ownerObject')}
          {label(rows(model.objects)[dialog.object]?.displayName)}（
          {label(rows(model.objects)[dialog.object]?.id)}）
        </p>
      )}
      {['object', 'property', 'relation', 'property-config'].includes(dialog.kind) && (
        <>
          {input('ID', 'id', dialog.kind === 'property-config')}
          {input(ontologyText('modelDialogs.ModelDialogs.name'), 'displayName')}
          <label className="ontology-control">
            <span>{ontologyText('modelDialogs.ModelDialogs.description')}</span>
            <Input.TextArea
              aria-label={ontologyText('modelDialogs.ModelDialogs.aria-label.description')}
              disabled={readOnly}
              value={label(draft.description)}
              onChange={(event) => patch('description', event.target.value)}
              autoSize={{ minRows: 2, maxRows: 5 }}
            />
          </label>
        </>
      )}
      {dialog.kind === 'relation' && (
        <>
          <div className="ontology-muted">
            {ontologyText(
              'modelDialogs.ModelDialogs.directionSourceTargetTheRelationIsCreatedOnly',
            )}
          </div>
          {['from', 'to'].map((key, index) => (
            <label className="ontology-control" key={key}>
              <span>
                {index === 0
                  ? ontologyText('modelDialogs.ModelDialogs.sourceObject')
                  : ontologyText('modelDialogs.ModelDialogs.targetObject')}
              </span>
              <Select
                aria-label={
                  index === 0
                    ? ontologyText('modelDialogs.ModelDialogs.aria-label.sourceObject')
                    : ontologyText('modelDialogs.ModelDialogs.aria-label.targetObject')
                }
                value={label(draft[key])}
                options={endpointOptions}
                onChange={(value) => patch(key, value)}
              />
            </label>
          ))}
          <label className="ontology-control">
            <span>{ontologyText('modelDialogs.ModelDialogs.relationCardinality')}</span>
            <Select
              aria-label={ontologyText('modelDialogs.ModelDialogs.aria-label.relationCardinality')}
              value={label(draft.cardinality)}
              options={cardinalities.map((value) => ({ value, label: cardinalityNames[value] }))}
              onChange={(value) => patch('cardinality', value)}
            />
          </label>
        </>
      )}
      {(dialog.kind === 'property' || dialog.kind === 'property-config') && (
        <>
          <label className="ontology-control">
            <span>{ontologyText('modelDialogs.ModelDialogs.type')}</span>
            <Select
              aria-label={ontologyText('modelDialogs.ModelDialogs.aria-label.type')}
              disabled={readOnly}
              value={label(draft.type)}
              options={[...new Set([...propertyTypes, label(draft.type)])].map((value) => ({
                value,
                label: value,
              }))}
              onChange={(value) => patch('type', value)}
            />
          </label>
          <Checkbox
            disabled={readOnly}
            checked={draft.required === true}
            onChange={(event) => patch('required', event.target.checked)}
          >
            {ontologyText('modelDialogs.ModelDialogs.required')}
          </Checkbox>
          {input(ontologyText('modelDialogs.ModelDialogs.unit'), 'unit')}
          <label className="ontology-control">
            <span>{ontologyText('modelDialogs.ModelDialogs.decimalPrecision')}</span>
            <InputNumber
              aria-label={ontologyText('modelDialogs.ModelDialogs.aria-label.decimalPrecision')}
              disabled={readOnly}
              min={0}
              max={draft.type === 'integer' ? 0 : 18}
              precision={0}
              value={typeof draft.scale === 'number' ? draft.scale : null}
              onChange={(value) =>
                setDraft((previous) => {
                  const next = { ...previous };
                  next.scale = value ?? undefined;
                  return next;
                })
              }
            />
          </label>
          {input(ontologyText('modelDialogs.ModelDialogs.enumReference'), 'enumRef')}
          <label className="ontology-control">
            <span>{ontologyText('modelDialogs.ModelDialogs.sensitiveInformation')}</span>
            <Select
              aria-label={ontologyText('modelDialogs.ModelDialogs.aria-label.sensitiveInformation')}
              disabled={readOnly}
              value={label(draft.sensitive) || 'none'}
              options={['none', 'mask', 'hide'].map((value) => ({
                value,
                label:
                  value === 'none'
                    ? ontologyText('modelDialogs.ModelDialogs.options.label.normal')
                    : value === 'mask'
                      ? ontologyText('modelDialogs.ModelDialogs.options.label.masked')
                      : ontologyText('modelDialogs.ModelDialogs.options.label.hidden'),
              }))}
              onChange={(value) => patch('sensitive', value)}
            />
          </label>
          <Collapse
            ghost
            items={[
              {
                key: 'raw',
                get label() {
                  return ontologyText(
                    'modelDialogs.ModelDialogs.items.label.viewFieldSourceOtherSettingsAreRetained',
                  );
                },
                children: (
                  <pre>
                    {JSON.stringify(
                      dialog.kind === 'property-config' ? dialog.entry : draft,
                      null,
                      2,
                    )}
                  </pre>
                ),
              },
            ]}
          />
        </>
      )}
      {dialog.kind === 'paste' && (
        <>
          <Alert
            type="info"
            showIcon
            title={ontologyText('modelDialogs.ModelDialogs.title.reviewNewIdsAndRelationMapping')}
            description={ontologyText(
              'modelDialogs.ModelDialogs.description.copyObjectsRelationsAndExplicitlySelectedActionsAnd',
            )}
          />
          {objects.map((entry, index) => (
            <div className="ontology-paste-row" key={index}>
              <span>
                {ontologyText('modelDialogs.ModelDialogs.object')}
                {label(rows(dialog.fragment.objects)[index]?.id)}
              </span>
              <Input
                aria-label={ontologyText('dialogs.objectNewId', { number: index + 1 })}
                value={label(entry.id)}
                onChange={(event) =>
                  setObjects((previous) =>
                    previous.map((item, i) =>
                      i === index ? { ...item, id: event.target.value } : item,
                    ),
                  )
                }
              />
              <Input
                aria-label={ontologyText('dialogs.objectName', { number: index + 1 })}
                value={label(entry.displayName)}
                onChange={(event) =>
                  setObjects((previous) =>
                    previous.map((item, i) =>
                      i === index ? { ...item, displayName: event.target.value } : item,
                    ),
                  )
                }
              />
            </div>
          ))}
          {links.map((entry, index) => (
            <div className="ontology-paste-link" key={index}>
              <strong>
                {ontologyText('modelDialogs.ModelDialogs.relation')}
                {label(rows(dialog.fragment.links)[index]?.id)}
              </strong>
              <div className="ontology-paste-row">
                <Input
                  aria-label={ontologyText('dialogs.relationNewId', { number: index + 1 })}
                  value={label(entry.id)}
                  onChange={(event) =>
                    setLinks((previous) =>
                      previous.map((item, i) =>
                        i === index ? { ...item, id: event.target.value } : item,
                      ),
                    )
                  }
                />
                <Input
                  aria-label={ontologyText('dialogs.relationName', { number: index + 1 })}
                  value={label(entry.displayName)}
                  onChange={(event) =>
                    setLinks((previous) =>
                      previous.map((item, i) =>
                        i === index ? { ...item, displayName: event.target.value } : item,
                      ),
                    )
                  }
                />
              </div>
              {['from', 'to'].map((endpoint) => (
                <label className="ontology-control" key={endpoint}>
                  <span>
                    {endpoint === 'from'
                      ? ontologyText('modelDialogs.ModelDialogs.source')
                      : ontologyText('modelDialogs.ModelDialogs.target')}
                  </span>
                  <Select
                    aria-label={ontologyText('dialogs.relationEndpoint', {
                      number: index + 1,
                      endpoint: endpoint,
                    })}
                    value={label(entry[endpoint])}
                    options={[
                      ...rows(dialog.fragment.objects).map((original, i) => ({
                        value: label(original.id),
                        label: `${label(objects[i]?.displayName)} (${label(original.id)} → ${label(objects[i]?.id)})`,
                      })),
                      ...endpointOptions.filter(
                        (option) =>
                          !rows(dialog.fragment.objects).some(
                            (original) => original.id === option.value,
                          ),
                      ),
                    ]}
                    onChange={(value) =>
                      setLinks((previous) =>
                        previous.map((item, i) =>
                          i === index ? { ...item, [endpoint]: value } : item,
                        ),
                      )
                    }
                  />
                </label>
              ))}
            </div>
          ))}
          {(
            [
              {
                key: 'actions',
                get name() {
                  return ontologyText('modelDialogs.ModelDialogs.name.action');
                },
                entries: actions,
                set: setActions,
              },
              {
                key: 'policies',
                get name() {
                  return ontologyText('modelDialogs.ModelDialogs.name.permission');
                },
                entries: policies,
                set: setPolicies,
              },
            ] as const
          ).map((group) =>
            group.entries.map((entry, index) => (
              <div className="ontology-paste-link" key={`${group.key}:${index}`}>
                <strong>
                  {group.name} {label(rows(dialog.fragment[group.key])[index]?.id)}
                </strong>
                <label className="ontology-control">
                  <span>{ontologyText('modelDialogs.ModelDialogs.newId')}</span>
                  <Input
                    aria-label={ontologyText('dialogs.definitionNewId', {
                      group: group.name,
                      number: index + 1,
                    })}
                    value={label(entry.id)}
                    onChange={(event) =>
                      group.set((old) =>
                        old.map((item, i) =>
                          i === index ? { ...item, id: event.target.value } : item,
                        ),
                      )
                    }
                  />
                </label>
                {group.key === 'actions' && (
                  <label className="ontology-control">
                    <span>{ontologyText('modelDialogs.ModelDialogs.name')}</span>
                    <Input
                      value={label(entry.displayName)}
                      onChange={(event) =>
                        group.set((old) =>
                          old.map((item, i) =>
                            i === index ? { ...item, displayName: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </label>
                )}
                <label className="ontology-control">
                  <span>{ontologyText('modelDialogs.ModelDialogs.ownerObject2')}</span>
                  <Select
                    value={label(entry[group.key === 'actions' ? 'target' : 'object'])}
                    options={endpointOptions}
                    onChange={(value) =>
                      group.set((old) =>
                        old.map((item, i) =>
                          i === index
                            ? { ...item, [group.key === 'actions' ? 'target' : 'object']: value }
                            : item,
                        ),
                      )
                    }
                  />
                </label>
              </div>
            )),
          )}
          <Collapse
            ghost
            items={[
              {
                key: 'source',
                get label() {
                  return ontologyText(
                    'modelDialogs.ModelDialogs.items.label.reviewSourceAndUnknownExtensions',
                  );
                },
                children: <pre>{JSON.stringify(dialog.fragment, null, 2)}</pre>,
              },
              {
                key: 'result',
                get label() {
                  return ontologyText(
                    'modelDialogs.ModelDialogs.items.label.viewMappedDefinitions',
                  );
                },
                children: (
                  <pre>
                    {JSON.stringify(
                      remapDefinitions(dialog.fragment, objects, links, actions, policies),
                      null,
                      2,
                    )}
                  </pre>
                ),
              },
            ]}
          />
          <Checkbox
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
          >
            {ontologyText('modelDialogs.ModelDialogs.iHaveReviewedNewIdsRelationEndpointsAnd')}
          </Checkbox>
        </>
      )}
      {(deleting || dialog.kind === 'rename') && (
        <>
          <ul>
            {dialog.kind === 'delete' ? (
              dialog.targets.map((target) => {
                const [collection, index] = target.split(':');
                const entry = rows(model[collection!])[Number(index)];
                return (
                  <li key={target}>
                    {label(entry?.displayName) || label(entry?.id)}（{label(entry?.id)}）
                  </li>
                );
              })
            ) : dialog.kind === 'delete-property' ? (
              <li>
                {label(
                  rows(rows(model.objects)[dialog.object]?.properties)[dialog.property]
                    ?.displayName,
                )}
                （{label(rows(rows(model.objects)[dialog.object]?.properties)[dialog.property]?.id)}
                ）
              </li>
            ) : null}
          </ul>
          {deleting && (
            <p>
              {ontologyText('modelDialogs.ModelDialogs.delete')}
              {dialog.kind === 'delete' ? dialog.targets.length : 1}{' '}
              {ontologyText(
                'modelDialogs.ModelDialogs.selectedDefinitionsOtherRelationsAndRulesAreNot',
              )}
            </p>
          )}
          {hits.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title={ontologyText(
                dialog.kind === 'rename'
                  ? 'dialogs.renameReferences'
                  : 'dialogs.blockingReferences',
                { count: hits.length },
              )}
            />
          )}
          <ul className="ontology-reference-list">
            {hits.map((hit, i) => (
              <li key={i}>
                <strong>
                  {hit.kind === 'reference'
                    ? ontologyText('modelDialogs.ModelDialogs.explicitReference')
                    : ontologyText('modelDialogs.ModelDialogs.textMatchManualReviewRequired')}
                </strong>
                <code>
                  {hit.fileName ? `${hit.fileName} · ` : ''}
                  {hit.path}
                </code>
                <pre>{hit.value}</pre>
                <Button
                  aria-label={ontologyText('modelDialogs.ModelDialogs.aria-label.locate')}
                  size="small"
                  onClick={() => {
                    onClose();
                    if (hit.fileId) onRevealExternal?.(hit.fileId, hit.target);
                    else onReveal(hit.target ?? 'json');
                  }}
                >
                  {ontologyText('modelDialogs.ModelDialogs.locate')}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {dialog.kind === 'lifecycle' && (
        <LifecycleGraph model={model} lifecycle={dialog.entry} expanded />
      )}
    </Modal>
  );
}
