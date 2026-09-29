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
              ? '对象属性'
              : collection === 'links'
                ? '关系属性'
                : collection === 'actions'
                  ? '动作属性'
                  : '权限条件'
            : '模型概况'}
        </strong>
        {readOnly && <Tag>只读</Tag>}
        {/* Mirrors ONT-IMPL-407: the backend flags actions whose implementation
            node is missing; make the same fact visible where the user lands
            after clicking the diagnostic's 定位 button. */}
        {collection === 'actions' && entry && !record(entry.implementation) && (
          <Tag color="error">未绑定实现</Tag>
        )}
      </div>
      {!entry && (
        <div className="ontology-summary">
          <span>
            <b>{rows(model.objects).length}</b> 对象
          </span>
          <span>
            <b>{rows(model.links).length}</b> 关系
          </span>
          <span>
            <b>
              {rows(model.objects).reduce((count, item) => count + rows(item.properties).length, 0)}
            </b>{' '}
            字段
          </span>
        </div>
      )}
      {entry &&
        collection &&
        !['actions', 'policies'].includes(collection) &&
        missingDefinitionFields(collection, entry, model).length > 0 && (
          <Tag color="warning">
            待完善：{missingDefinitionFields(collection, entry, model).join('、')}
          </Tag>
        )}
      {entry && (
        <label className="ontology-control">
          <span>语义 ID</span>
          <Input
            readOnly
            aria-label="语义 ID"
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
              修改 ID
            </Button>
            <Button
              size="small"
              disabled={readOnly}
              danger
              icon={<Trash2 size={12} />}
              onClick={() => onDialog({ kind: 'delete', targets: [selected!] })}
            >
              删除
            </Button>
          </div>
        </label>
      )}
      {collection !== 'actions' && collection !== 'policies' && (
        <>
          {field('名称', 'displayName')}
          {field('说明', 'description', true)}
        </>
      )}
      {collection === 'links' && entry && (
        <>
          {['from', 'to'].map((key, i) => (
            <label key={key} className="ontology-control">
              <span>{i === 0 ? '起点对象' : '终点对象'}</span>
              <Select
                aria-label={i === 0 ? '起点对象' : '终点对象'}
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
            <span>关系基数</span>
            <Select
              aria-label="关系基数"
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
            编辑属性 · {rows(object.properties).length}
          </Button>
          <Button
            size="small"
            disabled={readOnly}
            icon={<Plus size={13} />}
            onClick={() => onCreate({ kind: 'field', object: index })}
          >
            新增字段
          </Button>
          <Collapse
            key={label(object.id)}
            defaultActiveKey={['actions', 'policies']}
            ghost
            size="small"
            items={[
              {
                key: 'evidence',
                label: '来源与确认',
                children: (
                  <ModelEvidence model={model} collection="objects" id={label(object.id)} />
                ),
              },
              {
                key: 'actions',
                label: `动作 · ${semantics.actions.length}`,
                extra: (
                  <Button
                    size="small"
                    type="text"
                    aria-label="新增动作"
                    disabled={readOnly}
                    icon={<Plus size={13} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      onCreate({ kind: 'action', object: index });
                    }}
                  >
                    新增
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
                    为此对象新增动作
                  </Button>
                ),
              },
              {
                key: 'states',
                label: `状态图 · ${semantics.lifecycles.length}`,
                children: (
                  <>
                    <p className="ontology-muted">状态图仅供查看，本轮不编辑生命周期规则。</p>
                    {semantics.lifecycles.map((lifecycle) => (
                      <Button
                        key={label(lifecycle.id)}
                        block
                        onClick={() => onDialog({ kind: 'lifecycle', entry: lifecycle })}
                      >
                        放大查看 · {label(lifecycle.id)}
                      </Button>
                    ))}
                  </>
                ),
              },
              {
                key: 'policies',
                label: `权限 · ${semantics.policies.length}`,
                extra: (
                  <Button
                    size="small"
                    type="text"
                    aria-label="新增权限"
                    disabled={readOnly}
                    icon={<Plus size={13} />}
                    onClick={(event) => {
                      event.stopPropagation();
                      onCreate({ kind: 'policy', object: index });
                    }}
                  >
                    新增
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
                    为此对象新增权限
                  </Button>
                ),
              },
              {
                key: 'intents',
                label: `候选动作 · ${semantics.intents.length}`,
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
              title="该动作尚未绑定实现（ONT-IMPL-407）：待生成或绑定；模型发布不表示业务可执行"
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
                label: '关联与执行规则',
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
          <p className="ontology-muted">选择对象或关系维护属性；点击对象内的字段直接编辑。</p>
          <Collapse
            ghost
            items={[
              {
                key: 'questions',
                label: `待澄清问题 · ${Array.isArray(model.openQuestions) ? model.openQuestions.length : 0}`,
                children:
                  Array.isArray(model.openQuestions) && model.openQuestions.length
                    ? model.openQuestions.map((question, i) => (
                        <p key={i}>
                          {record(question)
                            ? label(question.question) || label(question.description)
                            : label(question)}
                        </p>
                      ))
                    : '未记录待澄清问题；不代表业务已经确认。',
              },
            ]}
          />
        </>
      )}
      <Button type="link" onClick={onJSON}>
        高级规则 · JSON
      </Button>
    </div>
  );
}
