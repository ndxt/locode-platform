import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { createServer, SiteConfig } from 'vitepress';
import { platformBasePath, productDocumentsPath } from './site-path';

type DocsServer = Awaited<ReturnType<typeof createServer>>;

/** Serve and bundle the product guide under the host application's public base. */
export function productDocumentsPlugin() {
  let hostPath = '/';
  let base = productDocumentsPath();
  let buildArgs: string[];
  const docsRoot = fileURLToPath(new URL('./docs/', import.meta.url));

  return {
    name: 'product-documents',
    configResolved(config: { base: string; root: string; build: { outDir: string } }) {
      base = productDocumentsPath(config.base);
      hostPath = platformBasePath(config.base);
      const docsDir = path.posix.relative(hostPath, base);
      buildArgs = [
        fileURLToPath(new URL('./scripts/build-host-documents.mjs', import.meta.url)),
        base,
        path.resolve(config.root, config.build.outDir, docsDir),
        path.basename(config.root),
        hostPath,
      ];
    },
    writeBundle() {
      execFileSync(process.execPath, buildArgs, { cwd: docsRoot, stdio: 'inherit' });
    },
    configureServer(host: Pick<DocsServer, 'httpServer' | 'middlewares'>) {
      let docs: Promise<DocsServer> | undefined;
      host.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(base)) return next();
        docs ??= import('vitepress')
          .then(async ({ createServer }) => {
            const server = await createServer(docsRoot, { base, middlewareMode: true, hmr: false });
            const config = server.config as DocsServer['config'] & { vitepress: SiteConfig };
            config.vitepress.site.themeConfig.workbenchBase = hostPath;
            return server;
          })
          .catch((error: unknown) => {
            docs = undefined;
            throw error;
          });
        void docs.then((server) => server.middlewares(req, res, next)).catch(next);
      });
      host.httpServer?.once('close', () => {
        void docs?.then((server) => server.close());
      });
    },
  };
}
