import React, { useEffect, useRef, useState } from 'react';

type RecordValue = Record<string, unknown>;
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
const cardinalities = ['one-to-one', 'one-to-many', 'many-to-one', 'many-to-many'];
const inputClass = 'rounded border bg-transparent px-2 py-1 min-w-0';
const isRecord = (value: unknown): value is RecordValue =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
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
  const [error, setError] = useState('');
  return (
    <form
      className="flex flex-wrap gap-2 items-center"
      aria-label={`新增${label}`}
      onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const id = String(data.get('id') ?? '').trim();
        const name = String(data.get('name') ?? '').trim();
        if (!/^[a-z][a-zA-Z0-9._-]*$/.test(id) || !name) {
          setError('请填写有效语义 ID 和名称');
          return;
        }
        if (ids.includes(id)) {
          setError('语义 ID 已存在');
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
        aria-label={`新${label} ID`}
        placeholder="语义 ID"
        required
      />
      <input
        className={inputClass}
        name="name"
        aria-label={`新${label}名称`}
        placeholder="名称"
        required
      />
      <button type="submit">新增{label}</button>
      {error && <span role="alert">{error}</span>}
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
      <div role="alert">当前文档不满足模型表单的基本结构，请切换 JSON 修正；原始内容已保留。</div>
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
        维护业务含义与生成规则。已有 ID 保持稳定；语义 ID 改名、删除元素及高级规则请使用
        JSON，并完成后续校验。保存不代表批准或发布。
      </p>
      <TextField
        label="模型名称"
        value={value.displayName}
        onChange={(displayName) => onChange({ ...value, displayName })}
      />
      <section aria-label="业务对象" className="space-y-3">
        <h2>业务对象</h2>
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
                label="对象名称"
                value={item.displayName}
                onChange={(displayName) => update('objects', index, { ...item, displayName })}
              />
              <TextField
                label="对象说明"
                value={item.description}
                onChange={(description) => update('objects', index, { ...item, description })}
              />
              {!keys.length && (
                <p role="status">请选择标识对象的主键属性；草稿尚不具备完整定义。</p>
              )}
              {properties.map((property, propertyIndex) => (
                <fieldset
                  key={`${propertyIndex}:${property.id}`}
                  className="border rounded p-2 grid grid-cols-2 gap-2"
                  aria-label={`属性 ${String(property.id)}`}
                  tabIndex={-1}
                  data-ontology-target={`objects:${index}:properties:${propertyIndex}`}
                >
                  <legend>
                    {String(property.displayName ?? property.id)} · {String(property.id)}
                  </legend>
                  <TextField
                    label="属性名称"
                    value={property.displayName}
                    onChange={(displayName) =>
                      patchProperty(propertyIndex, { ...property, displayName })
                    }
                  />
                  <TextField
                    label="属性说明"
                    value={property.description}
                    onChange={(description) =>
                      patchProperty(propertyIndex, { ...property, description })
                    }
                  />
                  <label>
                    类型
                    <select
                      className={inputClass}
                      value={String(property.type ?? '')}
                      onChange={(event) =>
                        patchProperty(propertyIndex, { ...property, type: event.target.value })
                      }
                    >
                      <option value="" disabled>
                        请选择类型
                      </option>
                      {propertyTypes.map((type) => (
                        <option key={type}>{type}</option>
                      ))}
                    </select>
                  </label>
                  <TextField
                    label="单位"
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
                      小数位数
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
                      <p role="alert">小数位数与当前类型不一致，请修正；原规则未自动删除。</p>
                    )}
                  {property.type === 'enum' && (
                    <TextField
                      label="枚举引用"
                      value={property.enumRef}
                      onChange={(enumRef) => patchProperty(propertyIndex, { ...property, enumRef })}
                    />
                  )}
                  <label>
                    敏感级别
                    <select
                      className={inputClass}
                      value={String(property.sensitive ?? 'none')}
                      onChange={(event) =>
                        patchProperty(propertyIndex, { ...property, sensitive: event.target.value })
                      }
                    >
                      <option value="none">普通</option>
                      <option value="mask">脱敏</option>
                      <option value="hide">隐藏</option>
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
                    必填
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
                    主键属性
                  </label>
                </fieldset>
              ))}
              <NewEntry
                label="属性"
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
          label="对象"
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
      <section aria-label="对象关系" className="space-y-3">
        <h2>对象关系</h2>
        {links.map((link, index) => (
          <fieldset
            key={`${index}:${link.id}`}
            className="border rounded p-3 grid grid-cols-2 gap-2"
            aria-label={`关系 ${String(link.id)}`}
            tabIndex={-1}
            data-ontology-target={`links:${index}`}
          >
            <legend>
              {String(link.displayName ?? link.id)} · {String(link.id)}
            </legend>
            <TextField
              label="关系名称"
              value={link.displayName}
              onChange={(displayName) => update('links', index, { ...link, displayName })}
            />
            <TextField
              label="关系说明"
              value={link.description}
              onChange={(description) => update('links', index, { ...link, description })}
            />
            {(['from', 'to'] as const).map((endpoint) => (
              <label key={endpoint}>
                {endpoint === 'from' ? '起始对象' : '目标对象'}
                <select
                  className={inputClass}
                  value={String(link[endpoint] ?? '')}
                  onChange={(event) =>
                    update('links', index, { ...link, [endpoint]: event.target.value })
                  }
                >
                  <option value="">请选择对象</option>
                  {link[endpoint] && !objects.some((item) => item.id === link[endpoint]) ? (
                    <option value={String(link[endpoint])}>未解析：{String(link[endpoint])}</option>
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
              关系基数
              <select
                className={inputClass}
                value={String(link.cardinality ?? '')}
                onChange={(event) =>
                  update('links', index, { ...link, cardinality: event.target.value })
                }
              >
                <option value="">请选择基数</option>
                {cardinalities.map((cardinality) => (
                  <option key={cardinality}>{cardinality}</option>
                ))}
              </select>
            </label>
          </fieldset>
        ))}
        <NewEntry
          label="关系"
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
