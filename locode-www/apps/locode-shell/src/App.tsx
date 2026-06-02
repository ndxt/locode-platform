import { useEffect, useMemo, useState } from 'react';
import { message, Spin } from 'antd';
import { useDialog } from '@shenbi/editor-ui';
import { PreviewShellApp } from '../../preview/src/App';
import { buildCanonicalProjectUrl } from '../../preview/src/hooks/useProjectIdFromUrl';
import { parseLocodeShellContext } from './locode/context';
import { useLocodePreviewHost } from './locode/useLocodePreviewHost';
import { getAccessToken } from './locode/client';

const LOCODE_SHELL_WORKSPACE_ID = 'shenbi-locode-shell';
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
  const { custom, closeCustom, DialogPortal } = useDialog();
  const { auth, projectBootstrap, previewShellProps } = useLocodePreviewHost({
    context,
    custom,
    closeCustom,
    notifyWarning: message.warning,
  });

  // Resolve tenantRole via /sys/auth/userPower/{topUnit} for admin permission checks
  const [tenantRole, setTenantRole] = useState<string | undefined>(undefined);
  useEffect(() => {
    const topUnit = previewShellProps.resolvedTopUnit?.trim();
    if (!topUnit || auth.state.status !== 'authenticated') {
      return;
    }
    const token = getAccessToken();
    if (!token) {
      return;
    }
    fetch(`/apis/sys/auth/userPower/${topUnit}`, {
      headers: {
        Accept: 'application/json',
        'x-auth-token': token,
      },
      credentials: 'include',
    })
      .then((res) => {
        if (!res.ok) return undefined;
        return res.json();
      })
      .then((payload) => {
        if (payload?.code === 0 && payload.data) {
          const role = payload.data.userGroupRoles?.[topUnit]?.roleCode;
          if (typeof role === 'string' && role) {
            setTenantRole(role);
          }
        }
      })
      .catch(() => undefined);
  }, [auth.state.status, previewShellProps.resolvedTopUnit]);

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

  const previewProps = {
    workspaceId: LOCODE_SHELL_WORKSPACE_ID,
    ...(projectBootstrap.projectId !== undefined ? { projectId: projectBootstrap.projectId } : {}),
    ...(projectBootstrap.urlProjectIdOverride !== undefined
      ? { urlProjectIdOverride: projectBootstrap.urlProjectIdOverride }
      : {}),
    disableProjectChrome: false,
    ...(previewShellProps.title !== undefined ? { title: previewShellProps.title } : {}),
    ...(previewShellProps.subtitle !== undefined ? { subtitle: previewShellProps.subtitle } : {}),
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
    locodeDatabaseHost: {
      ...(projectBootstrap.projectId ? { applicationId: projectBootstrap.projectId } : {}),
      ...(previewShellProps.resolvedTopUnit ? { topUnit: previewShellProps.resolvedTopUnit } : {}),
      ...(auth.state.user?.userCode ? { userCode: auth.state.user.userCode } : {}),
      ...(tenantRole ? { tenantRole } : {}),
    },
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
