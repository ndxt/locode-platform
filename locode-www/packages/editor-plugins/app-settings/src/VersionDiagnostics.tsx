import { useMemo } from 'react';
import { Alert, Space, Tag } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { versionRecord, versionRows, versionString, type VersionRecord } from './version-commands';
import { VersionImportDetails } from './VersionImportDetails';

const KIND_KEYS: Record<string, string> = {
  'file-node': 'fileEntry',
  directory: 'directory',
  'external-file': 'externalFile',
  'data-scope': 'dataScope',
  'flow-role': 'flowRole',
  'flow-organize': 'flowOrganize',
  'flow-stage': 'flowStage',
  'flow-variable': 'flowVariable',
};
const DOCUMENT_KIND_KEYS: Record<string, string> = {
  requirement: 'requirement',
  tableDesign: 'tableDesign',
  workspace: 'workspaceConfig',
};
const record = (value: unknown): VersionRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? versionRecord(value) : {};
const sameKey = (left: VersionRecord, right: VersionRecord) =>
  Object.keys(left).length === Object.keys(right).length &&
  Object.entries(left).every(([field, value]) => right[field] === value);

function findObject(source: VersionRecord | undefined, key: VersionRecord) {
  const native = record(key.sourceKey ?? key.key);
  return versionRows(source?.objects ?? []).find((object) => {
    const portable = record(object.objectKey);
    return (
      portable.kind === key.kind &&
      (key.portableKey
        ? portable.portableKey === key.portableKey
        : Object.keys(native).length > 0 && sameKey(record(object.sourceKey), native))
    );
  });
}
export function versionSourceObjectKey(source: VersionRecord | undefined, key: VersionRecord) {
  return findObject(source, key)?.objectKey as VersionRecord | undefined;
}

function nodePath(node: VersionRecord, nodes: VersionRecord[]): string {
  const names: string[] = [];
  const visited = new Set<unknown>();
  let current: VersionRecord | undefined = node;
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    if (current.name) names.unshift(versionString(current.name));
    current = nodes.find((parent) => parent.id === current?.parentId);
  }
  return names.join('/');
}

function readablePath(object: VersionRecord | undefined) {
  return versionRows(object?.definitions ?? [])
    .flatMap((definition) => versionRows(definition.locations ?? []))
    .filter((location) => location.role === 'BODY')
    .map((location) => versionString(location.path))
    .find((path) => path && !path.startsWith('.locode/') && !path.endsWith('.config.json'));
}

/** Names come from the frozen manifest and workspace nodes, never from an archive hash. */
export function describeVersionSource(source: VersionRecord | undefined, key: VersionRecord) {
  const object = findObject(source, key);
  const native = record(object?.sourceKey ?? key.sourceKey ?? key.key);
  const kind = versionString(key.kind);
  const nodes = versionRows(source?.nodes ?? []);
  const node = nodes.find((node) =>
    ['file-node', 'directory'].includes(kind)
      ? node.id === native.id
      : Object.values(native).some((value) => value && value === node.remoteId),
  );
  const fileEntry = kind === 'file-node';
  const rolePower = kind === 'role' && Boolean(native.optApiId);
  const documentType =
    kind === 'document'
      ? versionString(native.docType) ||
        versionString(node?.docType) ||
        versionString(object?.docType) ||
        versionString(record(object?.body).docType)
      : '';
  const kindKey = rolePower
    ? 'rolePower'
    : kind === 'document'
      ? (DOCUMENT_KIND_KEYS[documentType] ?? kind)
      : (KIND_KEYS[kind] ?? kind);
  const kindName = i18n.t(`kinds.${kindKey || 'object'}`, {
    ns: 'pluginAppSettings',
    defaultValue: kind || i18n.t('kinds.object', { ns: 'pluginAppSettings' }),
  });
  let name = (node && nodePath(node, nodes)) || readablePath(object) || '';
  if (kind === 'role') {
    name = versionString(native.roleCode);
    if (rolePower) {
      const apiKey = { kind: 'api', sourceKey: { optApiId: native.optApiId } };
      const api = findObject(source, apiKey);
      const apiNode = nodes.find((node) => node.remoteId === native.optApiId);
      name += ` → ${(apiNode && nodePath(apiNode, nodes)) || readablePath(api) || `optApiId: ${String(native.optApiId)}`}`;
    }
    if (native.moduleId) name += ` / moduleId: ${String(native.moduleId)}`;
  }
  if (!name)
    name =
      versionString(object?.serviceName) ||
      Object.entries(native)
        .filter(([field]) => field !== 'applicationId' && field !== 'docType')
        .map(
          ([field, value]) =>
            `${field}: ${Array.isArray(value) ? value.map(String).join(', ') : String(value)}`,
        )
        .join(', ') ||
      i18n.t('diagnostics.projectScope', { ns: 'pluginAppSettings' });
  return { kind, kindName, name, fileEntry, pairedFile: fileEntry && node?.remoteId ? name : '' };
}

function actionHint(code: string, kind: string) {
  let key: string | undefined;
  if (code === 'rebind_confirmation_required') key = 'confirmRebind';
  else if (code === 'rebind_target_required') key = 'chooseRebindTarget';
  else if (code === 'update_confirmation_required') key = 'confirmUpdate';
  else if (code === 'import.reference.binding_unverified')
    key = kind === 'role' ? 'checkRoleBinding' : 'checkBinding';
  else if (code === 'import.reference.dependency_unbound') key = 'checkDependency';
  else if (code === 'import.reference.native_adapter_uncovered') key = 'checkConversion';
  else if (code === 'import.reference.flow_start_version_preserved') key = 'flowVersion';
  return key ? i18n.t(`diagnostics.actions.${key}`, { ns: 'pluginAppSettings' }) : undefined;
}

function diagnosticSourceKey(row: VersionRecord, source: VersionRecord | undefined) {
  const subject = record(row.subject);
  if (subject.kind && Object.keys(record(subject.key)).length > 0) return subject;
  if (row.sourceKey || row.objectKey) return record(row.sourceKey ?? row.objectKey);
  if (row.sourceDocId) return { kind: 'document', sourceKey: { docId: row.sourceDocId } };
  if (row.sourceTableId) return { kind: 'table', sourceKey: { tableId: row.sourceTableId } };
  const sourceId = versionString(row.sourceId);
  const matches = versionRows(source?.objects ?? []).filter((object) =>
    Object.values(record(object.sourceKey)).includes(sourceId),
  );
  if (sourceId && matches.length === 1)
    return { kind: record(matches[0]!.objectKey).kind, sourceKey: matches[0]!.sourceKey };
  return { sourceKey: sourceId ? { sourceId } : {} };
}

/** Collapse repeated representations, retaining every original location as evidence. */
export function groupVersionDiagnostics(rows: VersionRecord[]) {
  const groups = new Map<string, VersionRecord[]>();
  rows.forEach((row, index) => {
    const owner = record(row.sourceKey ?? row.objectKey);
    const context = record(row.referenceContext);
    const path = versionString(row.referencePath);
    let identity: unknown = index;
    if (owner.kind === 'flow' && context.kind === 'flow-assignee') {
      identity = [context.kind, context.roleType, context.roleCode];
    } else if (
      owner.kind === 'api' &&
      context.kind === 'api-reference' &&
      context.nodeId &&
      Object.hasOwn(context, 'referenceValue') &&
      /^\$\.(dataOptDescJson|schemaProps\.gatewayEditorDocument)\.nodes\[\d+\]\.(callParams|config)\./.test(
        path,
      )
    ) {
      identity = [
        context.nodeId,
        context.referenceKind,
        context.referenceValue,
        row.requiredTargetKey,
        path.replace(/^.*\.nodes\[\d+\]\.(callParams|config)\./, ''),
      ];
    }
    const key = JSON.stringify([owner, row.code, row.severity, row.message, identity]);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  });
  return [...groups.values()];
}

function DiagnosticLocations({ rows }: { rows: VersionRecord[] }) {
  return (
    <Space orientation="vertical" style={{ overflowWrap: 'anywhere' }}>
      {rows.map((row, index) => {
        const context = record(row.referenceContext);
        return (
          <div key={index}>
            {Boolean(context.nodeName || context.nodeId) && (
              <strong>{`${versionString(context.nodeName) || versionString(context.nodeId)} · `}</strong>
            )}
            {versionString(row.referencePath) || versionString(row.path)}
          </div>
        );
      })}
    </Space>
  );
}

export function VersionDiagnostics({
  value,
  source,
  sourceOnly = false,
  canExecute,
  collapseInfo = false,
  retention,
}: {
  value: unknown;
  source?: VersionRecord | undefined;
  sourceOnly?: boolean;
  canExecute?: unknown;
  collapseInfo?: boolean;
  retention?: unknown;
}) {
  useCurrentLocale();
  const rows = useMemo(() => {
    const retained = retention == null ? [] : versionRows(versionRecord(retention).objects ?? []);
    return (Array.isArray(value) ? versionRows(value) : []).filter((row) => {
      if (
        row.severity !== 'INFO' ||
        ![
          'import.reference.application_preserved',
          'import.reference.resource_binding_preserved',
          'import.reference.singleton_context_preserved',
          'import.reference.external_preserved',
        ].includes(versionString(row.code))
      )
        return true;
      const key = diagnosticSourceKey(row, source);
      const native = record(key.key ?? key.sourceKey);
      return !retained.some((item) => {
        const retainedKey = record(item.sourceKey);
        return (
          retainedKey.kind === key.kind &&
          Object.keys(native).length > 0 &&
          sameKey(record(retainedKey.key), native)
        );
      });
    });
  }, [value, source, retention]);
  const groups = useMemo(() => groupVersionDiagnostics(rows), [rows]);
  if (collapseInfo) {
    const important = rows.filter((row) => row.severity === 'ERROR' || row.severity === 'WARN');
    const information = rows.filter((row) => row.severity !== 'ERROR' && row.severity !== 'WARN');
    return (
      <Space orientation="vertical" style={{ width: '100%' }}>
        {important.length > 0 && (
          <VersionDiagnostics
            value={important}
            source={source}
            sourceOnly={sourceOnly}
            canExecute={canExecute}
          />
        )}
        {information.length > 0 && (
          <VersionImportDetails
            title={i18n.t('package.informationDetails', {
              ns: 'pluginAppSettings',
              count: information.length,
            })}
          >
            <VersionDiagnostics
              value={information}
              source={source}
              sourceOnly={sourceOnly}
              canExecute={canExecute}
            />
          </VersionImportDetails>
        )}
      </Space>
    );
  }
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      {groups.map((group, index) => {
        const row = group[0]!;
        const description = describeVersionSource(source, diagnosticSourceKey(row, source));
        const code = versionString(row.code);
        if (['snapshot.common_module_missing', 'snapshot.common_module_ambiguous'].includes(code))
          description.kindName = i18n.t('kinds.commonModule', { ns: 'pluginAppSettings' });
        if (row.fileName) description.name = versionString(row.fileName);
        const error = row.severity === 'ERROR';
        const severity = error ? 'error' : row.severity === 'WARN' ? 'warning' : 'info';
        const status = error
          ? sourceOnly
            ? 'sourceError'
            : canExecute === true
              ? 'allowedError'
              : 'blockingError'
          : row.severity === 'WARN'
            ? 'warning'
            : 'info';
        const position = versionString(row.referencePath) || versionString(row.path);
        const hint = actionHint(code, description.kind);
        const context = record(row.referenceContext);
        return (
          <Alert
            key={index}
            type={severity}
            showIcon
            title={
              <Space wrap>
                <Tag color={severity}>
                  {i18n.t(`diagnostics.${status}`, { ns: 'pluginAppSettings' })}
                </Tag>
                <strong>{`${description.kindName} · ${description.name}`}</strong>
              </Space>
            }
            description={
              <Space orientation="vertical">
                <span>{versionString(row.message) || versionString(row.code)}</span>
                {context.kind === 'flow-assignee' && (
                  <span>
                    {i18n.t(
                      context.roleType === 'GW' ? 'diagnostics.station' : 'diagnostics.rank',
                      {
                        ns: 'pluginAppSettings',
                        code: versionString(context.roleCode),
                      },
                    )}
                  </span>
                )}
                {group.length > 1 ? (
                  <VersionImportDetails
                    title={i18n.t('diagnostics.locations', {
                      ns: 'pluginAppSettings',
                      count: group.length,
                    })}
                  >
                    <DiagnosticLocations rows={group} />
                  </VersionImportDetails>
                ) : (
                  position && (
                    <span>
                      {i18n.t('diagnostics.position', {
                        ns: 'pluginAppSettings',
                        position:
                          position === '$'
                            ? i18n.t('diagnostics.objectDefinition', { ns: 'pluginAppSettings' })
                            : position,
                      })}
                    </span>
                  )
                )}
                {description.pairedFile && (
                  <span>
                    {i18n.t('diagnostics.fileEntryHelp', {
                      ns: 'pluginAppSettings',
                      name: description.pairedFile,
                    })}
                  </span>
                )}
                {hint && <span>{hint}</span>}
                {Array.isArray(row.resolutionActions) && row.resolutionActions.length > 0 && (
                  <span>
                    {row.resolutionActions
                      .map((action) =>
                        i18n.t(`importSession.actions.${String(action)}`, {
                          ns: 'pluginAppSettings',
                          defaultValue: String(action),
                        }),
                      )
                      .join('；')}
                  </span>
                )}
                <details>
                  <summary>{i18n.t('diagnostics.advanced', { ns: 'pluginAppSettings' })}</summary>
                  <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {JSON.stringify(group.length > 1 ? group : row, null, 2)}
                  </pre>
                </details>
              </Space>
            }
          />
        );
      })}
    </Space>
  );
}
