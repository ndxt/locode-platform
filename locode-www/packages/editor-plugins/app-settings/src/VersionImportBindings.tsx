import { Checkbox, Input, Select, Space, Table, Tag } from 'antd';
import { versionRecord, versionRows, versionString, type VersionRecord } from './version-commands';

const NATIVE_KEYS: Record<string, string[]> = {
  module: ['moduleId'],
  page: ['pageId'],
  api: ['optApiId'],
  flow: ['flowCode'],
  document: ['docId'],
  ontology: ['ontologyId'],
  table: ['tableId'],
  relation: ['relationId'],
  service: ['serviceId'],
  catalog: ['catalogCode'],
  rule: ['ruleId'],
  formula: ['formulaCode'],
  'external-file': ['fileId'],
  role: ['roleCode'],
  'data-scope': ['optScopeCode'],
  i18n: ['applicationId', 'msgKey'],
  'flow-role': ['moduleId', 'roleCode'],
  'flow-organize': ['moduleId', 'roleCode'],
  'flow-stage': ['moduleId', 'stageCode'],
  'flow-variable': ['moduleId', 'varName'],
};
const KIND_NAMES: Record<string, string> = {
  module: '模块',
  page: '页面',
  api: '接口',
  flow: '流程',
  document: '文档',
  ontology: '本体',
  table: '表',
  relation: '表关系',
  service: '数据库服务',
  catalog: '数据字典',
  rule: '校验规则',
  formula: '公式',
  'external-file': '包外文件',
  role: '角色',
  'data-scope': '数据范围',
  i18n: '多语言',
  'flow-role': '流程角色',
  'flow-organize': '流程组织',
  'flow-stage': '流程阶段',
  'flow-variable': '流程变量',
};
export type ImportBindingDraft = {
  target: Record<string, string>;
  exactVersions: Record<string, string>;
  manual?: boolean;
};
export type ImportBindingDrafts = Record<string, ImportBindingDraft>;
type BindingSource = {
  token: string;
  source: { kind: string; portableKey: string };
  name: string;
  nativeKey?: VersionRecord;
  references: VersionRecord[];
  versions: string[];
};

function bindingNativeKeys(row: BindingSource): string[] {
  if (row.source.kind === 'role' && row.nativeKey && Object.hasOwn(row.nativeKey, 'optApiId'))
    return ['roleCode', 'optApiId'];
  return NATIVE_KEYS[row.source.kind]!;
}

function sourceToken(key: VersionRecord) {
  return JSON.stringify([key.kind, key.portableKey]);
}
export function importBindingSources(source: VersionRecord): BindingSource[] {
  const result = new Map<string, BindingSource>();
  const add = (key: VersionRecord, object?: VersionRecord) => {
    const kind = versionString(key.kind);
    const portableKey = versionString(key.portableKey);
    if (!NATIVE_KEYS[kind] || !portableKey) return;
    const token = sourceToken(key);
    if (!result.has(token))
      result.set(token, {
        token,
        source: { kind, portableKey },
        name:
          versionString(versionRows(object?.definitions ?? [])[0]?.path) ||
          KIND_NAMES[kind] ||
          kind,
        ...(object?.sourceKey ? { nativeKey: versionRecord(object.sourceKey) } : {}),
        references: [],
        versions: [],
      });
    return result.get(token)!;
  };
  for (const object of versionRows(source.objects ?? []))
    add(versionRecord(object.objectKey), object);
  for (const reference of versionRows(source.dependencies ?? [])) {
    const row = add(versionRecord(reference.toObjectKey));
    if (!row) continue;
    row.references.push(reference);
    const version = versionString(reference.version);
    if (version && !row.versions.includes(version)) row.versions.push(version);
  }
  return [...result.values()];
}

export function importBindingChoices(source: VersionRecord, drafts: ImportBindingDrafts) {
  return importBindingSources(source).flatMap((row) => {
    const draft = drafts[row.token];
    if (!draft) return [];
    const fields = bindingNativeKeys(row);
    if (
      !fields.every((field) => draft.target[field]?.trim()) ||
      Object.keys(draft.target).some((field) => !fields.includes(field))
    )
      throw new Error(`请为${row.name}选择目标对象或填写完整的明确绑定原键`);
    if (row.versions.some((version) => !draft.exactVersions[version]?.trim()))
      throw new Error(`请为${row.name}填写每个来源版本对应的精确目标版本`);
    return [
      {
        source: row.source,
        target: { ...draft.target },
        ...(row.versions.length
          ? {
              exactVersions: Object.fromEntries(
                row.versions.map((version) => [version, draft.exactVersions[version]!.trim()]),
              ),
            }
          : {}),
      },
    ];
  });
}

export function VersionImportBindings({
  source,
  targets,
  value,
  onChange,
}: {
  source: VersionRecord;
  targets: VersionRecord | undefined;
  value: ImportBindingDrafts;
  onChange: (value: ImportBindingDrafts) => void;
}) {
  const sources = importBindingSources(source);
  const options = versionRows(targets?.resources ?? []);
  const update = (row: BindingSource, draft?: ImportBindingDraft) => {
    const next = { ...value };
    if (draft) next[row.token] = draft;
    else delete next[row.token];
    onChange(next);
  };
  if (!sources.length) return null;
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <p className="version-help">
        选择当前项目可访问的已有对象进行复用。包外资源与文件只保留引用；必需的包外项目对象缺失时，服务端会阻止导入。
      </p>
      <Table
        size="small"
        pagination={{ pageSize: 8 }}
        dataSource={sources}
        rowKey="token"
        columns={[
          {
            title: '来源与引用位置',
            render: (_, row) => (
              <Space orientation="vertical">
                <strong>{row.name}</strong>
                <Tag>{KIND_NAMES[row.source.kind] ?? row.source.kind}</Tag>
                {row.references.map((reference, index) => (
                  <span key={index}>
                    {versionString(reference.referencePath)}
                    {reference.required === true ? '（必需）' : '（可选）'}
                  </span>
                ))}
              </Space>
            ),
          },
          {
            title: '目标绑定',
            render: (_, row) => {
              const draft = value[row.token];
              const fields = bindingNativeKeys(row);
              return (
                <Space orientation="vertical" style={{ width: '100%' }}>
                  {!draft?.manual && (
                    <Select
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      aria-label={`${row.name}目标对象`}
                      style={{ minWidth: 220 }}
                      placeholder={row.source.kind === 'module' ? '创建独立模块' : '按默认规则预检'}
                      value={draft ? JSON.stringify(draft.target) : undefined}
                      options={options
                        .filter((target) => {
                          if (target.kind !== row.source.kind) return false;
                          const key = versionRecord(target.key);
                          return (
                            Object.keys(key).length === fields.length &&
                            fields.every((field) => versionString(key[field]))
                          );
                        })
                        .map((target) => ({
                          label: versionString(target.name),
                          value: JSON.stringify(target.key),
                        }))}
                      onChange={(selected) =>
                        update(
                          row,
                          selected
                            ? {
                                target: JSON.parse(selected) as Record<string, string>,
                                exactVersions: {},
                              }
                            : undefined,
                        )
                      }
                    />
                  )}
                  <details>
                    <summary>高级：明确绑定原键</summary>
                    <Checkbox
                      checked={draft?.manual === true}
                      onChange={(event) =>
                        update(
                          row,
                          event.target.checked
                            ? { target: {}, exactVersions: {}, manual: true }
                            : undefined,
                        )
                      }
                    >
                      明确绑定到其他已有{KIND_NAMES[row.source.kind] ?? row.source.kind}
                    </Checkbox>
                    {draft?.manual && (
                      <>
                        <p className="version-help">
                          填写目标已有对象的原键，由服务端预检核对对象、权限及引用。
                        </p>
                        {fields.map((field) => (
                          <Input
                            key={field}
                            aria-label={`${row.name}目标${field}`}
                            placeholder={`目标 ${field}`}
                            value={draft.target[field] ?? ''}
                            onChange={(event) =>
                              update(row, {
                                ...draft,
                                target: { ...draft.target, [field]: event.target.value },
                                exactVersions: {},
                              })
                            }
                          />
                        ))}
                      </>
                    )}
                  </details>
                  {row.versions.map((version) => (
                    <Input
                      key={version}
                      aria-label={`${row.name}来源版本${version}的目标版本`}
                      addonBefore={`来源版本 ${version}`}
                      placeholder="精确目标版本（服务端核对）"
                      value={draft?.exactVersions[version] ?? ''}
                      onChange={(event) =>
                        update(row, {
                          target: draft?.target ?? {},
                          manual: draft?.manual === true,
                          exactVersions: { ...draft?.exactVersions, [version]: event.target.value },
                        })
                      }
                    />
                  ))}
                  {row.versions.length > 0 && (
                    <span className="version-help">
                      须先明确目标对象，逐项绑定版本；不自动选择最新版本。
                    </span>
                  )}
                </Space>
              );
            },
          },
        ]}
      />
    </Space>
  );
}
