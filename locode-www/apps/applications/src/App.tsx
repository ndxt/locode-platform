import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { PageSchema } from '@shenbi/schema';
import type { LocodeShellContext } from '../../locode-shell/src/locode/context';
import { useLocodeAuth, type LocodeLdapDirectory } from '../../locode-shell/src/locode/auth';
import {
  createLocodeAuthorizedFetch,
  createLocodeGatewayExecutor,
  loadLocodeRuntimeApplication,
  loadLocodeRuntimePage,
} from '../../locode-shell/src/locode/runtime-api';
import type { LocodeApplicationDetail } from '../../locode-shell/src/locode/store';
import { LoginPage } from './login/LoginPage';
import { AdminLayout } from './admin/AdminLayout';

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

interface PageLoadState {
  loading: boolean;
  page?: PageSchema;
  application?: LocodeApplicationDetail;
  error?: string;
}

const ENTERPRISE_DIRECTORY_NAME = '企业目录';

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

function pickEnterpriseDirectoryId(directories: LocodeLdapDirectory[]): string | undefined {
  return (
    directories.find((item) => item.directoryName === ENTERPRISE_DIRECTORY_NAME)?.directoryId ??
    directories.find((item) => item.directoryName.includes('企业'))?.directoryId ??
    directories[0]?.directoryId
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

  // Checking auth
  if (auth.state.status === 'checking') {
    return (
      <div className="runtime-center">
        <div className="runtime-status">正在校验登录状态...</div>
      </div>
    );
  }

  // Not logged in — show Ant Design login page
  if (auth.state.status === 'unauthenticated') {
    return (
      <LoginPage
        loadCaptcha={auth.loadCaptcha}
        onLogin={async (values) => {
          const directoryId =
            pickEnterpriseDirectoryId(auth.ldapDirectories) ??
            pickEnterpriseDirectoryId(await auth.loadLdapDirectories());
          if (!directoryId) {
            throw new Error('未找到可登录的企业目录');
          }
          const loggedIn = await auth.login({
            username: values.username,
            password: values.password,
            checkCode: values.checkCode,
            mode: 'ldap',
            directoryId,
          });
          if (!loggedIn) {
            throw new Error('登录失败，请检查账号或密码');
          }
        }}
      />
    );
  }

  // Authenticated, no pageId — show admin home layout
  if (!routeContext.pageId) {
    return (
      <AdminLayout
        user={auth.state.user!}
        onLogout={auth.logout}
      />
    );
  }

  // Authenticated, has pageId — show runtime page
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
