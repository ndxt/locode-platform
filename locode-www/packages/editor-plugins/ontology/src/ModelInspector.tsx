import { useCurrentLocale } from '@shenbi/i18n/core';
import { ontologyText } from './i18n';
import React from 'react';
import { Alert, Button, Collapse, Input, Select, Tag } from 'antd';
import { Database, TableProperties, Plus, Trash2, Pencil } from 'lucide-react';
import {
  cardinalities,
  cardinalityNames,
  label,
  objectSemantics,
  record,
  rows,
  type ModelEntry,
} from './model-graph';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { CreationRequest } from './model-creation';
import { missingDefinitionFields } from './model-creation';
import { patchEntry } from './model-edit';
import { ModelEvidence, ActionDetails, PolicyDetails } from './SemanticDetails';
import { SemanticRuleForm } from './SemanticRuleForm';
import { FreeInput, FreeTextArea } from './free-text';
import type { ModelDialog } from './ModelDialogs';

export interface ModelInspectorProps {
  model: ModelEntry;
  selected: string | undefined;
  readOnly: boolean;
  onChange: (value: object) => void;
  onCreate: (request: CreationRequest) => void;
  commands?: PluginContext['commands'] | undefined;
  onEditFields: (object: number) => void;
  onDialog: (dialog: ModelDialog) => void;
  onReveal: (target: string) => void;
  onJSON: () => void;
  beginEdit: () => void;
  commitEdit: () => void;
}
export function ModelInspector({
  model,
  selected,
  readOnly,
  onChange,
  onCreate,
  commands,
  onEditFields,
  onDialog,
  onReveal,
  onJSON,
  beginEdit,
  commitEdit,
}: ModelInspectorProps) {
  useCurrentLocale();
  const [collection, rawIndex] = (selected ?? '').split(':');
  const index = Number(rawIndex);
  const entry = collection ? rows(model[collection])[index] : undefined;
  const object = collection === 'objects' ? entry : undefined;
  const semantics = object ? objectSemantics(model, label(object.id)) : undefined;
  const update = (patch: ModelEntry) => {
    if (!readOnly)
      onChange(entry && selected ? patchEntry(model, selected, patch) : { ...model, ...patch });
  };
  // Uncontrolled inputs (free-text.tsx): this panel is rendered by the host
  // tree via store.setInspector, so controlled values would abort Chinese IME.
  const field = (name: string, key: string, multiline = false) => (
    <label className="ontology-control" key={key}>
      <span>{name}</span>
      {multiline ? (
        <FreeTextArea
          aria-label={name}
          autoSize={{ minRows: 2, maxRows: 6 }}
          disabled={readOnly}
          value={label((entry ?? model)[key])}
          onChange={(value) => update({ [key]: value })}
        />
      ) : (
        <FreeInput
          aria-label={name}
          data-primary-input={key === 'displayName' ? true : undefined}
          disabled={readOnly}
          value={label((entry ?? model)[key])}
          onChange={(value) => update({ [key]: value })}
        />
      )}
    </label>
  );
  return (
    <div
      className="ontology-inspector ontology-ui"
      onInputCapture={(event) => {
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
          beginEdit();
      }}
      onFocusCapture={(event) => {
        if (event.target.matches('input, textarea')) beginEdit();
      }}
      onBlurCapture={(event) => {
        if (event.target.matches('input, textarea')) commitEdit();
      }}
    >
      <div className="ontology-inspector__heading">
        <Database size={16} />
        <strong>
          {entry
            ? collection === 'objects'
              ? ontologyText('modelInspector.ModelInspector.objectProperties')
              : collection === 'links'
                ? ontologyText('modelInspector.ModelInspector.relationProperties')
                : collection === 'actions'
                  ? ontologyText('modelInspector.ModelInspector.actionProperties')
                  : ontologyText('modelInspector.ModelInspector.permissionConditions')
            : ontologyText('modelInspector.ModelInspector.modelOverview')}
        </strong>
        {readOnly && <Tag>{ontologyText('modelInspector.ModelInspector.readOnly')}</Tag>}
        {/* Mirrors ONT-IMPL-407: the backend flags actions whose implementation
            node is missing; make the same fact visible where the user lands
            after clicking the diagnostic's 定位 button. */}
        {collection === 'actions' && entry && !record(entry.implementation) && (
          <Tag color="error">
            {ontologyText('modelInspector.ModelInspector.implementationUnbound')}
          </Tag>
        )}
      </div>
      {!entry && (
        <div className="ontology-summary">
          <span>
            <b>{rows(model.objects).length}</b>{' '}
            {ontologyText('modelInspector.ModelInspector.object')}
          </span>
          <span>
            <b>{rows(model.links).length}</b>{' '}
            {ontologyText('modelInspector.ModelInspector.relation')}
          </span>
          <span>
            <b>
              {rows(model.objects).reduce((count, item) => count + rows(item.properties).length, 0)}
            </b>{' '}
            {ontologyText('modelInspector.ModelInspector.field')}
          </span>
        </div>
      )}
      {entry &&
        collection &&
        !['actions', 'policies'].includes(collection) &&
        missingDefinitionFields(collection, entry, model).length > 0 && (
          <Tag color="warning">
            {ontologyText('modelInspector.ModelInspector.incomplete')}
            {missingDefinitionFields(collection, entry, model).join('、')}
          </Tag>
        )}
      {entry && (
        <label className="ontology-control">
          <span>{ontologyText('modelInspector.ModelInspector.semanticId')}</span>
          <Input
            readOnly
            aria-label={ontologyText('modelInspector.ModelInspector.aria-label.semanticId')}
            value={label(entry.id)}
            data-primary-input={collection === 'policies' ? true : undefined}
          />
          <div className="ontology-inline-actions">
            <Button
              size="small"
              disabled={readOnly}
              icon={<Pencil size={12} />}
              onClick={() => onDialog({ kind: 'rename', target: selected! })}
            >
              {ontologyText('modelInspector.ModelInspector.changeId')}
            </Button>
            <Button
              size="small"
              disabled={readOnly}
              danger
              icon={<Trash2 size={12} />}
              onClick={() => onDialog({ kind: 'delete', targets: [selected!] })}
            >
              {ontologyText('delete')}
            </Button>
          </div>
        </label>
      )}
      {collection !== 'actions' && collection !== 'policies' && (
        <>
          {field(ontologyText('modelInspector.ModelInspector.name'), 'displayName')}
          {field(ontologyText('modelInspector.ModelInspector.description'), 'description', true)}
        </>
      )}
      {collection === 'links' && entry && (
        <>
          {['from', 'to'].map((key, i) => (
            <label key={key} className="ontology-control">
              <span>
                {i === 0
                  ? ontologyText('modelInspector.ModelInspector.sourceObject')
                  : ontologyText('modelInspector.ModelInspector.targetObject')}
              </span>
              <Select
                aria-label={
                  i === 0
                    ? ontologyText('modelInspector.ModelInspector.aria-label.sourceObject')
                    : ontologyText('modelInspector.ModelInspector.aria-label.targetObject')
                }
                disabled={readOnly}
                value={label(entry[key])}
                options={rows(model.objects).map((item) => ({
                  value: label(item.id),
                  label: `${label(item.displayName) || label(item.id)} (${label(item.id)})`,
                }))}
                onChange={(value) => update({ [key]: value })}
              />
            </label>
          ))}
          <label className="ontology-control">
            <span>{ontologyText('modelInspector.ModelInspector.relationCardinality')}</span>
            <Select
              aria-label={ontologyText(
                'modelInspector.ModelInspector.aria-label.relationCardinality',
              )}
              disabled={readOnly}
              value={label(entry.cardinality)}
              options={cardinalities.map((value) => ({ value, label: cardinalityNames[value] }))}
              onChange={(value) => update({ cardinality: value })}
            />
          </label>
        </>
      )}
      {object && semantics && (
        <>
          <Button block icon={<TableProperties size={14} />} onClick={() => onEditFields(index)}>
            {ontologyText('modelInspector.ModelInspector.editProperties')}
            {rows(object.properties).length}
          </Button>
          <Button
            size="small"
            disabled={readOnly}
            icon={<Plus size={13} />}
            onClick={() => onCreate({ kind: 'field', object: index })}
          >
            {ontologyText('modelInspector.ModelInspector.addField')}
          </Button>
          <Collapse
            key={label(object.id)}
            defaultActiveKey={['actions', 'policies']}
            ghost
            size="small"
            items={[
              {
                key: 'evidence',
                get label() {
                  return ontologyText(
                    'modelInspector.ModelInspector.items.label.originAndVerification',
                  );
                },
                children: (
                  <ModelEvidence model={model} collection="objects" id={label(object.id)} />
                ),
              },
              {
                key: 'actions',
                label: ontologyText('inspector.actionsCount', { count: semantics.actions.length }),
                extra: (
                  <Button
                    size="small"
                    type="text"
                    aria-label={ontologyText(
                      'modelInspector.ModelInspector.items.extra.aria-label.addAction',
                    )}
                    disabled={readOnly}
                    icon={<Plus size={13} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      onCreate({ kind: 'action', object: index });
                    }}
                  >
                    {ontologyText('modelInspector.ModelInspector.items.extra.add')}
                  </Button>
                ),
                children: semantics.actions.length ? (
                  semantics.actions.map((action) => (
                    <Button
                      type="text"
                      block
                      key={label(action.id)}
                      onClick={() => onReveal(`actions:${rows(model.actions).indexOf(action)}`)}
                    >
                      {label(action.displayName) || label(action.id)}
                    </Button>
                  ))
                ) : (
                  <Button
                    size="small"
                    disabled={readOnly}
                    onClick={() => onCreate({ kind: 'action', object: index })}
                  >
                    {ontologyText(
                      'modelInspector.ModelInspector.items.children.addAnActionToThisObject',
                    )}
                  </Button>
                ),
              },
              {
                key: 'states',
                label: ontologyText('inspector.lifecyclesCount', {
                  count: semantics.lifecycles.length,
                }),
                children: (
                  <>
                    <p className="ontology-muted">
                      {ontologyText(
                        'modelInspector.ModelInspector.items.children.theStateGraphIsForViewingLifecycleRules',
                      )}
                    </p>
                    {semantics.lifecycles.map((lifecycle) => (
                      <Button
                        key={label(lifecycle.id)}
                        block
                        onClick={() => onDialog({ kind: 'lifecycle', entry: lifecycle })}
                      >
                        {ontologyText('modelInspector.ModelInspector.items.children.expandedView')}
                        {label(lifecycle.id)}
                      </Button>
                    ))}
                  </>
                ),
              },
              {
                key: 'policies',
                label: ontologyText('inspector.policiesCount', {
                  count: semantics.policies.length,
                }),
                extra: (
                  <Button
                    size="small"
                    type="text"
                    aria-label={ontologyText(
                      'modelInspector.ModelInspector.items.extra.aria-label.addPermission',
                    )}
                    disabled={readOnly}
                    icon={<Plus size={13} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      onCreate({ kind: 'policy', object: index });
                    }}
                  >
                    {ontologyText('modelInspector.ModelInspector.items.extra.add')}
                  </Button>
                ),
                children: semantics.policies.length ? (
                  semantics.policies.map((policy) => (
                    <Button
                      type="text"
                      block
                      key={label(policy.id)}
                      onClick={() => onReveal(`policies:${rows(model.policies).indexOf(policy)}`)}
                    >
                      {label(policy.displayName) || label(policy.id)}
                    </Button>
                  ))
                ) : (
                  <Button
                    size="small"
                    disabled={readOnly}
                    onClick={() => onCreate({ kind: 'policy', object: index })}
                  >
                    {ontologyText(
                      'modelInspector.ModelInspector.items.children.addAPermissionToThisObject',
                    )}
                  </Button>
                ),
              },
              {
                key: 'intents',
                label: ontologyText('inspector.intentsCount', { count: semantics.intents.length }),
                children: semantics.intents.map((intent, i) => (
                  <p key={i}>
                    {label(intent.displayName) || label(intent.id)}：{label(intent.description)}
                  </p>
                )),
              },
            ]}
          />
        </>
      )}
      {(collection === 'actions' || collection === 'policies') && entry && (
        <>
          {collection === 'actions' && !record(entry.implementation) && (
            <Alert
              type="warning"
              showIcon
              title={ontologyText(
                'modelInspector.ModelInspector.title.thisActionHasNoImplementationBindingOntImpl',
              )}
            />
          )}
          <SemanticRuleForm
            commands={commands}
            model={model}
            collection={collection}
            index={index}
            readOnly={readOnly}
            onChange={onChange}
          />
          <Collapse
            ghost
            items={[
              {
                key: 'details',
                get label() {
                  return ontologyText(
                    'modelInspector.ModelInspector.items.label.linksAndExecutionRules',
                  );
                },
                children:
                  collection === 'actions' ? (
                    <ActionDetails model={model} action={entry} />
                  ) : (
                    <PolicyDetails policy={entry} />
                  ),
              },
            ]}
          />
        </>
      )}
      {!entry && (
        <>
          <p className="ontology-muted">
            {ontologyText('modelInspector.ModelInspector.selectAnObjectOrRelationToEditProperties')}
          </p>
          <Collapse
            ghost
            items={[
              {
                key: 'questions',
                label: ontologyText('inspector.questionsCount', {
                  count: Array.isArray(model.openQuestions) ? model.openQuestions.length : 0,
                }),
                children:
                  Array.isArray(model.openQuestions) && model.openQuestions.length
                    ? model.openQuestions.map((question, i) => (
                        <p key={i}>
                          {record(question)
                            ? label(question.question) || label(question.description)
                            : label(question)}
                        </p>
                      ))
                    : ontologyText(
                        'modelInspector.ModelInspector.items.children.noClarificationQuestionsWereRecordedThisDoesNot',
                      ),
              },
            ]}
          />
        </>
      )}
      <Button type="link" onClick={onJSON}>
        {ontologyText('modelInspector.ModelInspector.advancedRulesJson')}
      </Button>
    </div>
  );
}
