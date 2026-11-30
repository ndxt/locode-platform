import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { createPortal } from 'react-dom';
import { ASSISTANT_FRAMEWORK_ID } from '@shenbi/schema';
import { SystemPickerRuntimeProvider } from '@shenbi/locode-runtime-components';
import { AgentBubble, type AgentWorkspaceFormProps } from '../agent/AgentBubble';
import { AgentRuntimeContext, type AgentRuntimeContextValue } from '../agent/agent-runtime-context';
import { RuntimeAccessBoundary } from '../access-feedback/RuntimeAccessBoundary';
import { FileUploadRuntimeContext } from '../file-upload-context';
import type { ApplicationWorkspaceTemporaryTab } from '../workspace/ApplicationWorkspace';

type SetFormTab = Dispatch<SetStateAction<ApplicationWorkspaceTemporaryTab | undefined>>;
const FormTabContext = createContext<
  | {
      setFormTab: SetFormTab;
      onFlushBlocked: () => void;
    }
  | undefined
>(undefined);
const agentFetch: typeof fetch = (...args) => globalThis.fetch(...args);

function WorkspaceForm({
  id,
  title,
  openRequest,
  flush,
  close,
  children,
}: AgentWorkspaceFormProps) {
  const host = useContext(FormTabContext);
  const [target, setTarget] = useState<HTMLDivElement | null>(null);
  const actions = useRef({ flush, close });
  useLayoutEffect(() => {
    actions.current = { flush, close };
  }, [flush, close]);

  useLayoutEffect(() => {
    if (!host) return;
    host.setFormTab({
      id,
      title,
      openRequest,
      content: <div className="assistant-framework-form-container" ref={setTarget} />,
      flush: async () => {
        const saved = await actions.current.flush();
        if (!saved) host.onFlushBlocked();
        return saved;
      },
      onClose: () => void actions.current.close(),
    });
    return () => host.setFormTab((tab) => (tab?.id === id ? undefined : tab));
  }, [host, id, openRequest, title]);

  return target && createPortal(children, target);
}

export function AgentFrameworkAssistant({
  applicationId,
  topUnit,
  capabilityStore,
  fetcher,
  navigate,
  pageWorkspace,
  openActionPage,
  onLogin,
  setFormTab,
  onFlushBlocked,
}: {
  applicationId: string;
  topUnit: string;
  capabilityStore: NonNullable<AgentRuntimeContextValue['capabilityStore']>;
  fetcher: typeof fetch;
  navigate: NonNullable<AgentRuntimeContextValue['navigate']>;
  pageWorkspace: AgentRuntimeContextValue['pageWorkspace'];
  openActionPage: AgentRuntimeContextValue['openActionPage'];
  onLogin?: (() => void) | undefined;
  setFormTab: SetFormTab;
  onFlushBlocked: () => void;
}) {
  const agentRuntime = useMemo<AgentRuntimeContextValue>(
    () => ({
      applicationId,
      capabilityStore,
      fetcher: agentFetch,
      navigate,
      pageWorkspace,
      openActionPage,
      pageInstanceId: ASSISTANT_FRAMEWORK_ID,
    }),
    [applicationId, capabilityStore, navigate, pageWorkspace, openActionPage],
  );
  const formHost = useMemo(() => ({ setFormTab, onFlushBlocked }), [setFormTab, onFlushBlocked]);
  return (
    <RuntimeAccessBoundary fetcher={fetcher} onLogin={onLogin}>
      {({ fetcher: guardedFetch }) => (
        <AgentRuntimeContext.Provider value={agentRuntime}>
          <FileUploadRuntimeContext.Provider value={{ applicationId, topUnit }}>
            <SystemPickerRuntimeProvider
              fetcher={guardedFetch}
              applicationId={applicationId}
              topUnit={topUnit}
            >
              <FormTabContext.Provider value={formHost}>
                <AgentBubble
                  agentProfileId="default"
                  displayMode="inline"
                  fillContainer
                  workspaceForm={WorkspaceForm}
                />
              </FormTabContext.Provider>
            </SystemPickerRuntimeProvider>
          </FileUploadRuntimeContext.Provider>
        </AgentRuntimeContext.Provider>
      )}
    </RuntimeAccessBoundary>
  );
}
