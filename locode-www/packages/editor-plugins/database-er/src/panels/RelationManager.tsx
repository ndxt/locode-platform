import { erText, useErLocale, erMessage, useErMessageState, ErDisplayError } from '../i18n';
import { normalizeDatabaseIdentifier } from '../table-identity';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Select } from 'antd';
import { EditorDrawer } from '@shenbi/editor-ui/editor-drawer';
import { Settings2, Plus, Trash2, Upload } from 'lucide-react';
import { isCrossDatabaseRelation, relationDetails } from '../relation-properties';
import type { RelationEdge, RelationEdgeData, TableNode } from '../types';

export function RelationManager({
  edge,
  parent,
  child,
  onSave,
  onClose,
  initialHeight,
  onHeightChange,
  readOnly = false,
  onPublish,
  publishDisabledReason,
}: {
  edge: RelationEdge;
  parent: TableNode;
  child: TableNode;
  onSave(values: RelationEdgeData): void;
  onClose(): void;
  initialHeight?: number | undefined;
  onHeightChange?: ((height: number) => void) | undefined;
  readOnly?: boolean;
  onPublish?: (() => Promise<void>) | undefined;
  publishDisabledReason?: string | undefined;
}) {
  useErLocale();
  const [name, setName] = useState(edge.data?.relationName ?? '');
  const [details, setDetails] = useState(() =>
    Object.entries(relationDetails(edge)).map(([parentColumn, childColumn]) => ({
      parentColumn,
      childColumn,
    })),
  );
  const [error, setError] = useErMessageState('');
  const [busy, setBusy] = useState(false);
  const [published, setPublished] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const inputFingerprint = JSON.stringify([name, details]);
  const [savedFingerprint, setSavedFingerprint] = useState(inputFingerprint);
  const dirty = inputFingerprint !== savedFingerprint;
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  function save() {
    if (readOnly || locked.current) return;
    if (!name.trim()) {
      setError(erMessage('ui.enterARelationName'));
      return;
    }
    if (!details.length || details.some((detail) => !detail.parentColumn || !detail.childColumn)) {
      setError(erMessage('ui.selectColumnsAtBothEndsOfTheRelation'));
      return;
    }
    if (
      new Set(details.map((detail) => normalizeDatabaseIdentifier(detail.parentColumn))).size !==
        details.length ||
      new Set(details.map((detail) => normalizeDatabaseIdentifier(detail.childColumn))).size !==
        details.length
    ) {
      setError(erMessage('ui.aColumnCannotBeMappedMoreThanOnce'));
      return;
    }
    try {
      onSave({
        relationName: name.trim(),
        relationDetail: Object.fromEntries(
          details.map((detail) => [detail.parentColumn, detail.childColumn]),
        ),
      });
      setSavedFingerprint(inputFingerprint);
      setPublished(false);
      setError('');
    } catch (cause) {
      setError(
        cause instanceof ErDisplayError
          ? cause.displayMessage
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    }
  }
  const crossDatabase = isCrossDatabaseRelation(edge, [parent, child]);
  async function publish() {
    if (
      !onPublish ||
      readOnly ||
      locked.current ||
      dirty ||
      crossDatabase ||
      uncertain ||
      publishDisabledReason
    )
      return;
    locked.current = true;
    setBusy(true);
    setError('');
    setPublished(false);
    try {
      await onPublish();
      if (mounted.current) setPublished(true);
    } catch (cause) {
      if (mounted.current) {
        setUncertain((cause as { committed?: boolean })?.committed === true);
        setError(
          cause instanceof ErDisplayError
            ? cause.displayMessage
            : cause instanceof Error
              ? cause.message
              : String(cause),
        );
      }
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <EditorDrawer
      className="er-table-drawer"
      title={erText('ui.relation', { value1: parent.data.tableName, value2: child.data.tableName })}
      initialHeight={initialHeight}
      onHeightChange={onHeightChange}
      onClose={() => {
        if (!locked.current) onClose();
      }}
      tabs={[
        {
          id: 'properties',
          label: (
            <>
              <Settings2 size={14} />
              {erText('ui.properties')}
            </>
          ),
        },
      ]}
      activeTab="properties"
      tabsLabel={erText('ui.relationDetails')}
    >
      <div className="er-properties-panel" style={{ overflow: 'auto', flex: 1 }}>
        <Alert
          type="info"
          showIcon
          message={
            crossDatabase
              ? erText('ui.crossDatabaseRelationsUseDashedLinesAndAreStoredOnlyInThe')
              : erText('ui.relationsWithinOneDatabaseUseSolidLinesPropertiesAreSavedInThe')
          }
        />
        <label>
          {erText('ui.relationName')}
          <Input
            aria-label={erText('ui.relationName')}
            value={name}
            disabled={readOnly || busy}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <div style={{ margin: '12px 0 6px' }}>{erText('ui.relationColumnMappings')}</div>
        {details.map((detail, index) => (
          <div key={index} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
            <Select<string>
              aria-label={erText('ui.parentTableColumn', { value1: index + 1 })}
              style={{ minWidth: 200 }}
              value={detail.parentColumn || ''}
              placeholder={parent.data.tableName}
              disabled={readOnly || busy}
              options={parent.data.columns.map((column) => ({
                value: column.name,
                label: column.name,
              }))}
              onChange={(parentColumn) =>
                setDetails((current) =>
                  current.map((item, row) => (row === index ? { ...item, parentColumn } : item)),
                )
              }
            />
            <span>→</span>
            <Select<string>
              aria-label={erText('ui.childTableColumn', { value1: index + 1 })}
              style={{ minWidth: 200 }}
              value={detail.childColumn || ''}
              placeholder={child.data.tableName}
              disabled={readOnly || busy}
              options={child.data.columns.map((column) => ({
                value: column.name,
                label: column.name,
              }))}
              onChange={(childColumn) =>
                setDetails((current) =>
                  current.map((item, row) => (row === index ? { ...item, childColumn } : item)),
                )
              }
            />
            <Button
              aria-label={erText('ui.deleteRelationColumn', { value1: index + 1 })}
              disabled={readOnly || busy}
              icon={<Trash2 size={14} />}
              onClick={() => setDetails((current) => current.filter((_, row) => row !== index))}
            />
          </div>
        ))}
        <div className="er-properties-panel__actions">
          <Button
            disabled={readOnly || busy}
            icon={<Plus size={14} />}
            onClick={() =>
              setDetails((current) => [...current, { parentColumn: '', childColumn: '' }])
            }
          >
            {erText('ui.addRelationColumn')}
          </Button>
          <Button type="primary" disabled={readOnly || busy} onClick={save}>
            {erText('ui.saveRelationProperties')}
          </Button>
          {onPublish && !crossDatabase && (
            <Button
              disabled={readOnly || busy || dirty || uncertain || Boolean(publishDisabledReason)}
              loading={busy}
              icon={<Upload size={14} />}
              onClick={() => void publish()}
            >
              {erText('ui.publishCurrentRelation')}
            </Button>
          )}
        </div>
        {onPublish && !crossDatabase && (dirty || publishDisabledReason) && (
          <Alert
            type="info"
            message={
              dirty
                ? erText('ui.relationPropertiesChangedSaveThemBeforePublishing')
                : publishDisabledReason
            }
          />
        )}
        {published && !dirty && <Alert type="success" message={erText('ui.relationPublished')} />}
        {uncertain ? (
          <Alert
            type="warning"
            message={erText('ui.theRelationWasSubmittedButTheResultIsUnconfirmedCloseThePanel')}
            description={error || undefined}
          />
        ) : error ? (
          <Alert type="error" message={error} />
        ) : null}
      </div>
    </EditorDrawer>
  );
}
