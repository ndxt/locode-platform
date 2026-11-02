import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { Checkbox, Input, Select, Space, Table, Tag } from 'antd';
import {
  versionDefinitionPath,
  versionRecord,
  versionRows,
  versionString,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';
import { selectedVersionObjectTokens } from './VersionSelection';
import { VersionImportDetails } from './VersionImportDetails';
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
  get module() {
    return i18n.t('kinds.module', { ns: 'pluginAppSettings' });
  },
  get page() {
    return i18n.t('kinds.page', { ns: 'pluginAppSettings' });
  },
  get api() {
    return i18n.t('kinds.api', { ns: 'pluginAppSettings' });
  },
  get flow() {
    return i18n.t('kinds.flow', { ns: 'pluginAppSettings' });
  },
  get document() {
    return i18n.t('kinds.document', { ns: 'pluginAppSettings' });
  },
  get ontology() {
    return i18n.t('kinds.ontology', { ns: 'pluginAppSettings' });
  },
  get table() {
    return i18n.t('kinds.table', { ns: 'pluginAppSettings' });
  },
  get relation() {
    return i18n.t('kinds.relation', { ns: 'pluginAppSettings' });
  },
  get service() {
    return i18n.t('kinds.service', { ns: 'pluginAppSettings' });
  },
  get catalog() {
    return i18n.t('kinds.catalog', { ns: 'pluginAppSettings' });
  },
  get rule() {
    return i18n.t('kinds.rule', { ns: 'pluginAppSettings' });
  },
  get formula() {
    return i18n.t('kinds.formula', { ns: 'pluginAppSettings' });
  },
  get 'external-file'() {
    return i18n.t('kinds.externalFile', { ns: 'pluginAppSettings' });
  },
  get role() {
    return i18n.t('kinds.role', { ns: 'pluginAppSettings' });
  },
  get 'data-scope'() {
    return i18n.t('kinds.dataScope', { ns: 'pluginAppSettings' });
  },
  get i18n() {
    return i18n.t('kinds.i18n', { ns: 'pluginAppSettings' });
  },
  get 'flow-role'() {
    return i18n.t('kinds.flowRole', { ns: 'pluginAppSettings' });
  },
  get 'flow-organize'() {
    return i18n.t('kinds.flowOrganize', { ns: 'pluginAppSettings' });
  },
  get 'flow-stage'() {
    return i18n.t('kinds.flowStage', { ns: 'pluginAppSettings' });
  },
  get 'flow-variable'() {
    return i18n.t('kinds.flowVariable', { ns: 'pluginAppSettings' });
  },
};
export type ImportBindingDraft = {
  target: Record<string, string>;
  manual?: boolean;
};
export type ImportBindingDrafts = Record<string, ImportBindingDraft>;
type BindingSource = {
  token: string;
  source: {
    kind: string;
    portableKey: string;
  };
  name: string;
  nativeKey?: VersionRecord;
  serviceType?: string;
  references: VersionRecord[];
};
function BindingReferences({ references }: { references: VersionRecord[] }) {
  if (!references.length) return null;
  const requiredCount = references.filter((reference) => reference.required === true).length;
  return (
    <VersionImportDetails
      title={
        <>
          {i18n.t('bindings.referenceLocations', {
            ns: 'pluginAppSettings',
            count: references.length,
          })}
          <span style={{ marginInlineStart: 8, color: 'var(--ant-color-text-secondary)' }}>
            {i18n.t('bindings.requiredReferenceCount', {
              ns: 'pluginAppSettings',
              count: requiredCount,
            })}
          </span>
        </>
      }
    >
      <BindingReferenceList references={references} />
    </VersionImportDetails>
  );
}
function BindingReferenceList({ references }: { references: VersionRecord[] }) {
  return (
    <>
      {references.map((reference, index) => (
        <div key={index} style={{ overflowWrap: 'anywhere', marginTop: 4 }}>
          {versionString(reference.referencePath)}
          {reference.required === true
            ? i18n.t('bindings.required', { ns: 'pluginAppSettings' })
            : i18n.t('bindings.optional', { ns: 'pluginAppSettings' })}
        </div>
      ))}
    </>
  );
}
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
          versionString(object?.serviceName) ||
          versionDefinitionPath(object) ||
          `${KIND_NAMES[kind] || kind} / ${portableKey}`,
        ...(object?.sourceKey ? { nativeKey: versionRecord(object.sourceKey) } : {}),
        ...(object?.serviceType ? { serviceType: versionString(object.serviceType) } : {}),
        references: [],
      });
    return result.get(token)!;
  };
  for (const object of versionRows(source.objects ?? []))
    add(versionRecord(object.objectKey), object);
  for (const reference of versionRows(source.dependencies ?? [])) {
    const row = add(versionRecord(reference.toObjectKey));
    if (!row) continue;
    row.references.push(reference);
  }
  return [...result.values()];
}
export function importBindingChoices(
  source: VersionRecord,
  drafts: ImportBindingDrafts,
  selection: VersionSelection,
) {
  const selected = selectedVersionObjectTokens(source, selection);
  return importBindingSources(source).flatMap((row) => {
    if (!(row.source.kind === 'service' && row.serviceType === 'D') && !selected.has(row.token))
      return [];
    const draft = drafts[row.token];
    if (!draft) return [];
    const fields = bindingNativeKeys(row);
    if (
      !fields.every((field) => draft.target[field]?.trim()) ||
      Object.keys(draft.target).some((field) => !fields.includes(field))
    )
      throw createDisplayError(() =>
        i18n.t('bindings.targetRequired', { ns: 'pluginAppSettings', name: row.name }),
      );
    return [
      {
        source: row.source,
        target: { ...draft.target },
      },
    ];
  });
}
export function missingDatabaseMappings(
  source: VersionRecord,
  targets: VersionRecord | undefined,
  drafts: ImportBindingDrafts,
) {
  const allowed = new Set(
    versionRows(targets?.resources ?? [])
      .filter((row) => row.kind === 'service' && row.serviceType === 'D')
      .map((row) => versionString(versionRecord(row.key).serviceId)),
  );
  return importBindingSources(source).filter(
    (row) =>
      row.source.kind === 'service' &&
      row.serviceType === 'D' &&
      !allowed.has(drafts[row.token]?.target.serviceId ?? ''),
  );
}
export function VersionImportBindings({
  source,
  targets,
  value,
  onChange,
  onCommit,
  disabled = false,
  selection,
}: {
  source: VersionRecord;
  targets: VersionRecord | undefined;
  value: ImportBindingDrafts;
  onChange: (value: ImportBindingDrafts) => void;
  onCommit?: (value: ImportBindingDrafts) => void;
  disabled?: boolean;
  selection: VersionSelection;
}) {
  useCurrentLocale();
  const selected = selectedVersionObjectTokens(source, selection);
  const sources = importBindingSources(source).filter(
    (row) =>
      selected.has(row.token) &&
      !(
        row.source.kind === 'document' &&
        versionRows(source.objects ?? []).some(
          (object) =>
            versionRecord(object.objectKey).portableKey === row.source.portableKey &&
            versionRows(object.definitions ?? []).some(
              (definition) => definition.docType === 'tableDesign',
            ),
        )
      ) &&
      !['table', 'relation'].includes(row.source.kind) &&
      (row.source.kind !== 'service' || row.serviceType !== 'D'),
  );
  const options = versionRows(targets?.resources ?? []);
  const update = (row: BindingSource, draft?: ImportBindingDraft, commit = false) => {
    const next = { ...value };
    if (draft) next[row.token] = draft;
    else delete next[row.token];
    onChange(next);
    if (commit) onCommit?.(next);
  };
  if (!sources.length) return null;
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <p className="version-help">{i18n.t('bindings.reuseHelp', { ns: 'pluginAppSettings' })}</p>
      <Table
        size="small"
        pagination={{
          defaultPageSize: 8,
          showSizeChanger: true,
          pageSizeOptions: [8, 20, 50, 100],
        }}
        dataSource={sources}
        rowKey="token"
        columns={[
          {
            get title() {
              return i18n.t('bindings.sourceReferences', { ns: 'pluginAppSettings' });
            },
            render: (_, row) => (
              <Space orientation="vertical">
                <strong>{row.name}</strong>
                <Tag>{KIND_NAMES[row.source.kind] ?? row.source.kind}</Tag>
                <BindingReferences references={row.references} />
              </Space>
            ),
          },
          {
            get title() {
              return i18n.t('bindings.target', { ns: 'pluginAppSettings' });
            },
            render: (_, row) => {
              const draft = value[row.token];
              const fields = bindingNativeKeys(row);
              return (
                <Space orientation="vertical" style={{ width: '100%' }}>
                  {!draft?.manual && (
                    <Select
                      disabled={disabled}
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      aria-label={i18n.t('bindings.targetObjectLabel', {
                        ns: 'pluginAppSettings',
                        name: row.name,
                      })}
                      style={{ minWidth: 220 }}
                      placeholder={i18n.t('bindings.defaultPlan', { ns: 'pluginAppSettings' })}
                      value={draft ? JSON.stringify(draft.target) : undefined}
                      options={options
                        .filter((target) => {
                          if (target.kind !== row.source.kind) return false;
                          if (
                            row.source.kind === 'service' &&
                            row.serviceType &&
                            target.serviceType !== row.serviceType
                          )
                            return false;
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
                              }
                            : undefined,
                          true,
                        )
                      }
                    />
                  )}
                  <details>
                    <summary>
                      {i18n.t('bindings.advancedNativeKey', { ns: 'pluginAppSettings' })}
                    </summary>
                    <Checkbox
                      disabled={disabled}
                      checked={draft?.manual === true}
                      onChange={(event) =>
                        update(
                          row,
                          event.target.checked ? { target: {}, manual: true } : undefined,
                          !event.target.checked,
                        )
                      }
                    >
                      {i18n.t('bindings.bindExisting', { ns: 'pluginAppSettings' })}
                      {KIND_NAMES[row.source.kind] ?? row.source.kind}
                    </Checkbox>
                    {draft?.manual && (
                      <>
                        <p className="version-help">
                          {i18n.t('bindings.nativeKeyHelp', { ns: 'pluginAppSettings' })}
                        </p>
                        {fields.map((field) => (
                          <Input
                            disabled={disabled}
                            key={field}
                            aria-label={i18n.t('bindings.nativeKeyLabel', {
                              ns: 'pluginAppSettings',
                              name: row.name,
                              field: field,
                            })}
                            placeholder={i18n.t('bindings.nativeKeyPlaceholder', {
                              ns: 'pluginAppSettings',
                              field: field,
                            })}
                            value={draft.target[field] ?? ''}
                            onBlur={() => {
                              if (fields.every((key) => draft.target[key]?.trim()))
                                onCommit?.(value);
                            }}
                            onChange={(event) =>
                              update(row, {
                                ...draft,
                                target: { ...draft.target, [field]: event.target.value },
                              })
                            }
                          />
                        ))}
                      </>
                    )}
                  </details>
                </Space>
              );
            },
          },
        ]}
      />
    </Space>
  );
}

export function VersionDatabaseMappings({
  source,
  targets,
  value,
  onChange,
  readOnly = false,
  disabled = false,
}: {
  source: VersionRecord;
  targets: VersionRecord | undefined;
  value: ImportBindingDrafts;
  onChange: (value: ImportBindingDrafts) => void;
  readOnly?: boolean;
  disabled?: boolean;
}) {
  useCurrentLocale();
  const databases = importBindingSources(source).filter(
    (row) => row.source.kind === 'service' && row.serviceType === 'D',
  );
  if (!databases.length) return null;
  const options = versionRows(targets?.resources ?? []).filter(
    (row) => row.kind === 'service' && row.serviceType === 'D',
  );
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <strong>
        {i18n.t('bindings.databaseMappings', { ns: 'pluginAppSettings' })} ({databases.length})
      </strong>
      <p className="version-help">
        {i18n.t(
          readOnly ? 'bindings.verifiedDatabaseMappingHelp' : 'bindings.databaseMappingHelp',
          { ns: 'pluginAppSettings' },
        )}
      </p>
      <Table
        size="small"
        pagination={false}
        rowKey="token"
        dataSource={databases}
        columns={[
          {
            get title() {
              return i18n.t('bindings.sourceDatabase', { ns: 'pluginAppSettings' });
            },
            render: (_, row) => (
              <Space orientation="vertical">
                <strong>{row.name}</strong>
                <code>{versionString(row.nativeKey?.serviceId) || row.source.portableKey}</code>
                <BindingReferences references={row.references} />
              </Space>
            ),
          },
          {
            get title() {
              return i18n.t('bindings.targetDatabase', { ns: 'pluginAppSettings' });
            },
            render: (_, row) =>
              readOnly ? (
                <span>
                  {(() => {
                    const id = value[row.token]?.target.serviceId;
                    const target = options.find((item) => versionRecord(item.key).serviceId === id);
                    return target
                      ? `${versionString(target.name)} (${id})`
                      : id ||
                          i18n.t('bindings.selectAssociatedDatabase', { ns: 'pluginAppSettings' });
                  })()}
                </span>
              ) : (
                <Select
                  disabled={disabled}
                  allowClear
                  showSearch
                  optionFilterProp="label"
                  aria-label={i18n.t('bindings.databaseTargetLabel', {
                    ns: 'pluginAppSettings',
                    name: row.name,
                  })}
                  style={{ minWidth: 250 }}
                  placeholder={i18n.t('bindings.selectAssociatedDatabase', {
                    ns: 'pluginAppSettings',
                  })}
                  notFoundContent={i18n.t('bindings.noAssociatedDatabases', {
                    ns: 'pluginAppSettings',
                  })}
                  value={value[row.token]?.target.serviceId}
                  options={options.map((target) => {
                    const id = versionString(versionRecord(target.key).serviceId);
                    return { value: id, label: `${versionString(target.name)} (${id})` };
                  })}
                  onChange={(id) => {
                    const next = { ...value };
                    if (id) next[row.token] = { target: { serviceId: id } };
                    else delete next[row.token];
                    onChange(next);
                  }}
                />
              ),
          },
        ]}
      />
    </Space>
  );
}
