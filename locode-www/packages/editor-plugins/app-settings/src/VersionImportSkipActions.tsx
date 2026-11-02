import React from 'react';
import { Button, Select, Space } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';

import { versionRecord, versionRows, versionString, type VersionRecord } from './version-commands';

const token = (key: VersionRecord) => JSON.stringify([key.kind, key.portableKey]);
const text = (key: string, params?: Record<string, unknown>) =>
  i18n.t(`importSession.${key}`, { ns: 'pluginAppSettings', ...params });

const nativeToken = (kind: unknown, key: VersionRecord) =>
  JSON.stringify([kind, Object.entries(key).sort(([left], [right]) => left.localeCompare(right))]);
export function importActionObjects(source: VersionRecord, actions: unknown) {
  const nativeKeys = new Set(
    versionRows(actions ?? []).map((action) => {
      const key = versionRecord(action.sourceKey);
      return nativeToken(key.kind, versionRecord(key.sourceKey ?? key.key ?? {}));
    }),
  );
  return versionRows(source.objects ?? []).filter((object) =>
    nativeKeys.has(
      nativeToken(versionRecord(object.objectKey).kind, versionRecord(object.sourceKey ?? {})),
    ),
  );
}

/** Batch only explicit objects; locked design omissions remain part of the frozen session. */
export function VersionImportSkipActions({
  source,
  objects,
  diagnostics,
  value,
  locked = [],
  onChange,
  disabled,
}: {
  source: VersionRecord;
  objects: VersionRecord[];
  diagnostics?: unknown;
  value: VersionRecord[];
  locked?: VersionRecord[];
  onChange: (keys: VersionRecord[]) => void;
  disabled?: boolean;
}) {
  useCurrentLocale();
  const [selected, setSelected] = React.useState<string>();
  const groups = React.useMemo(() => {
    const lockedTokens = new Set(locked.map(token));
    const keys = objects
      .map((row) => versionRecord(row.objectKey))
      .filter(
        (key) =>
          !lockedTokens.has(token(key)) &&
          !['application', 'file-node', 'directory'].includes(versionString(key.kind)),
      );
    const allowed = new Map(keys.map((key) => [token(key), key]));
    const byNative = new Map(
      objects.map((object) => [
        nativeToken(versionRecord(object.objectKey).kind, versionRecord(object.sourceKey ?? {})),
        versionRecord(object.objectKey),
      ]),
    );
    const grouped = new Map<string, { label: string; keys: VersionRecord[] }>();
    for (const diagnostic of versionRows(diagnostics ?? [])) {
      if (!['ERROR', 'WARN'].includes(versionString(diagnostic.severity)) || !diagnostic.sourceKey)
        continue;
      const native = versionRecord(diagnostic.sourceKey);
      const key = native.portableKey
        ? native
        : byNative.get(
            nativeToken(native.kind, versionRecord(native.sourceKey ?? native.key ?? {})),
          );
      if (!key || !allowed.has(token(key))) continue;
      const id = `problem:${versionString(diagnostic.code)}`;
      const group = grouped.get(id) ?? { label: versionString(diagnostic.message), keys: [] };
      if (!group.keys.some((row) => token(row) === token(key))) group.keys.push(key);
      grouped.set(id, group);
    }
    for (const key of keys) {
      const id = `kind:${versionString(key.kind)}`;
      const group = grouped.get(id) ?? {
        label: i18n.t(
          `kinds.${versionString(key.kind).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())}`,
          { ns: 'pluginAppSettings' },
        ),
        keys: [],
      };
      group.keys.push(key);
      grouped.set(id, group);
    }
    return [...grouped].map(([id, group]) => ({ id, ...group }));
  }, [source, objects, diagnostics, locked]);
  const group = groups.find((row) => row.id === selected) ?? groups[0];
  if (!group) return null;
  const update = (skip: boolean) => {
    const keys = new Map(value.map((key) => [token(key), key]));
    for (const key of group.keys) {
      if (skip) keys.set(token(key), key);
      else keys.delete(token(key));
    }
    onChange([...keys.values()]);
  };
  return (
    <Space wrap style={{ marginBottom: 12 }}>
      <Select
        aria-label={text('skipGroup')}
        value={group.id}
        disabled={Boolean(disabled)}
        style={{ width: 320, maxWidth: '100%' }}
        options={groups.map((row) => ({
          value: row.id,
          label: `${row.label} (${row.keys.length})`,
        }))}
        onChange={setSelected}
      />
      <Button disabled={Boolean(disabled)} onClick={() => update(true)}>
        {text('skipGroupObjects', { count: group.keys.length })}
      </Button>
      <Button disabled={Boolean(disabled)} onClick={() => update(false)}>
        {text('clearGroupSkips')}
      </Button>
    </Space>
  );
}
