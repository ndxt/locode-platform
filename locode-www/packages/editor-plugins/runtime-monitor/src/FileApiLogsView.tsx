import { Alert } from 'antd';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  getFileOptionRuntimeId,
  getPluginStorageAccess,
  type BottomPanelTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { i18n } from './i18n';
import { RuntimeApiLogsView } from './RuntimeApiLogsView';

/** Pin the shared history to the confirmed backend identity of the current editor file. */
export function FileApiLogsView({ context }: { context: BottomPanelTabRenderContext }) {
  useCurrentLocale();
  const pluginContext = context.environment?.pluginContext;
  const apiOption = pluginContext
    ? getPluginStorageAccess(pluginContext)
        .filesystem?.queryFileOptions?.('api')
        .find((option) => option.rawValue === context.file?.id)
    : undefined;
  const optApiId = apiOption ? getFileOptionRuntimeId(apiOption) : undefined;
  if (!pluginContext || !optApiId) {
    return (
      <Alert
        type="info"
        title={i18n.t('errors.apiIdentityMissing', { ns: 'pluginRuntimeMonitor' })}
        showIcon
      />
    );
  }
  return <RuntimeApiLogsView context={pluginContext} fixedOptApiId={optApiId} />;
}
