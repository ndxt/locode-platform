import { useEffect, useMemo } from 'react';
import { message, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { PreviewShellApp } from '../../preview/src/App';
import { buildCanonicalProjectUrl } from '../../preview/src/hooks/useProjectIdFromUrl';
import {
  buildCanonicalLocodeAdminUrl,
  parseLocodeShellContext,
  resolveLocodeShellWorkspaceId,
} from './locode/context';
import { useLocodePreviewHost } from './locode/useLocodePreviewHost';
const DEFAULT_DOCUMENTS_URL = 'https://cloud.centit.com/locode/shenbi/documents/';

type ImportMetaWithOptionalEnv = ImportMeta & {
  env?: {
    VITE_DOCUMENTS_URL?: string;
  };
};

function resolveDocumentsUrl(): string {
  const configuredUrl = (import.meta as ImportMetaWithOptionalEnv).env?.VITE_DOCUMENTS_URL?.trim();
  return configuredUrl || DEFAULT_DOCUMENTS_URL;
}

export function App() {
  const context = useMemo(() => parseLocodeShellContext(), []);
  const workspaceId = useMemo(() => resolveLocodeShellWorkspaceId(context), [context]);
  const { custom, closeCustom, DialogPortal } = useDialog();
  const { auth, projectBootstrap, previewShellProps } = useLocodePreviewHost({
    context,
    custom,
    closeCustom,
    notifyWarning: message.warning,
  });
  const resolvedTopUnit = previewShellProps.selectedTopUnit ?? previewShellProps.resolvedTopUnit;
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
    const canonicalUrl = buildCanonicalProjectUrl(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    );
    if (canonicalUrl) {
      window.history.replaceState(null, '', canonicalUrl);
    }
  }, []);

  useEffect(() => {
    if (!resolvedTopUnit) {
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
  }, [resolvedTopUnit]);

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
    ...(previewShellProps.userAvatarUrl !== undefined
      ? { userAvatarUrl: previewShellProps.userAvatarUrl }
      : {}),
    ...(previewShellProps.vfsAdapter !== undefined
      ? { vfsAdapter: previewShellProps.vfsAdapter }
      : {}),
    onLogout: previewShellProps.onLogout,
    onCreateProject: previewShellProps.onCreateProject,
    backendApplications: previewShellProps.backendApplications,
    tenantOptions: previewShellProps.tenantOptions,
    ...(previewShellProps.selectedTopUnit !== undefined
      ? { selectedTopUnit: previewShellProps.selectedTopUnit }
      : {}),
    tenantApplicationsLoading: previewShellProps.tenantApplicationsLoading,
    onSelectTenant: previewShellProps.onSelectTenant,
    locodeDatabaseHost,
    documentsUrl: resolveDocumentsUrl(),
  } satisfies React.ComponentProps<typeof PreviewShellApp>;

  return (
    <>
      {auth.state.status === 'authenticated' && projectBootstrap.status === 'ready' ? (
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
                ? '正在校验乐扣登录状态...'
                : auth.state.status === 'authenticated'
                  ? '正在初始化项目...'
                  : '请先登录乐扣后台...'
            }
          />
        </div>
      )}
      {DialogPortal}
    </>
  );
}
