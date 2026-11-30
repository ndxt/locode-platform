import { App } from 'antd';
import {
  createLocodeMcpAccessToken,
  listLocodeMcpAccessTokens,
  revokeLocodeMcpAccessToken,
  type LocodeApiClient,
} from '../../../locode-shell/src/locode/client';
import { CodexMcpSetupDialog } from './CodexMcpSetupDialog';

export function bindSpecialtyMcpSetup(
  client: LocodeApiClient,
  apiPrefix: string,
  mcpPackage: string,
) {
  function SpecialtyMcpSetupDialog({ onClose }: { onClose: () => void }) {
    return (
      <App>
        <CodexMcpSetupDialog
          open
          onClose={onClose}
          baseUrl={window.location.origin}
          apiPrefix={apiPrefix}
          specialty={{ mcpPackage }}
          onCreateMcpToken={(input) => createLocodeMcpAccessToken(client, input)}
          onListMcpTokens={() => listLocodeMcpAccessTokens(client)}
          onRevokeMcpToken={(id) => revokeLocodeMcpAccessToken(client, id)}
        />
      </App>
    );
  }
  return { default: SpecialtyMcpSetupDialog };
}
