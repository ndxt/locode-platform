import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Space } from 'antd';
import { compileAgentForm, validateAgentFormValues, type AgentFormObject } from '@shenbi/schema';
import { AgentActionForm } from './AgentActionForm';
import type { AgentNavigationTarget } from './agent-runtime-client';
import type { CapabilityStore } from './capability-store';

const edits = new WeakMap<
  CapabilityStore,
  Map<string, { revision?: string | undefined; values: AgentFormObject }>
>();

/** Transient navigation inputs use the same controls as API inputs, with one open action. */
export function AgentNavigationCard({
  target,
  option,
  onOpen,
  onSave,
  scope,
  sessionId,
  busy = false,
}: {
  target: AgentNavigationTarget;
  option?: number | undefined;
  busy?: boolean;
  scope?: CapabilityStore | undefined;
  sessionId?: string | undefined;
  onOpen: (target: AgentNavigationTarget) => Promise<void>;
  onSave?: ((target: AgentNavigationTarget) => Promise<AgentNavigationTarget>) | undefined;
}) {
  useCurrentLocale();
  let cache = scope ? edits.get(scope) : undefined;
  if (scope && !cache) {
    cache = new Map();
    edits.set(scope, cache);
  }
  const cacheKey =
    sessionId && target.navigationId ? `${sessionId}:${target.navigationId}` : undefined;
  const cached = cacheKey ? cache?.get(cacheKey) : undefined;
  const restored = cached && cached.revision === target.parameterRevision;
  const initial = restored ? cached.values : (target.parameterValues ?? {});
  const [values, setValues] = useState(initial);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef({ target, values: initial, dirty: !!restored });
  const saving = useRef<Promise<boolean> | undefined>(undefined);
  const alive = useRef(true);
  const saveHandler = useRef(onSave);
  saveHandler.current = onSave;
  const flush = async (): Promise<boolean> => {
    if (saving.current) {
      if (!(await saving.current)) return false;
      return flush();
    }
    const snapshot = latest.current;
    if (!snapshot.dirty || !saveHandler.current) return true;
    const operation = (async () => {
      try {
        const saved = await saveHandler.current!({
          ...snapshot.target,
          parameterValues: snapshot.values,
        });
        const unchanged = latest.current.values === snapshot.values;
        latest.current = { target: saved, values: latest.current.values, dirty: !unchanged };
        if (cacheKey && cache) {
          if (unchanged) cache.delete(cacheKey);
          else
            cache.set(cacheKey, {
              revision: saved.parameterRevision,
              values: latest.current.values,
            });
        }
        if (alive.current) setError('');
        return true;
      } catch {
        if (alive.current) setError(applicationsText('yourInputIsSavedButCannotBe2'));
        return false;
      }
    })();
    saving.current = operation;
    try {
      return await operation;
    } finally {
      saving.current = undefined;
    }
  };
  useEffect(() => {
    alive.current = true;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (latest.current.dirty && saveHandler.current) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    // Unsynced edits stay in login-scoped memory. Never issue a late request during logout.
    return () => {
      alive.current = false;
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, []);
  useEffect(() => {
    if (busy || !latest.current.dirty || !onSave) return;
    const timer = setTimeout(() => void flush(), 500);
    return () => clearTimeout(timer);
  }, [values, busy, onSave]);
  const compiled = useMemo(
    () => (target.inputSchema ? compileAgentForm(target.inputSchema) : undefined),
    [target.inputSchema],
  );
  const issue =
    target.parameterIssue ||
    (compiled && !compiled.supported
      ? applicationsText('thePageParameterContractIsNotSupported')
      : '');
  const missing = compiled?.supported
    ? validateAgentFormValues(compiled.form, values, 'submit')
    : [];
  return (
    <Space orientation="vertical" style={{ width: '100%' }}>
      <span>
        {target.title}
        {option ? applicationsText('navigationOption', { value0: option }) : ''}
      </span>
      {target.description && <span>{target.description}</span>}
      {error && (
        <Alert
          type="warning"
          title={error}
          action={
            <Button disabled={busy || opening} onClick={() => void flush()}>
              {applicationsText('retrySynchronization')}
            </Button>
          }
        />
      )}
      {issue ? (
        <Alert type="info" title={issue} />
      ) : (
        <>
          {compiled?.supported && compiled.form.fields.length > 0 && (
            <AgentActionForm
              purpose="page"
              inputSchema={target.inputSchema}
              parameterOptions={target.parameterOptions}
              values={values}
              disabled={opening || busy}
              onChange={(next) => {
                latest.current = { ...latest.current, values: next, dirty: true };
                if (cacheKey && cache)
                  cache.set(cacheKey, {
                    revision: latest.current.target.parameterRevision,
                    values: next,
                  });
                setValues(next);
              }}
            />
          )}
          <Button
            aria-label={
              option
                ? applicationsText('openNavigationTarget', {
                    value0: target.title,
                    value1: option,
                    value2: target.description ?? '',
                  })
                : undefined
            }
            disabled={opening || busy || missing.length > 0}
            loading={opening}
            onClick={async () => {
              if (opening || busy) return;
              setOpening(true);
              try {
                if (!(await flush())) return;
                if (latest.current.dirty && !(await flush())) return;
                await onOpen({
                  ...latest.current.target,
                  ...(compiled ? { parameterValues: latest.current.values } : {}),
                });
              } finally {
                if (alive.current) setOpening(false);
              }
            }}
          >
            {target.source === 'menu'
              ? applicationsText('openMenu')
              : target.source === 'task'
                ? applicationsText('openTask')
                : applicationsText('openPage')}
            ：{target.title}
          </Button>
        </>
      )}
    </Space>
  );
}
