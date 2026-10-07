import {
  extractLocodeApiPreset,
  readLocodeDevEnv,
  resolveLocodeApiConfig,
} from '../scripts/locode-dev-config.mjs';

interface CreateLocodeApiProxyOptions {
  appName: string;
  command?: 'build' | 'serve';
}

interface LocodeApiProxyOptions {
  target: string;
  changeOrigin: true;
  ws: true;
  rewrite: (proxyPath: string) => string;
}

export function createLocodeApiProxy({
  appName,
  command,
}: CreateLocodeApiProxyOptions): LocodeApiProxyOptions {
  const { preset: cliPreset } = extractLocodeApiPreset(process.argv);
  const { preset, target, rewritePrefix } = resolveLocodeApiConfig(readLocodeDevEnv(), {
    ...(cliPreset ? { preset: cliPreset } : {}),
  });

  if (command === 'serve') {
    console.log(
      `[${appName}] Locode API proxy: preset=${preset}${cliPreset ? ' (cli)' : ''}, target=${target}, rewrite /apis/locode -> ${rewritePrefix}`,
    );
  }

  return {
    target,
    changeOrigin: true,
    ws: true,
    rewrite: (proxyPath) => proxyPath.replace(/^\/apis\/locode/, rewritePrefix),
  };
}
