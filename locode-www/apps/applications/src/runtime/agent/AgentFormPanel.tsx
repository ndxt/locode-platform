import { AgentReceiptData } from './AgentReceiptData';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { Alert, Button, Space } from 'antd';
import { useTranslation } from '@shenbi/i18n';
import { compileAgentForm, validateAgentFormValues, type AgentFormObject } from '@shenbi/schema';
import type { AgentRuntimeClient, AgentRuntimeForm } from './agent-runtime-client';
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
  busy,
  onCancelled,
  onChanged,
  panelRef,
}: {
  client: AgentRuntimeClient;
  scope: CapabilityStore;
  sessionId: string;
  fallbackRevision?: string;
  busy: boolean;
  onCancelled(): void;
  onChanged?(): void;
  panelRef: Ref<AgentFormPanelHandle>;
}) {
  const { t } = useTranslation('agentChat');
  const [form, setForm] = useState<AgentRuntimeForm>();
  const [values, setValues] = useState<AgentFormObject>({});
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [acting, setActing] = useState(false);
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

  const flush = async (): Promise<boolean> => {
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
          onChanged?.();
        }
        return true;
      } catch {
        if (alive.current)
          setError('输入已保留，暂时无法同步。请重试；若权限或接口已变化，请重新办理。');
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
  useEffect(() => {
    alive.current = true;
    setLoaded(false);
    setError('');
    let cancelled = false;
    void client
      .getForm(sessionId)
      .then(({ form: saved }) => {
        if (cancelled) return;
        if (!saved) {
          localCache.delete(sessionId);
          onCancelled();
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
          setError('草稿已在其他位置更新，已载入最新版本；旧的本地修改未覆盖它。');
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
      void flush();
    };
  }, [client, sessionId, scope, loadAttempt]);
  useEffect(() => {
    if (!loaded || busy || !latest.current.dirty) return;
    const timer = setTimeout(() => void flush(), 500);
    return () => clearTimeout(timer);
  }, [values, loaded, busy]);
  const cancel = async () => {
    if (pending.current) await pending.current;
    const revision = latest.current.form?.revision ?? fallbackRevision;
    if (!revision || busy) return;
    try {
      await client.cancelForm(sessionId, revision);
      localCache.delete(sessionId);
      latest.current.dirty = false;
      if (alive.current) onCancelled();
    } catch {
      if (alive.current) setError('取消失败，可能已在其他位置更新，请重新打开会话。');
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
      const response =
        operation === 'refresh'
          ? await client.getForm(sessionId)
          : await client.submitForm(sessionId, latest.current.form!.revision);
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
          setError('提交响应未收到，请查看状态或到业务页面核对；不会自动重复提交。');
        } else setError('状态暂不可用，请检查权限和接口版本。');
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
      <strong>{form?.title || '补充参数'}</strong>
      {error && <Alert type="warning" title={error} />}
      {!loaded && <span>正在读取参数…</span>}
      {form && (
        <>
          <Button onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? '展开信息' : '收起信息'}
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
                提交
              </Button>
              <Button disabled={busy || acting} onClick={() => void cancel()}>
                取消
              </Button>
            </Space>
          )}
          {execution?.status === 'received' && (
            <>
              <Alert
                type={payload?.code === 0 ? 'info' : 'warning'}
                title={
                  execution.asyncRun && payload?.code === 0
                    ? '异步请求已受理，业务结果待核实'
                    : typeof payload?.message === 'string' && payload.message
                      ? payload.message
                      : '已收到接口返回'
                }
              />
              {execution.asyncRun && payload?.code === 0 && (
                <span>
                  此回执仅表示受理。请通过已有业务状态查询或业务页面核实结果。
                  {typeof payload.message === 'string' ? ` 后台返回：${payload.message}` : ''}
                </span>
              )}
              {payload?.data !== undefined && <AgentReceiptData value={payload.data} />}
              {rejected && (
                <span>输入已保留。请根据返回信息修正；重新提交前核对原操作是否已部分生效。</span>
              )}
              <Button disabled={busy || acting} onClick={() => void cancel()}>
                关闭
              </Button>
            </>
          )}
          {execution && execution.status !== 'received' && (
            <>
              <Alert
                type="warning"
                title="本次调用结果尚未确认，请查看状态或在业务页面核对；不要重新发起相同操作。"
              />
              <Button disabled={busy || acting} onClick={() => void actionStep('refresh')}>
                查看状态
              </Button>
              <Button disabled={busy || acting} onClick={() => void cancel()}>
                关闭卡片（不撤销业务）
              </Button>
            </>
          )}
        </>
      )}
      {!form && loaded && fallbackRevision && (
        <Button disabled={busy} onClick={() => void cancel()}>
          取消当前操作
        </Button>
      )}
      {!form && loaded && (
        <Button
          disabled={busy}
          onClick={() => {
            setLoaded(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >
          {t('businessAssistant.form.retryRestore')}
        </Button>
      )}
    </Space>
  );
}
