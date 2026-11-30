import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vitepress';

const [base, outDir, hostName, hostBase] = process.argv.slice(2);
const docsRoot = fileURLToPath(new URL('../docs/', import.meta.url));
const cacheRoot = fileURLToPath(
  new URL(`../node_modules/.cache/${hostName}-docs/`, import.meta.url),
);

await build(docsRoot, {
  base,
  outDir,
  onAfterConfigResolve(config) {
    config.site.themeConfig.workbenchBase = hostBase;
    // Generate links to physical HTML files so deep links also work on static hosts.
    config.cleanUrls = false;
    config.site.cleanUrls = false;
    // Standalone, shell and preview builds can run concurrently in a workspace build.
    config.tempDir = path.join(cacheRoot, 'ssr');
    config.cacheDir = path.join(cacheRoot, 'cache');
  },
});
