import { useMemo, useState, type ReactNode } from 'react';
import { Alert, Button, Checkbox, Input, Modal, Select, Space, Table } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { selectedVersionObjectTokens } from './VersionSelection';
import { VersionImportDetails } from './VersionImportDetails';
import { describeVersionSource } from './VersionDiagnostics';
import type { ImportBindingDrafts } from './VersionImportBindings';
import {
  versionRecord,
  versionRows,
  versionString,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';

const text = (key: string, values?: Record<string, unknown>) =>
  i18n.t(`importRoles.${key}`, { ns: 'pluginAppSettings', ...values });
const token = (key: VersionRecord) => JSON.stringify([key.kind, key.portableKey]);
export type ImportRoleGroup = {
  roleCode: string;
  roleName: string;
  source: VersionRecord;
  hasDefinition: boolean;
  grants: VersionRecord[];
};

/** One pass over the selected source; grant skipping never includes a role definition or its callers. */
export function importRoleGroups(
  source: VersionRecord,
  selection: VersionSelection,
  selectedObjectTokens?: ReadonlySet<string>,
): ImportRoleGroup[] {
  const selected = selectedObjectTokens ?? selectedVersionObjectTokens(source, selection);
  const objects = versionRows(source.objects ?? []);
  const objectsByKey = new Map(
    objects.map((object) => [token(versionRecord(object.objectKey)), object]),
  );
  const groups = new Map<string, ImportRoleGroup>();
  const get = (roleCode: string) => {
    let group = groups.get(roleCode);
    if (!group) {
      group = {
        roleCode,
        roleName: '',
        source: { kind: 'role', portableKey: roleCode },
        hasDefinition: false,
        grants: [],
      };
      groups.set(roleCode, group);
    }
    return group;
  };
  for (const object of objects) {
    const key = versionRecord(object.objectKey);
    if (key.kind !== 'role' || !selected.has(token(key))) continue;
    const native = versionRecord(object.sourceKey);
    const roleCode = versionString(native.roleCode);
    if (!roleCode) continue;
    const group = get(roleCode);
    if (native.optApiId) group.grants.push(object);
    else if (Object.keys(native).length === 1) {
      group.source = key;
      group.hasDefinition = true;
      group.roleName = versionString(object.roleName).trim();
    }
  }
  for (const dependency of versionRows(source.dependencies ?? [])) {
    const from = versionRecord(dependency.fromObjectKey);
    const to = versionRecord(dependency.toObjectKey);
    const referenced = objectsByKey.get(token(to));
    const native = versionRecord(referenced?.sourceKey ?? {});
    if (selected.has(token(from)) && to.kind === 'role' && !native.optApiId && !native.moduleId)
      get(versionString(native.roleCode) || versionString(to.portableKey)).source = to;
  }
  return [...groups.values()].filter((group) => group.roleCode);
}

function roleGrantKeys(group: ImportRoleGroup) {
  return group.grants.map((grant) => versionRecord(grant.objectKey));
}
export function toggleRoleGrantSkips(
  group: ImportRoleGroup,
  skipped: VersionRecord[],
  skip: boolean,
) {
  const grants = new Map(roleGrantKeys(group).map((key) => [token(key), key]));
  const next = skipped.filter((key) => !grants.has(token(key)));
  return skip ? [...next, ...grants.values()] : next;
}

function RoleSkip({
  group,
  skipped,
  onChange,
  disabled,
}: {
  group: ImportRoleGroup;
  skipped: VersionRecord[];
  onChange: (next: VersionRecord[]) => void;
  disabled: boolean;
}) {
  const skippedKeys = new Set(skipped.map(token));
  const count = roleGrantKeys(group).filter((key) => skippedKeys.has(token(key))).length;
  return group.grants.length ? (
    <Checkbox
      disabled={disabled}
      checked={count === group.grants.length}
      indeterminate={count > 0 && count < group.grants.length}
      onChange={(event) => onChange(toggleRoleGrantSkips(group, skipped, event.target.checked))}
    >
      {text('skipGrants', { role: group.roleCode, count: group.grants.length })}
    </Checkbox>
  ) : null;
}

export function VersionRoleGrantSkips({
  source,
  selection,
  skipped,
  onChange,
  disabled,
}: {
  source: VersionRecord;
  selection: VersionSelection;
  skipped: VersionRecord[];
  onChange: (next: VersionRecord[]) => void;
  disabled: boolean;
}) {
  const groups = useMemo(
    () => importRoleGroups(source, selection).filter((group) => group.grants.length),
    [source, selection],
  );
  if (!groups.length) return null;
  const skippedKeys = new Set(skipped.map(token));
  const attention = groups.filter(
    (group) =>
      !group.hasDefinition || roleGrantKeys(group).some((key) => skippedKeys.has(token(key))),
  );
  const normal = groups.filter((group) => !attention.includes(group));
  const renderRows = (rows: ImportRoleGroup[]) =>
    rows.map((group) => (
      <RoleSkip
        key={group.roleCode}
        group={group}
        skipped={skipped}
        onChange={onChange}
        disabled={disabled}
      />
    ));
  return (
    <Space orientation="vertical">
      <span>{text('skipHelp')}</span>
      {renderRows(attention)}
      {normal.length > 0 && (
        <VersionImportDetails title={text('automaticRoles', { count: normal.length })}>
          {renderRows(normal)}
        </VersionImportDetails>
      )}
    </Space>
  );
}

export function VersionImportRoles({
  source,
  selection,
  targets,
  value,
  onChange,
  skipped,
  onSkippedChange,
  onCreate,
  disabled,
  error,
  selectedObjectTokens,
}: {
  source: VersionRecord;
  selection: VersionSelection;
  targets?: VersionRecord | undefined;
  value: ImportBindingDrafts;
  onChange: (next: ImportBindingDrafts) => void;
  skipped: VersionRecord[];
  onSkippedChange: (next: VersionRecord[]) => void;
  onCreate: (sourceKey: VersionRecord, name: string) => Promise<boolean>;
  disabled: boolean;
  error?: ReactNode;
  selectedObjectTokens?: ReadonlySet<string>;
}) {
  useCurrentLocale();
  const groups = useMemo(
    () => importRoleGroups(source, selection, selectedObjectTokens),
    [source, selection, selectedObjectTokens],
  );
  const options = useMemo(
    () =>
      versionRows(targets?.resources ?? []).flatMap((row) => {
        const key = versionRecord(row.key ?? {});
        return row.kind === 'role' && Object.keys(key).length === 1 && key.roleCode
          ? [
              {
                value: versionString(key.roleCode),
                label: `${versionString(row.name) || versionString(key.roleCode)} (${versionString(key.roleCode)})`,
              },
            ]
          : [];
      }),
    [targets],
  );
  const [creating, setCreating] = useState<ImportRoleGroup>();
  const [name, setName] = useState('');
  if (!groups.length) return null;
  const attention = groups.filter(
    (group) => !group.hasDefinition || Boolean(value[token(group.source)]),
  );
  const normal = groups.filter((group) => group.hasDefinition && !value[token(group.source)]);
  const renderTable = (rows: ImportRoleGroup[]) => (
    <Table
      size="small"
      rowKey="roleCode"
      dataSource={rows}
      pagination={rows.length > 8 ? { pageSize: 8 } : false}
      scroll={{ x: 760 }}
      columns={[
        {
          title: text('source'),
          width: 240,
          render: (_, group) => (
            <Space orientation="vertical">
              <strong>{group.roleCode}</strong>
              {!group.hasDefinition && <span>{text('missingDefinition')}</span>}
              <VersionImportDetails title={text('grantDetails', { count: group.grants.length })}>
                <RoleGrantDetails group={group} source={source} />
              </VersionImportDetails>
            </Space>
          ),
        },
        {
          title: text('target'),
          width: 280,
          render: (_, group) => (
            <Space orientation="vertical" style={{ width: '100%' }}>
              <Select
                showSearch
                allowClear
                optionFilterProp="label"
                disabled={disabled}
                style={{ width: '100%' }}
                aria-label={text('chooseTarget', { role: group.roleCode })}
                placeholder={text('chooseTarget', { role: group.roleCode })}
                options={options}
                value={value[token(group.source)]?.target.roleCode || undefined}
                onChange={(roleCode: string | undefined) => {
                  const next = { ...value };
                  if (roleCode) next[token(group.source)] = { target: { roleCode } };
                  else delete next[token(group.source)];
                  onChange(next);
                }}
              />
              <Button
                disabled={disabled}
                onClick={() => {
                  setName(group.roleName);
                  setCreating(group);
                }}
              >
                {text('create')}
              </Button>
            </Space>
          ),
        },
        {
          title: text('grants'),
          render: (_, group) => (
            <RoleSkip
              group={group}
              skipped={skipped}
              onChange={onSkippedChange}
              disabled={disabled}
            />
          ),
        },
      ]}
    />
  );
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <strong>{text('title', { count: groups.length })}</strong>
      <Alert type="info" showIcon title={text('help')} />
      <span>
        {text('summary', {
          missing: groups.filter((group) => !group.hasDefinition).length,
          automatic: normal.length,
        })}
      </span>
      {attention.length > 0 && renderTable(attention)}
      {normal.length > 0 && (
        <VersionImportDetails title={text('automaticRoles', { count: normal.length })}>
          {renderTable(normal)}
        </VersionImportDetails>
      )}
      <Modal
        title={text('create')}
        open={Boolean(creating)}
        mask={{ closable: false }}
        onCancel={() => {
          if (!disabled) setCreating(undefined);
        }}
        okText={text('createAndBind')}
        cancelText={text('cancel')}
        confirmLoading={disabled}
        okButtonProps={{ disabled: !name.trim() || disabled }}
        cancelButtonProps={{ disabled }}
        onOk={() => {
          if (creating && name.trim())
            void onCreate(creating.source, name.trim()).then((ok) => {
              if (ok) setCreating(undefined);
            });
        }}
      >
        {error && <Alert type="error" title={error} />}
        <p>{text('createHelp', { role: creating?.roleCode ?? '' })}</p>
        <Input
          aria-label={text('name')}
          placeholder={text('name')}
          value={name}
          disabled={disabled}
          onChange={(event) => setName(event.target.value)}
        />
      </Modal>
    </Space>
  );
}

function RoleGrantDetails({ group, source }: { group: ImportRoleGroup; source: VersionRecord }) {
  return (
    <Space orientation="vertical">
      {group.grants.map((grant) => (
        <span key={token(versionRecord(grant.objectKey))}>
          {describeVersionSource(source, { kind: 'role', sourceKey: grant.sourceKey }).name}
        </span>
      ))}
    </Space>
  );
}
