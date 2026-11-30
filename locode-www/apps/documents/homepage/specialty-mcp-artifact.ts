import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { createServer } from 'vitepress';
import { version } from '../../../packages/locode-mcp/package.json';
import { resolvePnpmInvocation } from '../../../scripts/cloud-release-utils.mjs';
import { specialtyMcpAsset, specialtyMcpAssetPath } from '../site-path';

const packageDir = fileURLToPath(new URL('../../../packages/locode-mcp/', import.meta.url));
const run = promisify(execFile);

type HostServer = Pick<Awaited<ReturnType<typeof createServer>>, 'config' | 'middlewares'>;

async function packSpecialtyMcp() {
  const staging = await mkdtemp(join(tmpdir(), 'locode-specialty-mcp-'));
  try {
    const { command, args } = resolvePnpmInvocation(['pack', '--pack-destination', staging]);
    await run(command, args, { cwd: packageDir, windowsHide: true });
    return await readFile(join(staging, `locode2-mcp-${version}.tgz`));
  } finally {
    await rm(staging, { force: true, recursive: true });
  }
}

export function specialtyMcpArtifactPlugin() {
  return {
    name: 'locode-specialty-mcp-artifact',
    configureServer(server: HostServer) {
      const endpoint = specialtyMcpAssetPath(server.config.base);
      let packageBytes: Promise<Buffer> | undefined;
      server.middlewares.use(async (request, response, next) => {
        if (
          request.url?.split('?', 1)[0] !== endpoint ||
          (request.method !== 'GET' && request.method !== 'HEAD')
        ) {
          return next();
        }
        let file: Buffer;
        try {
          file = await (packageBytes ??= packSpecialtyMcp());
        } catch (error) {
          packageBytes = undefined;
          server.config.logger.error(`Failed to package Locode MCP: ${String(error)}`);
          response.statusCode = 503;
          return response.end();
        }
        response.setHeader('Content-Type', 'application/gzip');
        response.setHeader('Content-Length', file.length);
        response.setHeader('Cache-Control', 'no-cache');
        return response.end(request.method === 'HEAD' ? undefined : file);
      });
    },
    async generateBundle(this: {
      emitFile(asset: { type: 'asset'; fileName: string; source: Uint8Array }): string;
    }) {
      this.emitFile({
        type: 'asset',
        fileName: specialtyMcpAsset,
        source: await packSpecialtyMcp(),
      });
    },
  };
}
