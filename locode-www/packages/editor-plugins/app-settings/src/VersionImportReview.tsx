import React from 'react';
import { Alert, Button, Space, Table } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { VersionImportDetails } from './VersionImportDetails';
import { versionRecord, versionRows, versionString, type VersionRecord } from './version-commands';

const text = (key: string, params?: Record<string, unknown>) =>
  i18n.t(`importSession.${key}`, { ns: 'pluginAppSettings', ...params });
const wrapping: React.CSSProperties = { overflowWrap: 'anywhere', whiteSpace: 'normal' };

/** Counts describe catalogue actions, not unproven counts of merged dictionary entries. */
export function ImportCatalogSummary({ actions }: { actions: unknown }) {
  useCurrentLocale();
  const catalogs = React.useMemo(
    () =>
      versionRows(actions ?? []).filter(
        (row) => versionRecord(row.sourceKey ?? {}).kind === 'catalog',
      ),
    [actions],
  );
  if (!catalogs.length) return null;
  return (
    <Alert
      type="info"
      showIcon
      title={i18n.t('importCatalogs.summary', {
        ns: 'pluginAppSettings',
        created: catalogs.filter((row) => row.decision === 'CREATE').length,
        updated: catalogs.filter((row) => row.decision === 'UPDATE').length,
        retained: catalogs.filter((row) =>
          ['KEEP_TARGET', 'REUSE'].includes(versionString(row.decision)),
        ).length,
        skipped: catalogs.filter((row) => row.decision === 'SKIP').length,
      })}
      description={i18n.t('importCatalogs.builtinRule', { ns: 'pluginAppSettings' })}
    />
  );
}

export const tableDraftAction = (row: VersionRecord) =>
  text(row.expectedDraftFingerprint == null ? 'createTableDraft' : 'replaceTableDraft');

export function ImportIdentityDetails({ values }: { values: [string, unknown][] }) {
  const entries = values.filter(([, value]) => versionString(value));
  if (!entries.length) return null;
  return (
    <details style={{ marginTop: 4, color: 'var(--ant-color-text-secondary)', fontSize: 12 }}>
      <summary style={{ cursor: 'pointer' }}>{text('identities')}</summary>
      {entries.map(([label, value]) => (
        <div key={label} style={wrapping}>
          {label}: <code>{versionString(value)}</code>
        </div>
      ))}
    </details>
  );
}

export function ImportDesignDocuments({
  value,
  onOpen,
  disabled,
}: {
  value: unknown;
  onOpen?: (fileId: string) => void;
  disabled?: boolean;
}) {
  const documents = versionRows(value ?? []);
  if (!documents.length) return null;
  return (
    <section aria-label={text('designFiles')}>
      <h4>{text('designFiles')}</h4>
      <p>{text('designFilesHelp')}</p>
      <Table
        size="small"
        pagination={false}
        tableLayout="fixed"
        scroll={{ x: 620 }}
        rowKey={(row) => versionString(row.docId)}
        dataSource={documents}
        columns={[
          {
            title: text('design'),
            width: 440,
            render: (_, row) => (
              <div style={wrapping}>
                <span title={versionString(row.docId)}>{versionString(row.docName)}</span>
                <ImportIdentityDetails values={[[text('targetIdentity'), row.docId]]} />
              </div>
            ),
          },
          {
            title: text('action'),
            width: 180,
            fixed: 'right',
            render: (_, row) => (
              <Space orientation="vertical" style={wrapping}>
                {row.action === 'CREATE'
                  ? text('createDesignFile')
                  : row.action === 'UPDATE'
                    ? text('replaceDesignFile')
                    : versionString(row.action)}
                {onOpen && Boolean(row.targetNodeId) && (
                  <Button
                    size="small"
                    disabled={Boolean(disabled)}
                    onClick={() => onOpen(versionString(row.targetNodeId))}
                  >
                    {text('openDesignFile')}
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
    </section>
  );
}

export function ImportDesignSummary({
  plan,
  databaseName,
}: {
  plan: VersionRecord | undefined;
  databaseName: (id: unknown) => string;
}) {
  useCurrentLocale();
  const designs = versionRows(plan?.designs ?? []);
  const documents = versionRows(plan?.designDocuments ?? []);
  const created = designs.filter((row) => row.expectedDraftFingerprint == null).length;
  return (
    <section>
      <p>
        {text('designSummary', {
          tables: designs.length,
          created,
          updated: designs.length - created,
          files: documents.length,
        })}
      </p>
      <VersionImportDetails title={text('automaticDetails')}>
        <Table
          size="small"
          pagination={false}
          tableLayout="fixed"
          scroll={{ x: 740 }}
          rowKey={(row) => JSON.stringify([row.targetServiceId, row.tableName, row.targetDraftId])}
          dataSource={designs}
          columns={[
            {
              title: text('table'),
              width: 340,
              render: (_, row) => (
                <div style={wrapping}>
                  {versionString(row.tableName)}
                  <ImportIdentityDetails
                    values={[
                      [text('sourceIdentity'), row.sourceTableId],
                      [text('draft'), row.targetDraftId],
                    ]}
                  />
                </div>
              ),
            },
            {
              title: text('database'),
              width: 220,
              render: (_, row) => (
                <span style={wrapping} title={versionString(row.targetServiceId)}>
                  {databaseName(row.targetServiceId)}
                </span>
              ),
            },
            {
              title: text('action'),
              width: 180,
              fixed: 'right',
              render: (_, row) => <span style={wrapping}>{tableDraftAction(row)}</span>,
            },
          ]}
        />
        <ImportDesignDocuments value={documents} />
      </VersionImportDetails>
    </section>
  );
}

type VerificationCategory = 'physicalExtras' | 'runtime' | 'typeCapability' | 'structure' | 'other';
type VerificationItem = { category: VerificationCategory; label: string; raw: unknown };
type VerificationGroup = {
  category: VerificationCategory;
  rows: { row: VersionRecord; items: VerificationItem[] }[];
};

/** Classifies the current JDBC evidence without changing its verification status. */
export function importVerificationItems(value: unknown): VerificationItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): VerificationItem[] => {
    if (typeof raw === 'string') {
      if (raw === 'check constraints, triggers and runtime behavior') {
        return [
          {
            category: 'physicalExtras',
            label: `${text('verificationItems.checkConstraints')}、${text('verificationItems.triggers')}`,
            raw,
          },
          { category: 'runtime', label: text('verificationItems.runtime'), raw },
        ];
      }
      if (raw === 'comparison-capability')
        return [
          {
            category: 'typeCapability',
            label: text('verificationItems.comparisonCapability'),
            raw,
          },
        ];
      if (raw.startsWith('field-type:'))
        return [
          {
            category: 'typeCapability',
            label: `${text('verificationItems.fieldType')}：${raw.slice('field-type:'.length)}`,
            raw,
          },
        ];
      return [{ category: 'structure', label: raw, raw }];
    }
    const item = versionRecord(raw);
    return [
      {
        category: Object.hasOwn(item, 'fieldType') ? 'typeCapability' : 'other',
        label: [item.columnName, item.field, item.fieldType]
          .filter((part) => part != null)
          .join(' · '),
        raw,
      },
    ];
  });
}

function DiagnosticDetail({ row }: { row: VersionRecord }) {
  return (
    <Space orientation="vertical" style={{ width: '100%', ...wrapping }}>
      <span>{[row.targetServiceId, row.tableName || row.path].filter(Boolean).join(' · ')}</span>
      {Boolean(row.tableName && row.path) && <span>{versionString(row.path)}</span>}
      {Boolean(row.field) && <span>{versionString(row.field)}</span>}
      {versionRows(row.differences ?? []).map((difference, index) => (
        <span key={index}>
          {text('comparisonDifference', {
            layer: text(`layers.${versionString(row.layer)}`),
            field: [difference.columnName, difference.field].filter(Boolean).join('.'),
            expected:
              difference.expected === undefined
                ? text('missingValue')
                : JSON.stringify(difference.expected),
            actual:
              difference.actual === undefined
                ? text('missingValue')
                : JSON.stringify(difference.actual),
          })}
        </span>
      ))}
      {Array.isArray(row.resolutionActions) &&
        row.resolutionActions.map((action) => (
          <span key={String(action)}>{text(`actions.${String(action)}`)}</span>
        ))}
      {importVerificationItems(row.unverified).map((item, index) => (
        <span key={index}>{item.label || JSON.stringify(item.raw)}</span>
      ))}
    </Space>
  );
}

export function ImportSchemaDiagnostics({ value }: { value: unknown }) {
  useCurrentLocale();
  const groups = new Map<VerificationCategory, VerificationGroup>();
  const individual: VersionRecord[] = [];
  const adapted: VersionRecord[] = [];
  for (const row of versionRows(value ?? [])) {
    if (row.code === 'import.session.draft_adapted' && row.severity !== 'ERROR') {
      adapted.push(row);
      continue;
    }
    const items = importVerificationItems(row.unverified);
    if (row.severity === 'ERROR' || !items.length || versionRows(row.differences ?? []).length) {
      individual.push(row);
      continue;
    }
    for (const category of new Set(items.map((item) => item.category))) {
      const group = groups.get(category) ?? { category, rows: [] };
      group.rows.push({ row, items: items.filter((item) => item.category === category) });
      groups.set(category, group);
    }
  }
  if (!groups.size && !individual.length && !adapted.length) return null;
  return (
    <section aria-label={text('schemaDiagnostics')}>
      <Space orientation="vertical" style={{ width: '100%' }}>
        {individual.map((row, index) => (
          <Alert
            key={index}
            type={row.severity === 'ERROR' ? 'error' : row.severity === 'INFO' ? 'info' : 'warning'}
            showIcon
            title={versionString(row.message) || versionString(row.code)}
            description={<DiagnosticDetail row={row} />}
          />
        ))}
        {adapted.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title={text('adaptedTables', { count: adapted.length })}
            description={
              <>
                <p>{text('adaptedTablesHelp')}</p>
                <VersionImportDetails title={text('adaptationDetails')}>
                  <Space orientation="vertical" style={{ width: '100%', ...wrapping }}>
                    {adapted.map((row, index) => (
                      <div key={index}>
                        <strong>
                          {[row.tableName, row.targetServiceId].filter(Boolean).join(' · ')}
                        </strong>
                        {versionRows(row.sourceDifferences ?? []).map(
                          (difference, differenceIndex) => (
                            <div key={differenceIndex}>
                              {text('adaptationDifference', {
                                field: [difference.columnName, difference.field]
                                  .filter(Boolean)
                                  .join('.'),
                                source:
                                  difference.expected === undefined
                                    ? text('missingValue')
                                    : JSON.stringify(difference.expected),
                                target:
                                  difference.actual === undefined
                                    ? text('missingValue')
                                    : JSON.stringify(difference.actual),
                              })}
                            </div>
                          ),
                        )}
                      </div>
                    ))}
                  </Space>
                </VersionImportDetails>
              </>
            }
          />
        )}
        {[...groups.values()].map(({ category, rows }) => {
          const scopeOnly = category === 'physicalExtras' || category === 'runtime';
          const tables = new Set(
            rows
              .filter(({ row }) => row.tableName)
              .map(({ row }) => JSON.stringify([row.targetServiceId, row.tableName])),
          );
          return (
            <Alert
              key={category}
              type={scopeOnly ? 'info' : 'warning'}
              showIcon
              title={text(tables.size ? 'unverifiedSummary' : 'unverifiedGeneral', {
                category: text(`verificationCategories.${category}`),
                count: tables.size,
              })}
              description={
                <div style={wrapping}>
                  <p>{text(scopeOnly ? 'verificationScopeHelp' : 'verificationCapabilityHelp')}</p>
                  <details open={!scopeOnly}>
                    <summary style={{ cursor: 'pointer' }}>{text('affectedTables')}</summary>
                    <ul style={{ paddingInlineStart: 20, marginBlockEnd: 0 }}>
                      {rows.map(({ row, items }, index) => (
                        <li key={index}>
                          <strong>
                            {[row.tableName || row.path, row.targetServiceId]
                              .filter(Boolean)
                              .join(' · ')}
                          </strong>
                          <div>
                            {items.map((item) => item.label || JSON.stringify(item.raw)).join('；')}
                          </div>
                          <details>
                            <summary>{text('verificationEvidence')}</summary>
                            <pre style={{ ...wrapping, whiteSpace: 'pre-wrap', fontSize: 12 }}>
                              {JSON.stringify(
                                {
                                  code: row.code,
                                  path: row.path,
                                  unverified: items.map((item) => item.raw),
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              }
            />
          );
        })}
      </Space>
    </section>
  );
}
