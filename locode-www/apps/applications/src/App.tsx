import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { PageSchema } from '@shenbi/schema';
import type { LocodeShellContext } from '../../locode-shell/src/locode/context';
import { useLocodeAuth } from '../../locode-shell/src/locode/auth';
import {
  createLocodeAuthorizedFetch,
  createLocodeGatewayExecutor,
  loadLocodeRuntimeApplication,
  loadLocodeRuntimePage,
} from '../../locode-shell/src/locode/runtime-api';
import type { LocodeApplicationDetail } from '../../locode-shell/src/locode/store';

const RuntimePageView = lazy(() =>
  import('./runtime/RuntimePageView').then((module) => ({
    default: module.RuntimePageView,
  })),
);

interface RuntimeRouteContext {
  pageId?: string;
  applicationId?: string;
  unit?: string;
  token?: string;
}

interface LoginFormValues {
  username: string;
  password: string;
}

interface PageLoadState {
  loading: boolean;
  page?: PageSchema;
  application?: LocodeApplicationDetail;
  error?: string;
}

function parseRuntimeRouteContext(search = window.location.search): RuntimeRouteContext {
  const params = new URLSearchParams(search);
  const pageId = params.get('pageId')?.trim() || params.get('fileId')?.trim() || undefined;
  const applicationId =
    params.get('applicationId')?.trim() || params.get('id')?.trim() || undefined;
  const unit = params.get('unit')?.trim() || undefined;
  const token = params.get('token')?.trim() || undefined;

  return {
    ...(pageId ? { pageId } : {}),
    ...(applicationId ? { applicationId } : {}),
    ...(unit ? { unit } : {}),
    ...(token ? { token } : {}),
  };
}

function toLocodeShellContext(routeContext: RuntimeRouteContext): LocodeShellContext {
  return {
    source: 'locode',
    ...(routeContext.applicationId ? { projectId: routeContext.applicationId } : {}),
    ...(routeContext.applicationId ? { applicationId: routeContext.applicationId } : {}),
    ...(routeContext.unit ? { bootstrapTopUnit: routeContext.unit } : {}),
    ...(routeContext.token ? { bootstrapToken: routeContext.token } : {}),
    ...(routeContext.pageId ? { fileId: routeContext.pageId, resourceType: 'page' } : {}),
  };
}

function extractErrorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '页面加载失败';
}

function LoginPanel(props: {
  loading: boolean;
  onLogin: (values: LoginFormValues) => Promise<void>;
}) {
  const [values, setValues] = useState<LoginFormValues>({ username: '', password: '' });
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    try {
      await props.onLogin(values);
    } catch (loginError) {
      setError(extractErrorMessage(loginError));
    }
  };

  return (
    <div className="runtime-center">
      <section className="runtime-login-card">
        <h1 className="runtime-login-title">乐扣登录</h1>
        <form className="runtime-login-form" onSubmit={handleSubmit}>
          {error ? <div className="runtime-alert">{error}</div> : null}
          <label className="runtime-field">
            <span>账号</span>
            <input
              autoComplete="username"
              required
              value={values.username}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, username: event.target.value }))
              }
            />
          </label>
          <label className="runtime-field">
            <span>密码</span>
            <input
              autoComplete="current-password"
              required
              type="password"
              value={values.password}
              onChange={(event) =>
                setValues((prev) => ({ ...prev, password: event.target.value }))
              }
            />
          </label>
          <button className="runtime-login-button" disabled={props.loading} type="submit">
            {props.loading ? '登录中...' : '登录'}
          </button>
        </form>
      </section>
    </div>
  );
}

export function App() {
  const routeContext = useMemo(() => parseRuntimeRouteContext(), []);
  const locodeContext = useMemo(() => toLocodeShellContext(routeContext), [routeContext]);
  const auth = useLocodeAuth(locodeContext);
  const runtimeFetch = useMemo(() => createLocodeAuthorizedFetch(), []);
  const gatewayExecutor = useMemo(() => createLocodeGatewayExecutor(), []);
  const [loadState, setLoadState] = useState<PageLoadState>({ loading: false });

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      return;
    }
    if (!routeContext.pageId) {
      setLoadState({ loading: false, error: '缺少页面参数 pageId' });
      return;
    }

    let cancelled = false;
    setLoadState({ loading: true });

    async function loadRuntimePage() {
      try {
        const [page, application] = await Promise.all([
          loadLocodeRuntimePage(routeContext.pageId!),
          routeContext.applicationId
            ? loadLocodeRuntimeApplication(routeContext.applicationId).catch(() => undefined)
            : Promise.resolve(undefined),
        ]);
        if (!cancelled) {
          setLoadState({
            loading: false,
            page,
            ...(application ? { application } : {}),
          });
        }
      } catch (error) {
        if (!cancelled) {
          setLoadState({ loading: false, error: extractErrorMessage(error) });
        }
      }
    }

    void loadRuntimePage();

    return () => {
      cancelled = true;
    };
  }, [auth.state.status, routeContext.applicationId, routeContext.pageId]);

  if (auth.state.status === 'checking') {
    return (
      <div className="runtime-center">
        <div className="runtime-status">正在校验登录状态...</div>
      </div>
    );
  }

  if (auth.state.status === 'unauthenticated') {
    return (
      <LoginPanel
        loading={false}
        onLogin={async (values) => {
          const loggedIn = await auth.login({
            username: values.username,
            password: values.password,
            mode: 'password',
          });
          if (!loggedIn) {
            throw new Error('登录失败，请检查账号或密码');
          }
        }}
      />
    );
  }

  if (loadState.loading) {
    return (
      <div className="runtime-center">
        <div className="runtime-status">正在加载页面...</div>
      </div>
    );
  }

  if (loadState.error || !loadState.page) {
    return (
      <div className="runtime-center">
        <div className="runtime-error">
          <strong>页面运行时启动失败</strong>
          <span>{loadState.error ?? '页面数据为空'}</span>
        </div>
      </div>
    );
  }

  return (
    <main className="runtime-page-shell">
      <h1 className="runtime-page-title">
        {loadState.page.name ?? loadState.application?.appName ?? '应用页面'}
      </h1>
      <Suspense fallback={<div className="runtime-status">页面运行时加载中...</div>}>
        <RuntimePageView
          schema={loadState.page}
          fetcher={runtimeFetch}
          gatewayExecutor={gatewayExecutor}
        />
      </Suspense>
    </main>
  );
}
