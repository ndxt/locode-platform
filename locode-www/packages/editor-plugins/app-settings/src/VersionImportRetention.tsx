import React from 'react';
import { Alert, Button, Space, Spin } from 'antd';
import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { VersionImportDetails } from './VersionImportDetails';
import { describeVersionSource } from './VersionDiagnostics';
import { versionRecord, versionRows, versionString, type VersionRecord } from './version-commands';

const CATEGORIES = ['TARGET_CONFIG', 'EXISTING_RESOURCE', 'SOURCE_CONTEXT'] as const;
const text = (key: string, params?: Record<string, unknown>) =>
  i18n.t(`retention.${key}`, { ns: 'pluginAppSettings', ...params });

function invalidReport(): never {
  throw createDisplayError(() => i18n.t('version.invalidResponse', { ns: 'pluginAppSettings' }));
}

function retentionCounts(value: unknown) {
  const counts = versionRecord(value);
  if (
    CATEGORIES.some(
      (category) => !Number.isSafeInteger(counts[category]) || Number(counts[category]) < 0,
    )
  )
    invalidReport();
  return counts;
}

function retentionObjects(value: unknown, counts: VersionRecord) {
  const objects = versionRows(value);
  if (
    objects.some((row) => !CATEGORIES.includes(row.category as (typeof CATEGORIES)[number])) ||
    CATEGORIES.some(
      (category) => objects.filter((row) => row.category === category).length !== counts[category],
    )
  )
    invalidReport();
  for (const row of objects) {
    const sourceKey = versionRecord(row.sourceKey);
    versionRecord(sourceKey.key);
    if (!versionString(sourceKey.kind) || !versionString(row.reason)) invalidReport();
    if (row.targetKey != null) {
      const targetKey = versionRecord(row.targetKey);
      versionRecord(targetKey.key);
      if (!versionString(targetKey.kind)) invalidReport();
    }
  }
  return objects;
}

export function versionImportRetentionCategoryLabel(category: unknown): string {
  return CATEGORIES.includes(category as (typeof CATEGORIES)[number])
    ? text(`categories.${String(category)}`)
    : text('missingCategory');
}

/** Match the complete typed native identity, never a display name or a partial key. */
export function versionImportRetentionObject(
  value: unknown,
  sourceKey: VersionRecord,
): VersionRecord | undefined {
  if (value == null) return undefined;
  const retention = versionRecord(value);
  if (retention.objects === undefined) return undefined;
  const key = versionRecord(sourceKey.key);
  return versionRows(retention.objects).find((row) => {
    const candidate = versionRecord(row.sourceKey);
    const candidateKey = versionRecord(candidate.key);
    return (
      candidate.kind === sourceKey.kind &&
      Object.keys(candidateKey).length === Object.keys(key).length &&
      Object.entries(key).every(([field, entry]) => candidateKey[field] === entry)
    );
  });
}

/** The server supplies the retention classification; this view never derives it from actions. */
export function VersionImportRetention({
  value,
  source,
  loadDetails,
}: {
  value: unknown;
  source?: VersionRecord | undefined;
  loadDetails?: (() => Promise<unknown>) | undefined;
}) {
  useCurrentLocale();
  const scopeNumber = React.useRef(0);
  const scope = React.useMemo(() => ({ id: ++scopeNumber.current }), [value, source, loadDetails]);
  const request = React.useRef<{ scope: object } | undefined>(undefined);
  const [loaded, setLoaded] = React.useState<{
    scope: object;
    loading: boolean;
    objects?: VersionRecord[];
    error?: string;
  }>();
  React.useEffect(
    () => () => {
      if (request.current?.scope === scope) request.current = undefined;
    },
    [scope],
  );
  if (value == null) return null;
  const retention = versionRecord(value);
  const counts = retentionCounts(retention.counts);
  const state = loaded?.scope === scope ? loaded : undefined;
  const objects =
    retention.objects === undefined ? state?.objects : retentionObjects(retention.objects, counts);
  const readDetails = async () => {
    if (objects || !loadDetails || request.current?.scope === scope) return;
    const current = { scope };
    request.current = current;
    setLoaded({ scope, loading: true });
    try {
      const report = versionRecord(await loadDetails());
      const actualCounts = retentionCounts(report.counts);
      if (CATEGORIES.some((category) => actualCounts[category] !== counts[category]))
        invalidReport();
      const rows = retentionObjects(report.objects, counts);
      if (request.current === current) setLoaded({ scope, loading: false, objects: rows });
    } catch (failure) {
      if (request.current === current)
        setLoaded({
          scope,
          loading: false,
          error: failure instanceof Error ? failure.message : text('detailsFailed'),
        });
    } finally {
      if (request.current === current) request.current = undefined;
    }
  };
  return (
    <section aria-label={text('title')}>
      <h4>{text('title')}</h4>
      <Space orientation="vertical" style={{ width: '100%' }}>
        {CATEGORIES.map((category) => {
          const rows = objects?.filter((row) => row.category === category);
          return (
            <VersionImportDetails
              key={`${scope.id}:${category}`}
              title={text('categoryCount', {
                category: versionImportRetentionCategoryLabel(category),
                count: counts[category],
              })}
              onExpand={() => {
                if (!state?.error) void readDetails();
              }}
            >
              {!rows ? (
                state?.error ? (
                  <Alert
                    type="error"
                    showIcon
                    title={text('detailsFailed')}
                    description={state.error}
                    action={<Button onClick={() => void readDetails()}>{text('retry')}</Button>}
                  />
                ) : loadDetails ? (
                  <div role="status">
                    <Space>
                      <Spin size="small" />
                      <span>{text('loading')}</span>
                    </Space>
                  </div>
                ) : (
                  <Alert type="warning" showIcon title={text('loadingUnavailable')} />
                )
              ) : rows.length === 0 ? (
                <span>{text('empty')}</span>
              ) : (
                <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                  {rows.map((row, index) => {
                    const sourceKey = versionRecord(row.sourceKey);
                    const description = describeVersionSource(source, sourceKey);
                    return (
                      <article
                        key={`${JSON.stringify(sourceKey)}:${index}`}
                        style={{ overflowWrap: 'anywhere' }}
                      >
                        <strong>
                          {description.kindName} · {versionString(row.name) || description.name}
                        </strong>
                        <div>{text(`reasons.${versionString(row.reason)}`)}</div>
                        <div>
                          {text('sourceIdentity')}：<code>{JSON.stringify(sourceKey)}</code>
                        </div>
                        {row.targetKey != null && (
                          <div>
                            {text('targetIdentity')}：
                            <code>{JSON.stringify(versionRecord(row.targetKey))}</code>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </Space>
              )}
            </VersionImportDetails>
          );
        })}
      </Space>
    </section>
  );
}
