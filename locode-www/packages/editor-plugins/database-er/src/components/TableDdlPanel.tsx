import React, { useEffect, useState } from 'react';
import { Alert, Button, Tabs } from 'antd';
import { RefreshCw } from 'lucide-react';
import { erMessage, erText, useErLocale, useErMessageState } from '../i18n';
import type { DatabaseTableDdlReadResult } from '../types';

interface TableDdlPanelProps {
  readDdl?: (() => Promise<DatabaseTableDdlReadResult>) | undefined;
  revision?: string | undefined;
  hasUnsavedChanges: boolean;
  saving: boolean;
  children?: React.ReactNode;
}

export function TableDdlPanel({
  readDdl,
  revision,
  hasUnsavedChanges,
  saving,
  children,
}: TableDdlPanelProps) {
  useErLocale();
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<DatabaseTableDdlReadResult>();
  const [activeDdl, setActiveDdl] = useState('create');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useErMessageState();
  const blocked = hasUnsavedChanges || saving;
  const pending = loading || (!result && !error);

  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    setError(undefined);
    setLoading(false);
    if (!readDdl || blocked) return;
    setLoading(true);
    void readDdl()
      .then((value) => {
        if (cancelled) return;
        if (
          !value ||
          (typeof value.createSql !== 'string' && !value.createError) ||
          (!Array.isArray(value.publishSql) && !value.publishError)
        ) {
          setError(erMessage('ui.tableDdlResponseInvalid'));
          return;
        }
        setResult(value);
        setActiveDdl(value.publishSql?.some((sql) => sql.trim()) ? 'publish' : 'create');
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [readDdl, revision, blocked, reloadKey, setError]);

  return (
    <div className="er-table-drawer__panel er-table-drawer__panel--ddl">
      <div className="er-table-ddl__toolbar">
        <span className="er-table-ddl__hint">{erText('ui.tableDdlSavedDesignHint')}</span>
        <Button
          icon={<RefreshCw size={14} />}
          disabled={!readDdl || blocked}
          loading={loading}
          onClick={() => setReloadKey((value) => value + 1)}
        >
          {erText('ui.refreshTableDdl')}
        </Button>
        {children}
      </div>
      {blocked ? (
        <Alert type="info" message={erText('ui.saveTableChangesToReadDdl')} />
      ) : !readDdl ? (
        <Alert type="info" message={erText('ui.tableDdlRequiresSavedDraft')} />
      ) : error ? (
        <Alert type="error" message={error} />
      ) : (
        <>
          {result?.publishError && activeDdl !== 'publish' ? (
            <Alert type="error" message={result.publishError} />
          ) : null}
          <Tabs
            className="er-table-ddl__tabs"
            activeKey={activeDdl}
            onChange={setActiveDdl}
            aria-busy={pending}
            items={[
              {
                key: 'publish',
                label: erText('ui.publishTableDdl'),
                children: pending ? (
                  <p className="er-table-ddl__empty" role="status">
                    {erText('ui.loadingTableDdl')}
                  </p>
                ) : result?.publishError ? (
                  <Alert type="error" message={result.publishError} />
                ) : result?.publishSql?.some((sql) => sql.trim()) ? (
                  <pre className="er-table-ddl__sql">
                    <code>{result.publishSql.join('\n\n')}</code>
                  </pre>
                ) : (
                  <p className="er-table-ddl__empty">{erText('ui.noPublishTableDdl')}</p>
                ),
              },
              {
                key: 'create',
                label: erText('ui.createTableDdl'),
                children: pending ? (
                  <p className="er-table-ddl__empty" role="status">
                    {erText('ui.loadingTableDdl')}
                  </p>
                ) : result?.createError ? (
                  <Alert type="error" message={result.createError} />
                ) : result?.createSql?.trim() ? (
                  <pre className="er-table-ddl__sql">
                    <code>{result.createSql}</code>
                  </pre>
                ) : (
                  <p className="er-table-ddl__empty">{erText('ui.noCreateTableDdl')}</p>
                ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
