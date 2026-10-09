import { useContext, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { useCurrentLocale } from '@shenbi/i18n';
import { FlowInstanceView } from '@shenbi/locode-runtime-components';
import { applicationsText } from '../i18n';
import { FileUploadRuntimeContext } from './file-upload-context';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { LocodeFlowInstanceApi } from '../../../locode-shell/src/locode/flow-instance-resources';

export function RuntimeFlowInstanceView({
  data,
  flowInstId,
  flowCode,
  ...props
}: ComponentProps<typeof FlowInstanceView> & { flowInstId?: string; flowCode?: string }) {
  useCurrentLocale();
  const { apiPrefix } = useContext(FileUploadRuntimeContext);
  const api = useMemo(() => new LocodeFlowInstanceApi(new LocodeApiClient(apiPrefix)), [apiPrefix]);
  const instanceId = flowInstId?.trim();
  const definitionCode = flowCode?.trim();
  const requestKey = JSON.stringify([apiPrefix, instanceId, definitionCode]);
  const [loaded, setLoaded] = useState<{ key: string; data?: unknown; error?: string }>();

  useEffect(() => {
    if (data != null || !instanceId) {
      setLoaded(undefined);
      return;
    }
    let cancelled = false;
    setLoaded(undefined);
    void api.getInstanceGraph({ flowInstId: instanceId, flowCode: definitionCode }).then(
      (result) => {
        // Keep the instance's bound formal definition and native runtime records intact.
        if (!cancelled) setLoaded({ key: requestKey, data: result });
      },
      (error) => {
        if (!cancelled)
          setLoaded({
            key: requestKey,
            error:
              error instanceof Error
                ? error.message
                : applicationsText('theFlowInstanceViewFailedToLoad'),
          });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, data, instanceId, definitionCode, requestKey]);

  const current = data == null && loaded?.key === requestKey ? loaded : undefined;
  const loading = data == null && Boolean(instanceId) && !current;
  return (
    <FlowInstanceView
      {...props}
      data={data ?? current?.data ?? (current?.error ? { error: current.error } : undefined)}
      emptyText={
        current?.error ||
        props.emptyText ||
        (loading
          ? applicationsText('loadingWorkflowGraph')
          : applicationsText('noWorkflowGraphData'))
      }
    />
  );
}
