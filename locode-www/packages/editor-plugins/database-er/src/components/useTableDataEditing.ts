import { erText, erMessage, useErMessageState, ErDisplayError } from '../i18n';
import { useDatabaseEditState, type DatabaseEditSession } from '../edit-sessions';
import { useEffect, useRef, useState } from 'react';
import type { ColumnDef, DatabaseTableDataReadResult } from '../types';
import {
  buildTableDataValues,
  createTableDataForm,
  tableDataFormDirty,
  tableDataMutationUncertain,
  tableDataPrimaryKey,
  type TableDataFieldValue,
  type TableDataFormValues,
  type TableDataPrimaryKey,
  type TableDataRow,
} from './table-data-model';

export type TableDataLeaveGuard = () => Promise<boolean>;
export interface TableDataDraft {
  id: string;
  original?: TableDataRow;
  form: TableDataFormValues;
  deleted: boolean;
  status: 'pending' | 'error' | 'unknown';
  error?: string | undefined;
  errors: Record<string, string>;
}
export interface TableDataGridRow {
  id: string;
  row: TableDataRow;
}
interface ActiveCell {
  id: string;
  field: string;
  value: TableDataFieldValue;
  initial: TableDataFieldValue;
  original?: TableDataRow;
}
interface Options {
  editSession?: DatabaseEditSession | undefined;
  columns: readonly ColumnDef[];
  result?: DatabaseTableDataReadResult | null | undefined;
  loading?: boolean | undefined;
  error?: string | undefined;
  disabledReason?: string | undefined;
  onCreate?: ((values: TableDataRow) => Promise<TableDataRow | void>) | undefined;
  onUpdate?: ((keys: TableDataPrimaryKey, values: TableDataRow) => Promise<void>) | undefined;
  onDelete?: ((keys: TableDataPrimaryKey) => Promise<void>) | undefined;
  onRefresh?: (() => void) | undefined;
  onEditStateChange?: ((state: { dirty: boolean; saving: boolean }) => void) | undefined;
  onLeaveGuardChange?: ((guard: TableDataLeaveGuard | null) => void) | undefined;
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Row drafts are independent of ER document/structure saves. No write occurs until save(). */
export function useTableDataEditing(options: Options) {
  const { columns, result, loading, error } = options;
  const [drafts, setDrafts] = useDatabaseEditState<Record<string, TableDataDraft>>(
    options.editSession,
    'dataDrafts',
    {},
  );
  const draftsRef = useRef(drafts);
  const [active, setActive] = useDatabaseEditState<ActiveCell | null>(
    options.editSession,
    'activeCell',
    null,
  );
  const activeRef = useRef(active);
  const [confirmed, setConfirmed] = useState<Record<string, TableDataRow | null>>({});
  const [saving, setSaving] = useDatabaseEditState(options.editSession, 'dataSaving', false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const [notice, setNotice] = useErMessageState('');
  const [leaveOpen, setLeaveOpen] = useState(false);
  const leaveResolver = useRef<((allow: boolean) => void) | null>(null);
  const [verification, setVerification] = useState<'idle' | 'reading' | 'ready'>('idle');
  const verificationBase = useRef(result);
  const callbacks = useRef(options);
  callbacks.current = options;

  const writeDrafts = (next: Record<string, TableDataDraft>) => {
    draftsRef.current = next;
    setDrafts(next);
  };
  const writeActive = (next: ActiveCell | null) => {
    activeRef.current = next;
    setActive(next);
  };
  const keyOf = (row: TableDataRow, index: number) => {
    const keys = tableDataPrimaryKey(columns, row).keys;
    return keys ? `key:${JSON.stringify(keys)}` : `read:${index}`;
  };
  const serverRows = (result?.rows ?? []).map((row, index) => ({ id: keyOf(row, index), row }));
  const knownIds = new Set(serverRows.map(({ id }) => id));
  const rows: TableDataGridRow[] = [
    ...Object.values(drafts)
      .filter((draft) => !draft.original)
      .reverse()
      .map(({ id }) => ({ id, row: {} })),
    ...serverRows
      .filter(({ id }) => confirmed[id] !== null)
      .map(({ id, row }) => ({
        id,
        row: confirmed[id] ?? row,
      })),
    ...Object.entries(confirmed)
      .filter(([id, row]) => row && !knownIds.has(id))
      .map(([id, row]) => ({ id, row: row! })),
    ...Object.values(drafts)
      .filter((draft) => draft.original && !knownIds.has(draft.id) && !confirmed[draft.id])
      .map((draft) => ({ id: draft.id, row: draft.original! })),
  ];
  const findRow = (id: string) => rows.find((row) => row.id === id);
  const formFor = (item: TableDataGridRow) =>
    draftsRef.current[item.id]?.form ?? createTableDataForm(columns, item.row);
  const hasUnknown = Object.values(drafts).some((draft) => draft.status === 'unknown');
  const dirty =
    Object.keys(drafts).length > 0 ||
    Boolean(
      active &&
      (active.value.mode !== active.initial.mode || active.value.text !== active.initial.text),
    );

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      leaveResolver.current?.(false);
      callbacks.current.onEditStateChange?.({ dirty: false, saving: false });
    };
  }, []);
  useEffect(() => {
    options.editSession?.report('data', { dirty, saving });
    callbacks.current.onEditStateChange?.({ dirty, saving });
  }, [dirty, saving]);
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, saving]);
  // A successful new read supersedes acknowledged overlays; errors never requeue confirmed writes.
  useEffect(() => {
    if (result) setConfirmed({});
  }, [result]);
  useEffect(() => {
    if (verification === 'reading' && !loading) {
      if (error) setVerification('idle');
      else if (result && result !== verificationBase.current) setVerification('ready');
    }
  }, [result, loading, error, verification]);

  const commitActive = () => {
    const cell = activeRef.current;
    if (!cell) return draftsRef.current;
    writeActive(null);
    if (cell.value.mode === cell.initial.mode && cell.value.text === cell.initial.text)
      return draftsRef.current;
    const existing = draftsRef.current[cell.id];
    const original = existing?.original ?? cell.original;
    const initial = createTableDataForm(columns, original);
    const form = {
      ...(existing?.form ?? initial),
      [cell.field]: cell.value.mode === 'default' && original ? initial[cell.field]! : cell.value,
    };
    const errors: Record<string, string> = Object.defineProperties(
      {},
      Object.getOwnPropertyDescriptors(existing?.errors ?? {}),
    );
    delete errors[cell.field];
    const next = { ...draftsRef.current };
    if (original && !tableDataFormDirty(form, initial) && !existing?.deleted) delete next[cell.id];
    else
      next[cell.id] = {
        id: cell.id,
        ...(original ? { original } : {}),
        form,
        deleted: existing?.deleted ?? false,
        status: 'pending',
        errors,
      };
    writeDrafts(next);
    return next;
  };
  const begin = (item: TableDataGridRow, field: string) => {
    if (busy.current || loading || hasUnknown || options.disabledReason) return;
    commitActive();
    const draft = draftsRef.current[item.id];
    const value = formFor(item)[field] ?? { mode: 'default' as const, text: '' };
    writeActive({
      id: item.id,
      field,
      value: { ...value },
      initial: { ...value },
      ...(draft && !draft.original ? {} : { original: draft?.original ?? item.row }),
    });
  };
  const patchActive = (value: TableDataFieldValue) => {
    if (activeRef.current && !busy.current) writeActive({ ...activeRef.current, value });
  };
  const add = () => {
    if (busy.current || loading || hasUnknown || options.disabledReason || !options.onCreate)
      return undefined;
    commitActive();
    const id = `new:${crypto.randomUUID()}`;
    const draft: TableDataDraft = {
      id,
      form: createTableDataForm(columns),
      deleted: false,
      status: 'pending',
      errors: {},
    };
    writeDrafts({ ...draftsRef.current, [id]: draft });
    return { id, row: {} };
  };
  const toggleDelete = (item: TableDataGridRow) => {
    if (busy.current || loading || hasUnknown || options.disabledReason) return;
    commitActive();
    const existing = draftsRef.current[item.id];
    const next = { ...draftsRef.current };
    if (existing && !existing.original) delete next[item.id];
    else {
      const original = existing?.original ?? item.row;
      const form = existing?.form ?? createTableDataForm(columns, original);
      const deleted = !existing?.deleted;
      if (!deleted && !tableDataFormDirty(form, createTableDataForm(columns, original)))
        delete next[item.id];
      else
        next[item.id] = {
          id: item.id,
          original,
          form,
          deleted,
          status: 'pending',
          errors: existing?.errors ?? {},
        };
    }
    writeDrafts(next);
  };
  const discard = () => {
    if (busy.current) return;
    writeActive(null);
    writeDrafts({});
    setNotice('');
    setVerification('idle');
  };
  const save = async (): Promise<boolean> => {
    if (busy.current || saving || loading) return false;
    options.editSession?.assertWritable();
    const snapshot = commitActive();
    const batch = Object.values(snapshot);
    if (!batch.length) return true;
    if (options.disabledReason || batch.some((draft) => draft.status === 'unknown')) return false;
    const validated = batch.map((draft) => ({
      draft,
      built: buildTableDataValues(columns, draft.form, draft.original),
    }));
    const invalid = validated.filter(
      ({ draft, built }) => !draft.deleted && Object.keys(built.errors).length,
    );
    if (invalid.length) {
      const next = { ...snapshot };
      for (const { draft, built } of invalid) next[draft.id] = { ...draft, errors: built.errors };
      writeDrafts(next);
      const first = invalid[0]!;
      const field = Object.keys(first.built.errors)[0]!;
      begin(
        findRow(first.draft.id) ?? { id: first.draft.id, row: first.draft.original ?? {} },
        field,
      );
      setNotice(erMessage('ui.correctTheMarkedFieldsBeforeSaving'));
      return false;
    }
    busy.current = true;
    setSaving(true);
    setNotice('');
    let successCount = 0;
    let complete = true;
    for (const { draft, built } of validated) {
      if (!mounted.current) {
        busy.current = false;
        setSaving(false);
        options.editSession?.report('data', {
          dirty: Object.keys(draftsRef.current).length > 0,
          saving: false,
        });
        return false;
      }
      try {
        const keys = draft.original ? tableDataPrimaryKey(columns, draft.original) : undefined;
        let acknowledged: TableDataRow | null;
        if (!draft.original) {
          if (!options.onCreate)
            throw new ErDisplayError(erMessage('ui.theHostDoesNotSupportRecordCreation'));
          const created = await options.onCreate(built.values);
          acknowledged = { ...built.values, ...created };
        } else if (draft.deleted) {
          if (!keys?.keys) throw new Error(keys?.error ?? erText('ui.primaryKeyIsMissing'));
          if (!options.onDelete)
            throw new ErDisplayError(erMessage('ui.theHostDoesNotSupportRecordDeletion'));
          await options.onDelete(keys.keys);
          acknowledged = null;
        } else {
          if (!keys?.keys) throw new Error(keys?.error ?? erText('ui.primaryKeyIsMissing'));
          if (!options.onUpdate)
            throw new ErDisplayError(erMessage('ui.theHostDoesNotSupportRecordEditing'));
          if (Object.keys(built.values).length) await options.onUpdate(keys.keys, built.values);
          acknowledged = { ...draft.original, ...built.values };
        }
        const acknowledgedId =
          !draft.original && acknowledged && tableDataPrimaryKey(columns, acknowledged).keys
            ? keyOf(acknowledged, 0)
            : draft.id;
        setConfirmed((current) => ({ ...current, [acknowledgedId]: acknowledged }));
        const next = { ...draftsRef.current };
        delete next[draft.id];
        writeDrafts(next);
        successCount += 1;
      } catch (caught) {
        const unknown = tableDataMutationUncertain(caught);
        writeDrafts({
          ...draftsRef.current,
          [draft.id]: { ...draft, status: unknown ? 'unknown' : 'error', error: messageOf(caught) },
        });
        setVerification('idle');
        complete = false;
        break;
      }
    }
    options.editSession?.report('data', {
      dirty: Object.keys(draftsRef.current).length > 0,
      saving: false,
    });
    busy.current = false;
    setSaving(false);
    setNotice(
      complete
        ? erMessage('ui.changesSaved', { value1: successCount })
        : erMessage('ui.changesSavedRemainingChangesArePreserved', { value1: successCount }),
    );
    // Refresh is a read, never part of the mutation try/catch or a reason to replay a write.
    if (mounted.current && successCount && options.onRefresh) {
      try {
        options.onRefresh();
      } catch {
        setNotice(erMessage('ui.changesWereSavedButTheLatestDataCouldNotBeLoadedRefresh'));
      }
    }
    return complete;
  };

  const finishLeave = (allow: boolean) => {
    setLeaveOpen(false);
    leaveResolver.current?.(allow);
    leaveResolver.current = null;
  };
  const requestLeave: TableDataLeaveGuard = () => {
    if (busy.current) return Promise.resolve(false);
    commitActive();
    if (!Object.keys(draftsRef.current).length) return Promise.resolve(true);
    leaveResolver.current?.(false);
    setLeaveOpen(true);
    return new Promise((resolve) => {
      leaveResolver.current = resolve;
    });
  };
  const latestLeave = useRef(requestLeave);
  latestLeave.current = requestLeave;
  useEffect(() => {
    options.onLeaveGuardChange?.(() => latestLeave.current());
    return () => options.onLeaveGuardChange?.(null);
  }, [options.onLeaveGuardChange]);

  return {
    rows,
    drafts,
    active,
    dirty,
    saving,
    hasUnknown,
    notice,
    leaveOpen,
    verification,
    begin,
    patchActive,
    commitActive,
    cancelActive: () => writeActive(null),
    add,
    toggleDelete,
    formFor,
    save,
    discard,
    requestLeave,
    finishLeave,
    refreshVerification: () => {
      if (!options.onRefresh || busy.current || loading) return;
      verificationBase.current = result;
      setVerification('reading');
      options.onRefresh();
    },
    resolveUnknown: (applied: boolean) => {
      if (verification !== 'ready') return;
      const next = { ...draftsRef.current };
      for (const draft of Object.values(next)) {
        if (draft.status !== 'unknown') continue;
        if (applied) delete next[draft.id];
        else next[draft.id] = { ...draft, status: 'pending', error: undefined };
      }
      writeDrafts(next);
      setVerification('idle');
    },
  };
}
