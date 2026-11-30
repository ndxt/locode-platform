import {
  getAccessToken,
  LocodeApiClient,
  resolveLocodeApiPrefix,
} from '../../locode-shell/src/locode/client';
import type { Host } from '../../../specialty/src/types';
import { specialtyMcpAssetPath, specialtyMcpAssetQuery } from '../site-path';
import logoUrl from '../../../packages/editor-ui/src/assets/locode-logo.png';

export function specialtyHost(base: string): Host {
  const apiPrefix = resolveLocodeApiPrefix();
  const client = new LocodeApiClient(apiPrefix, 'throw');
  const mcpPackage = new URL(
    specialtyMcpAssetPath(base) + specialtyMcpAssetQuery,
    window.location.origin,
  ).href;
  const requestApi: Host['requestApi'] = (path, options) => client.request(path, options);
  return {
    requestApi,
    im: {
      request: requestApi,
      endpoint: `${apiPrefix}/ws`,
      tokenProvider: getAccessToken,
      fileUrlResolver: (id) => `${apiPrefix}/file/download/file/${encodeURIComponent(id)}`,
    },
    async loadMcpSetup() {
      const { bindSpecialtyMcpSetup } =
        await import('../../preview/src/locode/SpecialtyMcpSetupDialog');
      return bindSpecialtyMcpSetup(client, apiPrefix, mcpPackage);
    },
    request<T>(action: string, body: object, signal?: AbortSignal) {
      return client.request<T>('/specialty/' + action, {
        ...(action === 'capabilities' ? { method: 'GET' } : { method: 'POST', body }),
        cache: 'no-store',
        ...(signal ? { signal } : {}),
      });
    },
    portalBase: base,
    logoUrl,
  };
}
