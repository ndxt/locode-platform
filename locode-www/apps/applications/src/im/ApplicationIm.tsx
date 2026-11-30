import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { Chat } from '@shenbi/im/runtime-chat';
import type { ApplicationImPlacement } from '@shenbi/im/config';
import type { BackendRequest } from '@shenbi/im';
import {
  getAccessToken,
  LocodeApiClient,
  resolveLocodeApiPrefix,
} from '../../../locode-shell/src/locode/client';

export interface ApplicationImProps {
  applicationId: string;
  topUnit: string;
  currentUserCode: string;
  currentUserName?: string | undefined;
  placement?: ApplicationImPlacement;
  unitAsImGroup?: boolean | undefined;
  headerContainer?: HTMLElement | null;
}

const fileUrlResolver = (fileId: string) =>
  `${resolveLocodeApiPrefix()}/file/download/file/${encodeURIComponent(fileId)}`;

/** The default framework adapts authentication and HTTP to the shared IM capability. */
export default function ApplicationIm(props: ApplicationImProps) {
  const client = useMemo(() => new LocodeApiClient(), []);
  const abortRef = useRef<AbortController | undefined>(undefined);

  useLayoutEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    return () => {
      abortRef.current = undefined;
      controller.abort();
    };
  }, [props.applicationId, props.currentUserCode, props.topUnit]);

  const request = useCallback<BackendRequest>(
    async (path, options) => {
      const controller = abortRef.current;
      if (!controller || controller.signal.aborted)
        throw new DOMException('IM session ended', 'AbortError');
      return client.request(path, { ...options, signal: controller.signal });
    },
    [client],
  );

  return (
    <Chat
      key={`${props.currentUserCode}:${props.topUnit}`}
      {...props}
      showWorkGroups={false}
      request={request}
      endpoint={`${resolveLocodeApiPrefix()}/ws`}
      tokenProvider={getAccessToken}
      fileUrlResolver={fileUrlResolver}
    />
  );
}
