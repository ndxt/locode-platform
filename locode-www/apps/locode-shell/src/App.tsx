import { previewText, usePreviewLocale } from '../../preview/src/frontend-i18n';
import { useEffect, useMemo } from 'react';
import { message, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { DocumentsShell } from '@shenbi/editor-plugin-documents';
import { PreviewShellApp } from '../../preview/src/App';
import { buildCanonicalProjectUrl } from '../../preview/src/hooks/useProjectIdFromUrl';
import { LocodeApiClient } from './locode/client';
import {
  buildCanonicalLocodeAdminUrl,
  parseLocodeShellContext,
  resolveLocodeHostTopUnit,
  resolveLocodeShellWorkspaceId,
} from './locode/context';
import { useLocodePreviewHost } from './locode/useLocodePreviewHost';
import { useLocodeAuth, resolveLocodeUserAvatarUrl } from './locode/auth';
import { LocodeAuthUnavailable } from './locode/LocodeAuthUnavailable';

function openLoginPage(): void {
  const redirect = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  window.location.assign(`/?redirect=${encodeURIComponent(redirect)}#login`);
}

const DEFAULT_DOCUMENTS_URL = '/documents/';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    VITE_DOCUMENTS_URL?: string;
  };
};

function resolveDocumentsUrl(): string {
  const configuredUrl = (import.meta as ImportMetaWithOptionalEnv).env?.VITE_DOCUMENTS_URL?.trim();
  return configuredUrl || DEFAULT_DOCUMENTS_URL;
}

function isAdminShellReady(input: {
  projectBootstrap: { status: string; urlProjectIdOverride?: string | null | undefined };
  selectedTopUnit?: string | undefined;
  resolvedTopUnit?: string | undefined;
  tenantApplicationsLoading: boolean;
}): boolean {
  if (input.projectBootstrap.status !== 'ready') {
    return false;
  }
  if (input.projectBootstrap.urlProjectIdOverride !== null) {
    return true;
  }
  return (
    Boolean(input.selectedTopUnit ?? input.resolvedTopUnit) && !input.tenantApplicationsLoading
  );
}

export function App() {
  const previewLocale = usePreviewLocale();
  const isDocumentsEntry = window.location.pathname.replace(/\/+$/, '') === '/documents';
  if (isDocumentsEntry) {
    const documentsContext = useMemo(() => parseLocodeShellContext(), []);
    const documentsAuth = useLocodeAuth(documentsContext);
    const documentsClient = useMemo(() => new LocodeApiClient(), []);
    const documentsSessionUser =
      documentsAuth.state.status === 'authenticated' ? documentsAuth.state.user : undefined;
    const documentsAvatarUrl = resolveLocodeUserAvatarUrl(documentsSessionUser);
    const documentsUser = documentsSessionUser
      ? {
          displayName: documentsSessionUser.displayName,
          ...(documentsAvatarUrl ? { avatarUrl: documentsAvatarUrl } : {}),
        }
      : undefined;
    const documentsTopUnit =
      documentsAuth.state.status === 'authenticated'
        ? (documentsAuth.state.loginInfo?.topUnit ?? documentsContext.bootstrapTopUnit)
        : documentsContext.bootstrapTopUnit;

    if (documentsAuth.state.status === 'unavailable')
      return (
        <LocodeAuthUnavailable
          error={documentsAuth.state.error}
          onRetry={() => {
            void documentsAuth.refreshSession();
          }}
        />
      );
    return (
      <DocumentsShell
        status={documentsAuth.state.status}
        user={documentsUser}
        onLogout={() => void documentsAuth.logout()}
        onLogin={openLoginPage}
        applicationId={documentsContext.applicationId}
        applicationName={documentsContext.appName}
        clientAdapter={documentsClient}
        topUnit={documentsTopUnit}
        userCode={documentsSessionUser?.userCode}
      />
    );
  }

  const context = useMemo(() => parseLocodeShellContext(), []);
  const workspaceId = useMemo(() => resolveLocodeShellWorkspaceId(context), [context]);
  const { custom, closeCustom, DialogPortal } = useDialog();
  const { auth, projectBootstrap, previewShellProps } = useLocodePreviewHost({
    context,
    custom,
    closeCustom,
    notifyWarning: message.warning,
  });
  const shellReady = isAdminShellReady({
    projectBootstrap,
    selectedTopUnit: previewShellProps.selectedTopUnit,
    resolvedTopUnit: previewShellProps.resolvedTopUnit,
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
  });
  const editorReady =
    shellReady && (!projectBootstrap.projectId || Boolean(previewShellProps.vfsAdapter));
  const resolvedTopUnit = resolveLocodeHostTopUnit({
    projectId: projectBootstrap.projectId,
    resolvedApplicationTopUnit: previewShellProps.resolvedApplicationTopUnit,
    selectedTopUnit: previewShellProps.selectedTopUnit,
    resolvedTopUnit: previewShellProps.resolvedTopUnit,
  });
  const locodeDatabaseHost = useMemo(
    () => ({
      ...(projectBootstrap.projectId ? { applicationId: projectBootstrap.projectId } : {}),
      ...(resolvedTopUnit !== undefined ? { topUnit: resolvedTopUnit } : {}),
      ...(auth.state.user?.userCode ? { userCode: auth.state.user.userCode } : {}),
      ...(previewShellProps.resolvedTenantRole
        ? { tenantRole: previewShellProps.resolvedTenantRole }
        : {}),
    }),
    [
      auth.state.user?.userCode,
      previewShellProps.resolvedTenantRole,
      projectBootstrap.projectId,
      resolvedTopUnit,
    ],
  );

  useEffect(() => {
    if (auth.state.status !== 'authenticated') {
      return;
    }
    const canonicalUrl = buildCanonicalProjectUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    if (canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
  }, [auth.state.status]);

  useEffect(() => {
    if (auth.state.status !== 'authenticated' || !resolvedTopUnit) {
      return;
    }
    const canonicalAdminUrl = buildCanonicalLocodeAdminUrl(
      window.location.pathname,
      window.location.search,
      resolvedTopUnit,
      window.location.hash,
    );
    if (canonicalAdminUrl) {
      window.history.replaceState(null, '', canonicalAdminUrl);
    }
  }, [auth.state.status, resolvedTopUnit]);

  const previewProps = {
    workspaceId,
    ...(projectBootstrap.projectId !== undefined ? { projectId: projectBootstrap.projectId } : {}),
    ...(projectBootstrap.urlProjectIdOverride !== undefined
      ? { urlProjectIdOverride: projectBootstrap.urlProjectIdOverride }
      : {}),
    disableProjectChrome: false,
    ...(previewShellProps.title !== undefined ? { title: previewShellProps.title } : {}),
    ...(previewShellProps.subtitle !== undefined ? { subtitle: previewShellProps.subtitle } : {}),
    ...(previewShellProps.resolvedTenantName !== undefined
      ? { tenantName: previewShellProps.resolvedTenantName }
      : {}),
    ...(previewShellProps.resolvedTopUnit !== undefined
      ? { topUnit: previewShellProps.resolvedTopUnit }
      : {}),
    ...(previewShellProps.userName !== undefined ? { userName: previewShellProps.userName } : {}),
    ...(previewShellProps.resolvedTenantRoleName !== undefined
      ? { userTenantRoleName: previewShellProps.resolvedTenantRoleName }
      : {}),
    ...(previewShellProps.userAvatarUrl !== undefined
      ? { userAvatarUrl: previewShellProps.userAvatarUrl }
      : {}),
    ...(previewShellProps.vfsAdapter !== undefined
      ? { vfsAdapter: previewShellProps.vfsAdapter }
      : {}),
    ...(previewShellProps.externalWorkspaceChange !== undefined
      ? { externalWorkspaceChange: previewShellProps.externalWorkspaceChange }
      : {}),
    ...(previewShellProps.externalMcpActivityBatch !== undefined
      ? { externalMcpActivityBatch: previewShellProps.externalMcpActivityBatch }
      : {}),
    ...(previewShellProps.acknowledgeMcpActivityBatch !== undefined
      ? { acknowledgeMcpActivityBatch: previewShellProps.acknowledgeMcpActivityBatch }
      : {}),
    ...(previewShellProps.codexMcpStatus !== undefined
      ? { codexMcpStatus: previewShellProps.codexMcpStatus }
      : {}),
    ...(previewShellProps.codexMcpConnected !== undefined
      ? { codexMcpConnected: previewShellProps.codexMcpConnected }
      : {}),
    ...(previewShellProps.codexMcpStatusScope !== undefined
      ? { codexMcpStatusScope: previewShellProps.codexMcpStatusScope }
      : {}),
    ...(previewShellProps.onRegenerateCodexMcpStatusScope !== undefined
      ? { onRegenerateCodexMcpStatusScope: previewShellProps.onRegenerateCodexMcpStatusScope }
      : {}),
    ...(context.fileId !== undefined ? { autoOpenFileId: context.fileId } : {}),
    onLogout: previewShellProps.onLogout,
    allowCreateLocalProjects: false,
    backendApplications: previewShellProps.backendApplications,
    tenantOptions: previewShellProps.tenantOptions,
    ...(previewShellProps.selectedTopUnit !== undefined
      ? { selectedTopUnit: previewShellProps.selectedTopUnit }
      : {}),
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
    onSelectTenant: previewShellProps.onSelectTenant,
    locodeDatabaseHost,
    documentsUrl: resolveDocumentsUrl(),
    showCodexMcpSetup: true,
  } satisfies React.ComponentProps<typeof PreviewShellApp>;

  return (
    <>
      {auth.state.status === 'authenticated' && editorReady ? (
        <PreviewShellApp {...previewProps} />
      ) : (
        <div
          style={{
            height: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Spin
            size="large"
            description={
              auth.state.status === 'checking'
                ? previewText('checkingLocodeLoginStatus')
                : auth.state.status === 'authenticated'
                  ? projectBootstrap.status === 'ready'
                    ? projectBootstrap.projectId && !previewShellProps.vfsAdapter
                      ? previewText('initializingTheLocalWorkspace')
                      : previewText('loadingTenantApplications')
                    : previewText('initializingTheProject')
                  : previewText('signInToLocodeFirst')
            }
          />
        </div>
      )}
      {DialogPortal}
    </>
  );
}
