import { previewText, usePreviewLocale } from '../../preview/src/frontend-i18n';
import { useEffect, useMemo } from 'react';
import { message, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { isProjectHelpRoute, ProjectHelpPage, PreviewShellApp } from '../../preview/src/App';
import { ApplicationPickerPage } from '../../preview/src/ApplicationPickerPage';
import { buildCanonicalProjectUrl } from '../../preview/src/hooks/useProjectIdFromUrl';
import {
  buildCanonicalLocodeAdminUrl,
  parseLocodeShellContext,
  resolveLocodeHostTopUnit,
  resolveLocodeShellWorkspaceId,
} from './locode/context';
import { useLocodePreviewHost } from './locode/useLocodePreviewHost';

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
  return isProjectHelpRoute(window.location.pathname) ? <ProjectHelpPage /> : <Workbench />;
}

function Workbench() {
  usePreviewLocale();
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
    if (auth.state.status !== 'authenticated' || !previewShellProps.selectedTopUnit) {
      return;
    }
    const canonicalAdminUrl = buildCanonicalLocodeAdminUrl(
      window.location.pathname,
      window.location.search,
      previewShellProps.selectedTopUnit,
      window.location.hash,
    );
    if (canonicalAdminUrl) {
      window.history.replaceState(null, '', canonicalAdminUrl);
    }
  }, [auth.state.status, previewShellProps.selectedTopUnit]);

  const previewProps = {
    workspaceId,
    ideHistoryOwner: previewShellProps.ideHistoryOwner,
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
    hostProject: projectBootstrap.project,
    refreshApplicationDirectory: previewShellProps.refreshApplicationDirectory,
    backendApplications: previewShellProps.backendApplications,
    tenantOptions: previewShellProps.tenantOptions,
    ...(previewShellProps.selectedTopUnit !== undefined
      ? { selectedTopUnit: previewShellProps.selectedTopUnit }
      : {}),
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
    onSelectTenant: previewShellProps.onSelectTenant,
    locodeDatabaseHost,
    showCodexMcpSetup: true,
  } satisfies React.ComponentProps<typeof PreviewShellApp>;

  if (context.applicationPicker && auth.state.status === 'authenticated') {
    return <ApplicationPickerPage {...previewShellProps} />;
  }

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
