import { lazy, Suspense, useEffect, useState, useRef, type ReactNode } from 'react';
import { Result, Spin } from 'antd';
import type { ApplicationPageRole, PageSchema, SchemaNode } from '@shenbi/schema';
import {
  loadLocodeRuntimePageDetail,
  loadLocodeRuntimePageDraftDetail,
  type LocodeRuntimePageDetail,
} from '../../../../locode-shell/src/locode/runtime-api';
import { LocodeApiClient } from '../../../../locode-shell/src/locode/client';
import { RuntimePageView, type RuntimePageViewProps } from '../RuntimePageView';
import { useApplicationPageHost } from '@shenbi/locode-runtime-components';
import { applicationsText } from '../../i18n';
import { RuntimeAccessBoundary } from '../access-feedback/RuntimeAccessBoundary';
import { RuntimeAccessFeedback } from '../access-feedback/RuntimeAccessFeedback';
import { classifyRuntimeAccessError } from '../access-feedback/access-error';
import type { GatewayExecutor, GatewayDownloader } from '@shenbi/engine';

const ReactPageRuntimeView = lazy(async () => ({
  default: (await import('@shenbi/editor-plugin-react-page/runtime')).ReactPageRuntimeView,
}));

export function countApplicationOutlets(schema: PageSchema): number {
  const visit = (node: SchemaNode): number => {
    let count = node.component === 'ApplicationOutlet' ? 1 : 0;
    if (Array.isArray(node.children))
      for (const child of node.children)
        if (child && typeof child === 'object') count += visit(child as SchemaNode);
    for (const value of Object.values(node.slots ?? {})) {
      for (const child of Array.isArray(value) ? value : [value])
        if (child && typeof child === 'object') count += visit(child as SchemaNode);
    }
    return count;
  };
  return (Array.isArray(schema.body) ? schema.body : [schema.body]).reduce(
    (sum, node) => sum + visit(node),
    0,
  );
}

export interface PlatformApplicationPageProps {
  pageId: string;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  role: ApplicationPageRole;
  draftPreview?: boolean | undefined;
  fetcher: typeof fetch;
  gatewayExecutor: RuntimePageViewProps['gatewayExecutor'];
  gatewayDownloader?: RuntimePageViewProps['gatewayDownloader'];
  fileLoader?: RuntimePageViewProps['fileLoader'];
  params?: Record<string, unknown> | undefined;
  onAccessDenied?: ((denied: boolean) => void) | undefined;
  onLogin?: (() => void) | undefined;
}

export function PlatformApplicationPage({
  pageId,
  applicationId,
  topUnit,
  role,
  draftPreview,
  fetcher,
  gatewayExecutor,
  gatewayDownloader,
  fileLoader,
  params,
  onAccessDenied,
  onLogin,
}: PlatformApplicationPageProps) {
  const host = useApplicationPageHost();
  const rootRef = useRef<HTMLDivElement>(null);
  const [slotError, setSlotError] = useState<string>();
  const [state, setState] = useState<{
    detail?: LocodeRuntimePageDetail;
    error?: string;
    accessKind?: 'login' | 'forbidden' | undefined;
  }>({});
  useEffect(() => {
    onAccessDenied?.(Boolean(state.accessKind));
  }, [pageId, draftPreview, state.accessKind, onAccessDenied]);
  useEffect(() => {
    let active = true;
    setState({});
    // A login dependency cannot trigger another login page. Its failure is a role configuration error.
    const client = new LocodeApiClient(undefined, role === 'login' ? 'throw' : 'emit');
    const loader = draftPreview ? loadLocodeRuntimePageDraftDetail : loadLocodeRuntimePageDetail;
    void loader(pageId, client, { applicationId, kind: draftPreview ? 'node' : 'resource' })
      .then((detail) => {
        if (detail.applicationId && applicationId && detail.applicationId !== applicationId)
          throw new Error(applicationsText('applicationPageWrongApplication'));
        if (
          role === 'framework' &&
          detail.reactPageSource === undefined &&
          countApplicationOutlets(detail.schema) !== 1
        )
          throw new Error(applicationsText('applicationFrameworkOutletRequired'));
        if (active) setState({ detail });
      })
      .catch((error) => {
        if (active)
          setState({
            error: error instanceof Error ? error.message : String(error),
            accessKind: classifyRuntimeAccessError(error),
          });
      });
    return () => {
      active = false;
    };
  }, [applicationId, draftPreview, pageId, role]);
  useEffect(() => {
    setSlotError(undefined);
    if (role !== 'framework' || !state.detail) return;
    const validate = () => {
      const node = rootRef.current;
      // A denied runtime is deliberately unmounted; its missing outlet is not a template error.
      if (node?.querySelector('[data-runtime-access-feedback]')) {
        setSlotError(undefined);
        return;
      }
      if (
        !node ||
        (state.detail?.reactPageSource !== undefined &&
          !node.querySelector('[data-react-page-ready]'))
      )
        return;
      if (node.querySelectorAll('[data-application-outlet]').length !== 1)
        setSlotError(applicationsText('applicationFrameworkOutletRequired'));
      else if (
        host?.imEnabled &&
        host.imPlacement === 'header' &&
        node.querySelectorAll('[data-application-im-entry]').length !== 1
      )
        setSlotError(applicationsText('applicationImSlotRequired'));
      else setSlotError(undefined);
    };
    const observer = new MutationObserver(validate);
    if (rootRef.current) observer.observe(rootRef.current, { childList: true, subtree: true });
    validate();
    return () => observer.disconnect();
  }, [role, state.detail, host?.imEnabled, host?.imPlacement]);
  if (state.accessKind)
    return (
      <RuntimeAccessFeedback
        kind={state.accessKind}
        onBack={() => window.history.back()}
        onLogin={onLogin}
      />
    );
  if (state.error)
    return (
      <Result
        status="error"
        title={applicationsText('applicationPageConfigurationError')}
        subTitle={state.error}
      />
    );
  if (!state.detail)
    return (
      <Spin spinning>
        <div style={{ minHeight: 160 }} />
      </Spin>
    );
  const detail = state.detail;
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  // Host reserved values win over URL or stored page parameters.
  const hostParams = {
    ...detail.schema.params,
    ...params,
    auth: {
      ...host?.auth,
      ...(host?.login
        ? {
            submitting: host.login.submitting,
            error: host.login.error,
            captchaUrl: host.login.captchaUrl,
            directories: host.login.directories,
            directoriesLoading: host.login.directoriesLoading,
          }
        : {}),
    },
    application: { configuration: host?.configuration },
    props: {
      ...record(detail.schema.params?.props),
      ...record(params?.props),
      onLogin: host?.login?.onLogin,
      onRefreshCaptcha: host?.login?.onRefreshCaptcha,
    },
  };
  const renderPage = (access: {
    fetcher: typeof fetch;
    gatewayExecutor?: GatewayExecutor | undefined;
    gatewayDownloader?: GatewayDownloader | undefined;
    fileLoader?: RuntimePageViewProps['fileLoader'];
  }): ReactNode =>
    detail.reactPageSource !== undefined ? (
      <Suspense fallback={<Spin spinning />}>
        <ReactPageRuntimeView
          source={detail.reactPageProject?.source ?? detail.reactPageSource}
          modules={detail.reactPageProject?.modules}
          entryFileName={detail.reactPageProject?.entryFileName}
          pageId={pageId}
          appId={applicationId}
          draftPreview={draftPreview}
          fetcher={access.fetcher}
          params={hostParams}
        />
      </Suspense>
    ) : (
      <RuntimePageView
        schema={detail.schema}
        fetcher={access.fetcher}
        gatewayExecutor={access.gatewayExecutor!}
        gatewayDownloader={access.gatewayDownloader}
        applicationId={applicationId}
        topUnit={topUnit}
        fileLoader={access.fileLoader}
        params={hostParams}
      />
    );
  return (
    <div ref={rootRef} data-application-page-role={role} data-application-role-ready="true">
      {slotError && (
        <Result
          status="error"
          title={applicationsText('applicationPageConfigurationError')}
          subTitle={slotError}
        />
      )}
      {role === 'login' ? (
        renderPage({ fetcher, gatewayExecutor, gatewayDownloader, fileLoader })
      ) : (
        <RuntimeAccessBoundary
          key={`${pageId}:${draftPreview ? 'draft' : 'published'}`}
          pageName={detail.pageName ?? detail.schema.name}
          fetcher={fetcher}
          gatewayExecutor={gatewayExecutor}
          gatewayDownloader={gatewayDownloader}
          fileLoader={fileLoader}
          onBack={() => window.history.back()}
          onDenied={() => onAccessDenied?.(true)}
          onLogin={onLogin}
        >
          {renderPage}
        </RuntimeAccessBoundary>
      )}
    </div>
  );
}
