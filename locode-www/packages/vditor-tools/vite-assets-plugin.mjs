import { createReadStream, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, extname, join } from 'node:path';

const require = createRequire(import.meta.url);
const vendorRoot = dirname(require.resolve('vditor/package.json'));
const publicDirectory = 'vendor/vditor';
const contentTypes = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.jpg': 'image/jpeg',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

function collectRuntimeFiles(directory, prefix = 'dist') {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = `${prefix}/${entry.name}`;
    const filePath = join(directory, entry.name);
    if (entry.isDirectory()) {
      return ['ts', 'types'].includes(entry.name)
        ? []
        : collectRuntimeFiles(filePath, relativePath);
    }
    return entry.name.endsWith('.map') || entry.name.endsWith('.ts')
      ? []
      : [{ relativePath, filePath }];
  });
}

/** Ships Vditor's exact installed runtime, fonts and images without a CDN or build-time download. */
export function vditorAssetsPlugin() {
  const files = [
    ...collectRuntimeFiles(join(vendorRoot, 'dist')),
    { relativePath: 'LICENSE', filePath: join(vendorRoot, 'LICENSE') },
  ];
  const filesByPath = new Map(files.map((file) => [file.relativePath, file.filePath]));
  let publicBase = '/';
  return {
    name: 'vditor-local-assets',
    configResolved(config) {
      publicBase = new URL(config.base, 'http://vite.local').pathname.replace(/\/?$/, '/');
    },
    configureServer(server) {
      server.middlewares.use(`${publicBase}${publicDirectory}/`, (request, response, next) => {
        let relativePath;
        try {
          relativePath = decodeURIComponent((request.url ?? '').split('?')[0]).replace(/^\//, '');
        } catch {
          next();
          return;
        }
        // Only serve inventoried files; encoded traversal and unknown paths never reach the FS.
        const filePath = filesByPath.get(relativePath);
        if (!filePath) {
          next();
          return;
        }
        response.setHeader(
          'Content-Type',
          contentTypes[extname(filePath)] ?? 'application/octet-stream',
        );
        const stream = createReadStream(filePath);
        stream.on('error', (error) => response.destroy(error));
        stream.pipe(response);
      });
    },
    generateBundle() {
      for (const { relativePath, filePath } of files) {
        this.emitFile({
          type: 'asset',
          fileName: `${publicDirectory}/${relativePath}`,
          source: readFileSync(filePath),
        });
      }
    },
  };
}
