import { erText, useErLocale, erMessage, useErMessageState, ErDisplayError } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, Input, Select } from 'antd';
import { useDatabaseEditState, type DatabaseEditSession } from '../edit-sessions';
import type { DatabaseResourceSummary, TablePropertyValues } from '../types';
import type { TableManagerEditState } from './TableManager';

interface TablePropertiesPanelProps {
  editSession?: DatabaseEditSession | undefined;
  draftFingerprint?: string | undefined;
  values: TablePropertyValues;
  resourceName: string;
  resourceOptions?: DatabaseResourceSummary[] | undefined;
  canRename: boolean;
  readOnly?: boolean | undefined;
  onSave?:
    | ((values: TablePropertyValues, expectedFingerprint: string) => void | Promise<string | void>)
    | undefined;
  onEditStateChange?: ((state: TableManagerEditState) => void) | undefined;
}

export function TablePropertiesPanel({
  editSession,
  draftFingerprint = '',
  values,
  resourceName,
  resourceOptions,
  canRename,
  readOnly,
  onSave,
  onEditStateChange,
}: TablePropertiesPanelProps) {
  useErLocale();
  const [draft, setDraft] = useDatabaseEditState(editSession, 'tableProperties', values);
  const [baseline, setBaseline] = useDatabaseEditState(editSession, 'savedTableProperties', values);
  const [fingerprint, setFingerprint] = useDatabaseEditState(
    editSession,
    'tablePropertiesFingerprint',
    draftFingerprint,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useErMessageState('');
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const sourceSignature = JSON.stringify([values, draftFingerprint]);
  const appliedSourceRef = useRef<
    { signature: string; session: DatabaseEditSession | undefined } | undefined
  >(undefined);
  useEffect(() => {
    if (dirty || busy) return;
    const applied = appliedSourceRef.current;
    if (applied?.signature === sourceSignature && applied.session === editSession) return;
    appliedSourceRef.current = { signature: sourceSignature, session: editSession };
    setDraft(values);
    setBaseline(values);
    setFingerprint(draftFingerprint);
  }, [sourceSignature, editSession, dirty, busy]);
  useEffect(() => {
    const state = { dirty, saving: busy };
    editSession?.report('properties', state);
    onEditStateChange?.(state);
  }, [dirty, busy, editSession, onEditStateChange]);
  useEffect(
    () => () => {
      editSession?.report('properties', { dirty: false, saving: false });
      onEditStateChange?.({ dirty: false, saving: false });
    },
    [editSession, onEditStateChange],
  );
  const disabled = Boolean(readOnly || !onSave || busy);
  const change = (key: keyof TablePropertyValues, value: string) => {
    setDraft((current) => ({
      ...current,
      [key]: key === 'tableName' ? value.toUpperCase() : value,
    }));
    setError('');
  };
  async function save() {
    if (disabled || !dirty) return;
    if (!draft.tableName.trim()) {
      setError(erMessage('ui.enterATableName'));
      return;
    }
    editSession?.assertWritable();
    setBusy(true);
    setError('');
    try {
      const nextFingerprint = await onSave?.(
        {
          ...draft,
          tableName: canRename ? draft.tableName.trim() : values.tableName,
        },
        fingerprint,
      );
      if (typeof nextFingerprint === 'string') setFingerprint(nextFingerprint);
      setBaseline(draft);
    } catch (cause) {
      setError(
        cause instanceof ErDisplayError
          ? cause.displayMessage
          : cause instanceof Error
            ? cause.message
            : String(cause),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="er-properties-panel">
      <div className="er-properties-panel__fields">
        <label>
          {erText('ui.database2')}
          {canRename && resourceOptions?.length ? (
            <Select<string>
              aria-label={erText('ui.database2')}
              value={draft.resourceId ?? ''}
              disabled={disabled}
              options={resourceOptions.map((resource) => ({
                value: resource.serviceId,
                label: resource.serviceName,
              }))}
              onChange={(value) => change('resourceId', value)}
            />
          ) : (
            <Input aria-label={erText('ui.database2')} value={resourceName} disabled />
          )}
        </label>
        <label>
          {erText('ui.tableName')}
          <Input
            aria-label={erText('ui.tableName')}
            value={draft.tableName}
            disabled={disabled || !canRename}
            onChange={(event) => change('tableName', event.target.value)}
          />
        </label>
        <label>
          {erText('ui.displayName')}
          <Input
            aria-label={erText('ui.displayName')}
            value={draft.tableLabelName}
            disabled={disabled}
            onChange={(event) => change('tableLabelName', event.target.value)}
          />
        </label>
        <label>
          {erText('ui.softDeleteMarker')}
          <Input
            aria-label={erText('ui.softDeleteMarker')}
            placeholder="IS_VALID=0,REC_STATUS=D"
            value={draft.deleteTagField}
            disabled={disabled}
            onChange={(event) => change('deleteTagField', event.target.value)}
          />
          <small>{erText('ui.columnOrPropertyNamesSeparatedByCommasOrTheMarkerDefaultsTo')}</small>
        </label>
        <label>
          {erText('ui.versionCheckMarker')}
          <Input
            aria-label={erText('ui.versionCheckMarker')}
            placeholder="VERSION,UPDATE_TIME"
            value={draft.checkVersionField}
            disabled={disabled}
            onChange={(event) => change('checkVersionField', event.target.value)}
          />
          <small>
            {erText('ui.columnOrPropertyNamesSeparatedByCommasSubmitTheirPreviousValuesWhen')}
          </small>
        </label>
        <div className="er-properties-panel__flags">
          <Checkbox
            disabled={disabled}
            checked={draft.fulltextSearch === 'T'}
            onChange={(event) => change('fulltextSearch', event.target.checked ? 'T' : 'F')}
          >
            {erText('ui.fullTextSearch')}
          </Checkbox>
          <Checkbox
            disabled={disabled}
            checked={draft.writeOptLog === 'T'}
            onChange={(event) => change('writeOptLog', event.target.checked ? 'T' : 'F')}
          >
            {erText('ui.operationLog')}
          </Checkbox>
        </div>
        <label className="er-properties-panel__description">
          {erText('ui.description2')}
          <Input.TextArea
            aria-label={erText('ui.description2')}
            rows={2}
            value={draft.tableComment}
            disabled={disabled}
            onChange={(event) => change('tableComment', event.target.value)}
          />
        </label>
      </div>
      <div className="er-properties-panel__actions">
        <Button
          size="small"
          disabled={!dirty || busy}
          onClick={() => {
            setDraft(baseline);
            setError('');
          }}
        >
          {erText('ui.undoPropertyChanges')}
        </Button>
        <Button
          size="small"
          type="primary"
          disabled={disabled || !dirty}
          loading={busy}
          onClick={() => void save()}
        >
          {erText('ui.saveProperties')}
        </Button>
        {error ? <Alert type="error" message={error} showIcon /> : null}
      </div>
    </div>
  );
}
