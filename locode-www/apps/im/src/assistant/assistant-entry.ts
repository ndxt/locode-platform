export interface AssistantApplication {
  applicationId: string;
  title: string;
  topUnit: string;
}

/** Reuse the current user's tenant/application catalogs; IM has no application menu dependency. */
export async function loadAssistantApplications(fetcher: typeof fetch) {
  const read = async (path: string) => {
    const response = await fetcher('/apis/locode' + path, { cache: 'no-store' });
    const payload = await response.json();
    if (!response.ok || payload.code !== 0) throw new Error('无法读取当前用户可访问的应用');
    return payload.data;
  };
  const user = await read('/sys/auth/currentUser');
  if (!user?.userCode) throw new Error('登录身份不完整');
  const details = await read('/sys/person/userDetails?details=tenantList');
  if (!Array.isArray(details?.tenantList)) throw new Error('租户列表响应不完整');
  const applications: AssistantApplication[] = [];
  for (const tenant of details.tenantList) {
    if (typeof tenant.topUnit !== 'string') throw new Error('租户列表响应不完整');
    const rows = await read(
      '/dde/meta/mcp-tools/applications?topUnit=' + encodeURIComponent(tenant.topUnit),
    );
    if (!Array.isArray(rows)) throw new Error('应用列表响应不完整');
    for (const row of rows) {
      const applicationId = row.applicationId;
      if (typeof applicationId !== 'string' || !applicationId)
        throw new Error('应用列表响应不完整');
      applications.push({
        applicationId,
        topUnit: tenant.topUnit,
        title:
          (row.applicationName || applicationId) +
          (details.tenantList.length > 1 ? ' · ' + (tenant.tenantName || tenant.topUnit) : ''),
      });
    }
  }
  return { applications, userCode: user.userCode as string };
}
