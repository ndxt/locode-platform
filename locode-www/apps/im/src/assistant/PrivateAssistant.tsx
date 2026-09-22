import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Select, Space, Spin } from 'antd';
import { AgentBubble } from '../../../applications/src/runtime/agent/AgentBubble';
import { AgentRuntimeContext } from '../../../applications/src/runtime/agent/agent-runtime-context';
import { useCapabilityStore } from '../../../applications/src/runtime/agent/use-capability-store';
import { FileUploadRuntimeContext } from '../../../applications/src/runtime/file-upload-context';
import { loadAssistantApplications } from './assistant-entry';
import { imAssistantConfig } from './assistant-config';
import { useImStore } from '../store/imStore';

export default function PrivateAssistant() {
  const { authToken, currentUser } = useImStore();
  const [applicationId, setApplicationId] = useState(
    () => new URLSearchParams(location.search).get('applicationId') ?? '',
  );
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof loadAssistantApplications>>>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fetcher = useMemo<typeof fetch>(
    () => async (input, init) => {
      const headers = new Headers(input instanceof Request ? input.headers : undefined);
      new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
      if (authToken) headers.set('x-auth-token', authToken);
      return fetch(input, { ...init, headers, credentials: 'include' });
    },
    [authToken],
  );
  const identity = useMemo(() => (loaded ? { userCode: loaded.userCode } : undefined), [loaded]);
  const application = loaded?.applications.find((item) => item.applicationId === applicationId);
  const capabilityStore = useCapabilityStore(
    identity,
    application?.topUnit,
    application?.applicationId,
    fetcher,
  );
  useEffect(() => {
    let active = true;
    setLoaded(undefined);
    setError('');
    if (!authToken) return;
    setBusy(true);
    void loadAssistantApplications(fetcher)
      .then((result) => {
        if (!active) return;
        if (result.userCode !== currentUser) throw new Error('登录身份已变化，请重新登录');
        setLoaded(result);
        setApplicationId((current) =>
          result.applications.some((item) => item.applicationId === current)
            ? current
            : (result.applications[0]?.applicationId ?? ''),
        );
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [authToken, currentUser, fetcher, revision]);
  const context = useMemo(
    () => ({
      fetcher,
      capabilityStore,
      applicationId,
      navigate: (target: {
        applicationId: string;
        pageId: string;
        params: Record<string, string>;
      }) => {
        const query = new URLSearchParams(target.params).toString();
        const url = new URL(imAssistantConfig.applicationsUrl, location.origin);
        url.hash =
          '/app/' +
          encodeURIComponent(target.applicationId) +
          '/page/' +
          encodeURIComponent(target.pageId) +
          (query ? '?' + query : '');
        window.open(url.toString(), '_blank', 'noopener,noreferrer');
      },
    }),
    [fetcher, capabilityStore, applicationId],
  );
  return (
    <div className="flex flex-col h-full min-h-0 p-3 gap-3" data-testid="private-assistant">
      <Alert
        type="info"
        title="个人业务助手"
        description="选择要办理业务的应用。会话、参数和结果仅本人可见，不发送到联系人或群聊。"
      />
      <Space wrap>
        <Select<string>
          aria-label="业务应用"
          placeholder="选择应用"
          value={application?.applicationId ?? null}
          loading={busy}
          options={
            loaded?.applications.map((item) => ({
              value: item.applicationId,
              label: item.title,
            })) ?? []
          }
          onChange={(value) => setApplicationId(value)}
          style={{ minWidth: 240 }}
        />
        <Button onClick={() => setRevision((n) => n + 1)}>刷新应用</Button>
      </Space>
      {busy && <Spin />}
      {error && <Alert type="error" title={error} />}
      {loaded && !loaded.applications.length && (
        <Alert type="warning" title="当前用户暂无可访问的应用" />
      )}
      {application && capabilityStore && (
        <div className="flex-1 min-h-0">
          <FileUploadRuntimeContext.Provider
            value={{ apiPrefix: '/apis/locode', applicationId, topUnit: application.topUnit }}
          >
            <AgentRuntimeContext.Provider value={context}>
              <AgentBubble
                key={applicationId}
                agentProfileId={imAssistantConfig.profileId}
                displayMode="inline"
                fillContainer
                showConversationList
              />
            </AgentRuntimeContext.Provider>
          </FileUploadRuntimeContext.Provider>
        </div>
      )}
    </div>
  );
}
