import { Button, Input, Select } from 'antd';
import { useState, type FormEvent } from 'react';
import { CustomerFields, customerContextFrom } from './customer-fields';
import { FacetTagSelect } from './facet-tag-select';
import { Alert, randomId, useHost, useQuery, useWrite } from './shared';
import type { Dim, Entry, Facets, PublicRecord, Tag } from './types';

const tagLabels = { industry: '行业标签', business: '业务标签' } as const;
const dimensions = Object.keys(tagLabels) as Dim[];

export function EntryClassificationEditor({
  record,
  onCancel,
}: {
  record: PublicRecord;
  onCancel(): void;
}) {
  const host = useHost();
  const facets = useQuery('classification-facets', (signal) =>
    host.request<Facets>('facets', {}, signal),
  );
  const operation = useWrite();
  const [tags, setTags] = useState<Entry['tags']>(record.entry.tags);
  const [added, setAdded] = useState<Tag[]>([]);
  const [dimension, setDimension] = useState<Dim>('business');
  const [label, setLabel] = useState('');

  function tagOptions(dim: Dim) {
    const options = new Map(facets?.data?.[dim].map(({ value, label }) => [value, label]));
    for (const id of record.entry.tags[dim]) {
      if (!options.has(id)) {
        options.set(
          id,
          record.tagDefinitions?.find((tag) => tag.dimension === dim && tag.tagId === id)?.label ??
            id,
        );
      }
    }
    for (const tag of added) {
      if (tag.dimension === dim) options.set(tag.tagId, tag.label);
    }
    return Array.from(options, ([value, label]) => ({ value, label }));
  }

  function addTag() {
    const name = label.trim();
    if (!name) return;
    const normalized = name.toLowerCase();
    const existing = tagOptions(dimension).find(
      ({ value, label }) =>
        value.toLowerCase() === normalized || label.toLowerCase() === normalized,
    );
    const tagId = existing?.value ?? 'tag-' + randomId();
    if (!existing)
      setAdded((current) => [...current, { dimension, tagId, label: name, aliases: [] }]);
    setTags((current) => ({
      ...current,
      [dimension]: [...new Set([...current[dimension], tagId])],
    }));
    setLabel('');
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dimensions.some((dim) => !tags[dim].length)) {
      operation.setError('请选择至少一个行业标签和一个业务标签。');
      return;
    }
    const form = new FormData(event.currentTarget);
    const context = customerContextFrom(form);
    const sourceRegion = String(form.get('sourceRegion') ?? '').trim();
    const tagDefinitions = added.filter(({ dimension, tagId }) => tags[dimension].includes(tagId));
    void operation.write<{ ref: string }>(
      'entry_metadata_publish',
      {
        ref: record.ref,
        expectedHash: record.contentHash,
        tags,
        customerContext: context ?? null,
        sourceRegion: sourceRegion || null,
        ...(tagDefinitions.length ? { tagDefinitions } : {}),
      },
      () => window.location.reload(),
    );
  }

  return (
    <section
      className="panel section classification-editor"
      aria-labelledby="edit-entry-classification"
    >
      <h2 id="edit-entry-classification">编辑分类信息</h2>
      <p>保存后会发布新版本。</p>
      <form className="specialty-editor-form" onSubmit={save}>
        <div className="form-grid">
          {dimensions.map((dim) => (
            <FacetTagSelect
              key={dim}
              name={dim}
              label={tagLabels[dim]}
              size="middle"
              value={tags[dim]}
              items={tagOptions(dim)}
              loading={!facets}
              onChange={(value) => setTags((current) => ({ ...current, [dim]: value }))}
            />
          ))}
        </div>
        <details>
          <summary>新增标签</summary>
          <div className="form-grid">
            <label>
              标签分类
              <Select<Dim>
                aria-label="标签分类"
                value={dimension}
                onChange={setDimension}
                options={dimensions.map((value) => ({ value, label: tagLabels[value] }))}
              />
            </label>
            <label>
              标签名称
              <Input
                value={label}
                onChange={(event) => setLabel(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    if (!operation.busy) addTag();
                  }
                }}
              />
            </label>
          </div>
          <Button disabled={!label.trim() || operation.busy} onClick={addTag}>
            添加标签
          </Button>
        </details>
        <label>
          来源地区
          <Input
            name="sourceRegion"
            defaultValue={record.entry.sourceRegion}
            placeholder="如 江苏省/南京市"
            maxLength={161}
          />
        </label>
        <CustomerFields initial={record.entry.customerContext} />
        <div className="actions">
          <Button
            type="primary"
            htmlType="submit"
            disabled={operation.busy}
            loading={operation.busy}
          >
            保存并发布
          </Button>
          <Button autoInsertSpace={false} disabled={operation.busy} onClick={onCancel}>
            取消
          </Button>
        </div>
        {operation.error && <Alert>{operation.error}</Alert>}
      </form>
    </section>
  );
}
