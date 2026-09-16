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
  rename: '修改语义 ID',
  object: '新增对象',
  property: '新增属性',
  relation: '新增关系',
  'property-config': '字段配置',
  paste: '粘贴定义核对',
  delete: '删除定义',
  'delete-property': '删除属性',
  lifecycle: '状态图 · 放大查看',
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
  const [error, setError] = useState('');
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
  const [sourceError, setSourceError] = useState('');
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
        if (active) setSourceError(cause instanceof Error ? cause.message : '无法读取完整引用范围');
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
      if (fingerprint() !== originalTarget) throw new Error('目标定义已变化，请关闭弹框后重新核对');
      if (guarded && loadSources) {
        const fresh = await loadSources();
        if (!mounted.current) return;
        if (latestStamp.current !== modelStamp)
          throw new Error('核对期间正文已变化，请重新打开操作');
        const currentHits = collectHits(fresh);
        setSources(fresh);
        if (currentHits.some(blocks)) throw new Error('仍存在引用或待核对文本，请先处理命中路径');
        if (dialog.kind === 'rename') {
          const collection = dialog.target.split(':')[0]!;
          if (
            fresh.some(
              (source) =>
                source.fileId !== fileId &&
                rows(source.definition[collection]).some((entry) => entry.id === draft.id),
            )
          )
            throw new Error('同模块其他文件中已存在此 ID');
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
          throw new Error('粘贴 ID 与模块其他文件冲突');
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
          if (!label(draft.displayName).trim()) throw new Error('请填写字段名称');
          if (propertyPrecisionError(draft)) throw new Error(propertyPrecisionError(draft));
          if (
            draft.scale !== undefined &&
            (!Number.isInteger(draft.scale) ||
              Number(draft.scale) < 0 ||
              Number(draft.scale) > 18 ||
              (draft.type === 'integer' && draft.scale !== 0))
          )
            throw new Error('精度须为 0–18 的整数，integer 只能为 0');
          const entry = draft;
          next = patchEntry(model, `objects:${dialog.object}:properties:${dialog.property}`, entry);
          break;
        }
        case 'paste': {
          if (!acknowledged) throw new Error('请核对 ID、关系端点及扩展原文');
          if (
            objects.some((entry) => !isSemanticId(entry.id) || !label(entry.displayName).trim()) ||
            links.some((entry) => !label(entry.displayName).trim())
          )
            throw new Error('请填写有效的新 ID 与名称');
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
      setError(cause instanceof Error ? cause.message : '操作失败');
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
      okText={deleting ? '确认删除' : '确认'}
      cancelText="取消"
      keyboard
      maskClosable={false}
      focusTriggerAfterClose
      destroyOnHidden
      cancelButtonProps={{ 'aria-label': '取消' }}
      okButtonProps={{
        'aria-label': deleting ? '确认删除' : '确认',
        disabled: readOnly || sourceLoading || Boolean(sourceError) || hits.some(blocks),
        danger: deleting,
      }}
      {...(graphOnly ? { footer: <Button onClick={onClose}>关闭</Button> } : {})}
    >
      {sourceLoading && <p role="status">正在核对模块文件及引用…</p>}
      {sourceError && (
        <Alert
          type="error"
          title={sourceError}
          action={
            <Button size="small" onClick={() => setSourceRetry((n) => n + 1)}>
              重试引用核对
            </Button>
          }
        />
      )}
      {dialog.kind === 'rename' && (
        <>
          {input('新 ID', 'id')}
          <p>明确的当前文件引用随 ID 一起更新；跨文件引用和文本命中须先处理。</p>
        </>
      )}
      {error && <Alert type="error" showIcon title={error} />}
      {'object' in dialog && (
        <p className="ontology-muted">
          所属对象：{label(rows(model.objects)[dialog.object]?.displayName)}（
          {label(rows(model.objects)[dialog.object]?.id)}）
        </p>
      )}
      {['object', 'property', 'relation', 'property-config'].includes(dialog.kind) && (
        <>
          {input('ID', 'id', dialog.kind === 'property-config')}
          {input('名称', 'displayName')}
          <label className="ontology-control">
            <span>说明</span>
            <Input.TextArea
              aria-label="说明"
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
          <div className="ontology-muted">方向：起点 → 终点；确认后才创建关系。</div>
          {['from', 'to'].map((key, index) => (
            <label className="ontology-control" key={key}>
              <span>{index === 0 ? '起点对象' : '终点对象'}</span>
              <Select
                aria-label={index === 0 ? '起点对象' : '终点对象'}
                value={label(draft[key])}
                options={endpointOptions}
                onChange={(value) => patch(key, value)}
              />
            </label>
          ))}
          <label className="ontology-control">
            <span>关系基数</span>
            <Select
              aria-label="关系基数"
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
            <span>类型</span>
            <Select
              aria-label="类型"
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
            必填
          </Checkbox>
          {input('单位', 'unit')}
          <label className="ontology-control">
            <span>小数精度</span>
            <InputNumber
              aria-label="小数精度"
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
          {input('枚举引用', 'enumRef')}
          <label className="ontology-control">
            <span>敏感信息</span>
            <Select
              aria-label="敏感信息"
              disabled={readOnly}
              value={label(draft.sensitive) || 'none'}
              options={['none', 'mask', 'hide'].map((value) => ({
                value,
                label: value === 'none' ? '普通' : value === 'mask' ? '脱敏' : '隐藏',
              }))}
              onChange={(value) => patch('sensitive', value)}
            />
          </label>
          <Collapse
            ghost
            items={[
              {
                key: 'raw',
                label: '查看字段原文（其他配置保留）',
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
            title="核对新 ID 与关系映射"
            description="复制对象、关系及显式选中的动作和权限。对象复制不隐式附带动作或权限；已知引用按映射更新，未知扩展保持原文。"
          />
          {objects.map((entry, index) => (
            <div className="ontology-paste-row" key={index}>
              <span>对象 {label(rows(dialog.fragment.objects)[index]?.id)}</span>
              <Input
                aria-label={`对象 ${index + 1} 新 ID`}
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
                aria-label={`对象 ${index + 1} 名称`}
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
              <strong>关系 {label(rows(dialog.fragment.links)[index]?.id)}</strong>
              <div className="ontology-paste-row">
                <Input
                  aria-label={`关系 ${index + 1} 新 ID`}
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
                  aria-label={`关系 ${index + 1} 名称`}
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
                  <span>{endpoint === 'from' ? '起点 →' : '→ 终点'}</span>
                  <Select
                    aria-label={`关系 ${index + 1} ${endpoint}`}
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
              { key: 'actions', name: '动作', entries: actions, set: setActions },
              { key: 'policies', name: '权限', entries: policies, set: setPolicies },
            ] as const
          ).map((group) =>
            group.entries.map((entry, index) => (
              <div className="ontology-paste-link" key={`${group.key}:${index}`}>
                <strong>
                  {group.name} {label(rows(dialog.fragment[group.key])[index]?.id)}
                </strong>
                <label className="ontology-control">
                  <span>新 ID</span>
                  <Input
                    aria-label={`${group.name} ${index + 1} 新 ID`}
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
                    <span>名称</span>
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
                  <span>所属对象</span>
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
                label: '核对原文及未知扩展',
                children: <pre>{JSON.stringify(dialog.fragment, null, 2)}</pre>,
              },
              {
                key: 'result',
                label: '查看映射后的定义',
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
            已核对新 ID、关系端点和扩展原文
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
              将删除 {dialog.kind === 'delete' ? dialog.targets.length : 1}{' '}
              个选中定义。不会自动级联删除其他关系或规则。
            </p>
          )}
          {hits.length > 0 && (
            <Alert
              type="warning"
              showIcon
              title={`存在 ${hits.length} 处引用或文本命中${dialog.kind === 'rename' ? '；明确的当前文件引用将一起更新' : '，请先处理'}`}
            />
          )}
          <ul className="ontology-reference-list">
            {hits.map((hit, i) => (
              <li key={i}>
                <strong>{hit.kind === 'reference' ? '明确引用' : '文本命中 · 需人工核对'}</strong>
                <code>
                  {hit.fileName ? `${hit.fileName} · ` : ''}
                  {hit.path}
                </code>
                <pre>{hit.value}</pre>
                <Button
                  aria-label="定位"
                  size="small"
                  onClick={() => {
                    onClose();
                    if (hit.fileId) onRevealExternal?.(hit.fileId, hit.target);
                    else onReveal(hit.target ?? 'json');
                  }}
                >
                  定位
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
