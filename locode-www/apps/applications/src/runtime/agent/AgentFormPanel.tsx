import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { AgentReceiptData } from './AgentReceiptData';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Alert, Button, Space } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import { compileAgentForm, validateAgentFormValues, type AgentFormObject } from '@shenbi/schema';
import {
  AgentRuntimeRequestError,
  type AgentRuntimeClient,
  type AgentRuntimeForm,
} from './agent-runtime-client';
import type { CapabilityStore } from './capability-store';
import { AgentActionForm } from './AgentActionForm';

export interface AgentFormPanelHandle {
  flush(): Promise<boolean>;
}
interface LocalEdit {
  revision: string;
  values: AgentFormObject;
}
const edits = new WeakMap<CapabilityStore, Map<string, LocalEdit>>();

/** Data stays within a login-scoped memory store; persisted drafts are always reauthorized. */
export function AgentFormPanel({
  client,
  scope,
  sessionId,
  fallbackRevision,
  workspaceFormId,
  busy,
  onDismissed,
  onChanged,
  panelRef,
}: {
  client: AgentRuntimeClient;
  scope: CapabilityStore;
  sessionId: string;
  fallbackRevision?: string;
  workspaceFormId?: string;
  busy: boolean;
  onDismissed(): void;
  onChanged?(): void;
  panelRef: Ref<AgentFormPanelHandle>;
}) {
  useCurrentLocale();
  const { t } = useTranslation('agentChat');
  const [form, setForm] = useState<AgentRuntimeForm>();
  const [values, setValues] = useState<AgentFormObject>({});
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [acting, setActing] = useState(false);
  const [formChanged, setFormChanged] = useState(false);
  const [syncBlocked, setSyncBlocked] = useState(false);
  const actionPending = useRef(false);
  const latest = useRef<{ form?: AgentRuntimeForm; values: AgentFormObject; dirty: boolean }>({
    values: {},
    dirty: false,
  });
  const alive = useRef(true);
  const pending = useRef<Promise<boolean> | undefined>(undefined);
  const blocked = useRef(busy);
  blocked.current = busy;
  let cache = edits.get(scope);
  if (!cache) {
    cache = new Map();
    edits.set(scope, cache);
  }
  const localCache = cache;
  const workspaceRevision = workspaceFormId ? fallbackRevision : undefined;

  const flush = async (): Promise<boolean> => {
    if (workspaceFormId && !alive.current) return false;
    if (pending.current) {
      if (!(await pending.current)) return false;
      return flush();
    }
    const snapshot = latest.current;
    if (!snapshot.dirty) return true;
    if (!snapshot.form || blocked.current) return false;
    const save = (async () => {
      try {
        const result = await client.saveForm(sessionId, snapshot.form!.revision, snapshot.values);
        const unchanged = latest.current.values === snapshot.values;
        latest.current = { form: result.form, values: latest.current.values, dirty: !unchanged };
        if (unchanged) localCache.delete(sessionId);
        else
          localCache.set(sessionId, {
            revision: result.form.revision,
            values: latest.current.values,
          });
        if (alive.current) {
          setForm(result.form);
          setError('');
          setSyncBlocked(false);
          onChanged?.();
        }
        return true;
      } catch (failure) {
        if (alive.current) {
          const status = failure instanceof AgentRuntimeRequestError ? failure.status : undefined;
          if (workspaceFormId && (status === 403 || status === 409)) {
            setSyncBlocked(true);
            setError(t(`businessAssistant.form.${status === 409 ? 'syncConflict' : 'syncDenied'}`));
          } else {
            setError(applicationsText('yourInputIsSavedButCannotBe'));
          }
        }
        return false;
      }
    })();
    pending.current = save;
    try {
      return await save;
    } finally {
      pending.current = undefined;
    }
  };
  useImperativeHandle(panelRef, () => ({
    flush: async () => {
      if (actionPending.current) return false;
      if (!(await flush())) return false;
      return latest.current.dirty ? flush() : true;
    },
  }));
  const showChangedForm = () => {
    latest.current = { values: {}, dirty: false };
    setForm(undefined);
    setValues({});
    setLoaded(true);
    setFormChanged(true);
    setSyncBlocked(false);
    setError(t('businessAssistant.form.changed'));
  };
  useEffect(() => {
    alive.current = true;
    setLoaded(false);
    setError('');
    if (workspaceFormId) {
      setFormChanged(false);
      setSyncBlocked(false);
      latest.current = { values: {}, dirty: false };
      setForm(undefined);
      setValues({});
    }
    let cancelled = false;
    void client
      .getForm(sessionId)
      .then(({ form: saved }) => {
        if (cancelled) return;
        if (!saved) {
          localCache.delete(sessionId);
          onDismissed();
          return;
        }
        if (workspaceFormId && workspaceFormId !== saved.formId) {
          showChangedForm();
          return;
        }
        const cached = localCache.get(sessionId);
        // Never apply an older local edit on top of another tab's saved revision.
        const restored = cached?.revision === saved.revision ? cached.values : saved.values;
        latest.current = { form: saved, values: restored, dirty: restored !== saved.values };
        setForm(saved);
        setValues(restored);
        setLoaded(true);
        if (cached && cached.revision !== saved.revision)
          setError(applicationsText('theDraftWasUpdatedElsewhereTheLatest'));
      })
      .catch(() => {
        if (!cancelled) {
          setError(t('businessAssistant.form.restoreFailed'));
          setLoaded(true);
        }
      });
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (latest.current.dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      cancelled = true;
      alive.current = false;
      window.removeEventListener('beforeunload', beforeUnload);
      // The workspace flushes before closing and switching sessions. Scope changes only detach.
      if (!workspaceFormId) void flush();
    };
  }, [client, sessionId, scope, loadAttempt, workspaceFormId, workspaceRevision]);
  useEffect(() => {
    if (!loaded || busy || acting || syncBlocked || !latest.current.dirty) return;
    const timer = setTimeout(() => {
      if (!actionPending.current) void flush();
    }, 500);
    return () => clearTimeout(timer);
  }, [values, loaded, busy, acting, syncBlocked]);
  const reloadParameters = () => {
    setLoaded(false);
    setLoadAttempt((attempt) => attempt + 1);
  };
  const discardLocalChanges = () => {
    if (pending.current || actionPending.current || blocked.current) return;
    localCache.delete(sessionId);
    latest.current = { values: {}, dirty: false };
    setForm(undefined);
    setValues({});
    setError('');
    setSyncBlocked(false);
    reloadParameters();
  };
  const cancel = async () => {
    if (actionPending.current || busy) return;
    actionPending.current = true;
    setActing(true);
    try {
      if (pending.current) await pending.current;
      const revision =
        latest.current.form?.revision ?? (!workspaceFormId ? fallbackRevision : undefined);
      if (!alive.current || !revision || blocked.current) return;
      await client.cancelForm(sessionId, revision);
      localCache.delete(sessionId);
      latest.current.dirty = false;
      if (alive.current) onDismissed();
    } catch {
      if (alive.current) setError(applicationsText('cancellationFailedTheDraftMayHaveChanged'));
    } finally {
      actionPending.current = false;
      if (alive.current) setActing(false);
    }
  };
  const actionStep = async (operation: 'submit' | 'refresh') => {
    if (actionPending.current || busy) return;
    actionPending.current = true;
    setActing(true);
    setError('');
    try {
      if (!(await flush())) return;
      const current = latest.current.form;
      if (!current) return;
      // Flush any edits made while the first save was in flight before taking the revision.
      if (latest.current.dirty && !(await flush())) return;
      if (!alive.current || blocked.current) return;
      const response =
        operation === 'refresh'
          ? await client.getForm(sessionId)
          : await client.submitForm(sessionId, latest.current.form!.revision);
      if (workspaceFormId && response.form && response.form.formId !== workspaceFormId) {
        if (alive.current) showChangedForm();
        return;
      }
      if (response.form) {
        if (alive.current) onChanged?.();
        latest.current = { form: response.form, values: response.form.values, dirty: false };
        if (alive.current) {
          setForm(response.form);
          setValues(response.form.values);
          setCollapsed(false);
        }
      }
    } catch {
      if (alive.current) {
        if (operation === 'submit') {
          const current = latest.current.form;
          if (current) {
            const unresolved: AgentRuntimeForm = { ...current, execution: { status: 'unknown' } };
            latest.current.form = unresolved;
            setForm(unresolved);
          }
          setError(applicationsText('noSubmissionResponseWasReceivedCheckThe'));
        } else setError(applicationsText('statusIsTemporarilyUnavailableCheckPermissionsAnd'));
      }
    } finally {
      actionPending.current = false;
      if (alive.current) setActing(false);
    }
  };
  const compiled = form ? compileAgentForm(form.inputSchema) : undefined;
  const canSubmit =
    compiled?.supported && validateAgentFormValues(compiled.form, values, 'submit').length === 0;
  const execution = form?.execution;
  const payload = execution?.result as
    | { code?: unknown; message?: unknown; data?: unknown }
    | undefined;
  const rejected =
    execution?.status === 'received' && typeof payload?.code === 'number' && payload.code !== 0;
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <strong>{form?.title || applicationsText('additionalParameters')}</strong>
      {error && <Alert type="warning" title={error} />}
      {syncBlocked && (
        <Space wrap>
          <Button disabled={busy || acting} onClick={() => void flush()}>
            {applicationsText('retrySynchronization')}
          </Button>
          <Button disabled={busy || acting} onClick={discardLocalChanges}>
            {t('businessAssistant.form.discardLocalChanges')}
          </Button>
        </Space>
      )}
      {!loaded && <span>{applicationsText('loadingParameters')}</span>}
      {form && (
        <>
          <Button onClick={() => setCollapsed((value) => !value)}>
            {collapsed
              ? applicationsText('expandInformation')
              : applicationsText('collapseInformation')}
          </Button>
          {!collapsed && (
            <AgentActionForm
              inputSchema={form.inputSchema}
              parameterOptions={form.parameterOptions}
              values={values}
              disabled={busy || acting || (!!execution && !rejected)}
              onChange={(next) => {
                latest.current = { ...latest.current, values: next, dirty: true };
                localCache.set(sessionId, {
                  revision: latest.current.form!.revision,
                  values: next,
                });
                setValues(next);
              }}
            />
          )}
          {(!execution || rejected) && (
            <Space>
              <Button
                type="primary"
                loading={acting}
                disabled={
                  !form.executionEnabled ||
                  !canSubmit ||
                  busy ||
                  (rejected && !latest.current.dirty)
                }
                onClick={() => void actionStep('submit')}
              >
                {applicationsText('submit')}
              </Button>
              <Button disabled={busy || acting} onClick={() => void cancel()}>
                {applicationsText('cancel')}
              </Button>
            </Space>
          )}
          {execution?.status === 'received' && (
            <>
              <Alert
                type={payload?.code === 0 ? 'info' : 'warning'}
                title={
                  execution.asyncRun && payload?.code === 0
                    ? applicationsText('theAsynchronousRequestWasAcceptedTheBusiness')
                    : typeof payload?.message === 'string' && payload.message
                      ? payload.message
                      : applicationsText('aPIResponseReceived')
                }
              />
              {execution.asyncRun && payload?.code === 0 && (
                <span>
                  {applicationsText('thisReceiptOnlyConfirmsAcceptanceVerifyThe')}
                  {typeof payload.message === 'string'
                    ? applicationsText('serverResponse', { value0: payload.message })
                    : ''}
                </span>
              )}
              {payload?.data !== undefined && <AgentReceiptData value={payload.data} />}
              {rejected && <span>{applicationsText('yourInputIsSavedCorrectItUsing')}</span>}
              <Button disabled={busy || acting} onClick={() => void cancel()}>
                {applicationsText('close')}
              </Button>
            </>
          )}
          {execution && execution.status !== 'received' && (
            <>
              <Alert type="warning" title={applicationsText('theResultHasNotBeenConfirmedCheck')} />
              <Button disabled={busy || acting} onClick={() => void actionStep('refresh')}>
                {applicationsText('checkStatus')}
              </Button>
              <Button disabled={busy || acting} onClick={() => void cancel()}>
                {applicationsText('closeCardDoesNotUndoTheOperation')}
              </Button>
            </>
          )}
        </>
      )}
      {!form && loaded && !workspaceFormId && fallbackRevision && (
        <Button disabled={busy} onClick={() => void cancel()}>
          {applicationsText('cancelCurrentOperation')}
        </Button>
      )}
      {!form && loaded && (
        <Button
          disabled={busy}
          onClick={() => {
            if (formChanged) {
              onDismissed();
              return;
            }
            reloadParameters();
          }}
        >
          {t('businessAssistant.form.retryRestore')}
        </Button>
      )}
    </Space>
  );
}
