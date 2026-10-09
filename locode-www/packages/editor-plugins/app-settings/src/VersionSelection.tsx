import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { Radio, Tree } from 'antd';
import type { DataNode } from 'antd/es/tree';
import {
  versionRecord,
  versionRows,
  versionString,
  versionDefinitionPath,
  type VersionRecord,
  type VersionSelection,
} from './version-commands';
export const ALL_VERSION_CONTENT: VersionSelection = { mode: 'ALL', nodeIds: [], objectKeys: [] };
export function selectedVersionObjectTokens(source: VersionRecord, selection: VersionSelection) {
  const token = (key: VersionRecord) => JSON.stringify([key.kind, key.portableKey]);
  const objects = versionRows(source.objects ?? []);
  if (selection.mode === 'ALL')
    return new Set(objects.map((object) => token(versionRecord(object.objectKey))));
  const included = new Set(selection.objectKeys.map(token));
  const nodes = versionRows(source.nodes ?? []);
  const selectedNodes = new Set(selection.nodeIds);
  for (let previous = -1; previous !== selectedNodes.size; ) {
    previous = selectedNodes.size;
    for (const node of nodes)
      if (selectedNodes.has(versionString(node.parentId)))
        selectedNodes.add(versionString(node.id));
  }
  for (const object of objects) {
    const key = versionRecord(object.objectKey);
    if (
      ['file-node', 'directory'].includes(versionString(key.kind)) &&
      selectedNodes.has(versionString(versionRecord(object.sourceKey ?? {}).id))
    )
      included.add(token(key));
  }
  const dependencies = new Map<string, string[]>();
  for (const reference of versionRows(source.dependencies ?? [])) {
    if (reference.required !== true) continue;
    const from = token(versionRecord(reference.fromObjectKey));
    const targets = dependencies.get(from) ?? [];
    targets.push(token(versionRecord(reference.toObjectKey)));
    dependencies.set(from, targets);
  }
  const queue = [...included];
  for (let index = 0; index < queue.length; index++)
    for (const target of dependencies.get(queue[index]!) ?? [])
      if (!included.has(target)) {
        included.add(target);
        queue.push(target);
      }
  return included;
}
export function buildVersionTree(source: VersionRecord): DataNode[] {
  const nodes = versionRows(source.nodes ?? []);
  const byId = new Map<string, DataNode>();
  for (const node of nodes)
    byId.set(versionString(node.id), {
      key: `node:${versionString(node.id)}`,
      title: versionString(node.name),
      children: [],
      isLeaf: node.type !== 'directory',
    });
  const roots: DataNode[] = [];
  for (const node of nodes) {
    const value = byId.get(versionString(node.id))!;
    const parent = byId.get(versionString(node.parentId));
    if (parent) parent.children!.push(value);
    else roots.push(value);
  }
  const objects = versionRows(source.objects ?? []).map((row) => {
    const key = versionRecord(row.objectKey);
    return {
      key: `object:${versionString(key.kind)}:${versionString(key.portableKey)}`,
      title:
        versionDefinitionPath(row) ||
        `${versionString(key.kind)} / ${versionString(key.portableKey)}`,
      isLeaf: true,
    };
  });
  return [
    ...roots,
    {
      key: 'objects',
      get title() {
        return i18n.t('selection.objectsAndSettings', { ns: 'pluginAppSettings' });
      },
      children: objects,
    },
  ];
}
export function selectionFromKeys(keys: string[], source: VersionRecord): VersionSelection {
  const objectKeys = versionRows(source.objects ?? [])
    .map((row) => versionRecord(row.objectKey))
    .filter((key) =>
      keys.includes(`object:${versionString(key.kind)}:${versionString(key.portableKey)}`),
    )
    .map((key) => ({ kind: versionString(key.kind), portableKey: versionString(key.portableKey) }));
  return {
    mode: 'SELECTED',
    nodeIds: keys.filter((key) => key.startsWith('node:')).map((key) => key.slice(5)),
    objectKeys,
  };
}
export function VersionSelectionView({
  source,
  selection,
  onChange,
}: {
  source: VersionRecord;
  selection: VersionSelection;
  onChange: (value: VersionSelection) => void;
}) {
  useCurrentLocale();
  return (
    <div className="version-selection">
      <Radio.Group
        value={selection.mode}
        onChange={(event) =>
          onChange(
            event.target.value === 'ALL'
              ? ALL_VERSION_CONTENT
              : { mode: 'SELECTED', nodeIds: [], objectKeys: [] },
          )
        }
        options={[
          {
            get label() {
              return i18n.t('selection.allContent', { ns: 'pluginAppSettings' });
            },
            value: 'ALL',
          },
          {
            get label() {
              return i18n.t('selection.selectObjects', { ns: 'pluginAppSettings' });
            },
            value: 'SELECTED',
          },
        ]}
      />
      {selection.mode === 'SELECTED' && (
        <Tree
          checkable
          height={280}
          treeData={buildVersionTree(source)}
          checkedKeys={[
            ...selection.nodeIds.map((id) => `node:${id}`),
            ...selection.objectKeys.map((key) => `object:${key.kind}:${key.portableKey}`),
          ]}
          onCheck={(keys) =>
            onChange(
              selectionFromKeys((Array.isArray(keys) ? keys : keys.checked).map(String), source),
            )
          }
        />
      )}
      <p className="version-help">
        {i18n.t('selection.preflightHelp', { ns: 'pluginAppSettings' })}
      </p>
    </div>
  );
}
