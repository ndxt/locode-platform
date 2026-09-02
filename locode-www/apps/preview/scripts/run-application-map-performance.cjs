const path = require('node:path');
const { spawnSync } = require('node:child_process');

const previewRoot = path.resolve(__dirname, '..');
const playwrightCli = require.resolve('@playwright/test/cli', { paths: [previewRoot] });
const forwardedArguments = process.argv.slice(2).filter((argument, index) => {
  // pnpm preserves the conventional argument separator as the first child
  // argument. Passing it through would make Playwright ignore every option
  // that follows it (for example --grep or --headed).
  return index > 0 || argument !== '--';
});
const result = spawnSync(
  process.execPath,
  [playwrightCli, 'test', 'e2e/application-map.performance.spec.ts', ...forwardedArguments],
  {
    cwd: previewRoot,
    env: {
      ...process.env,
      APPLICATION_MAP_PERF: '1',
      SHENBI_PREVIEW_PORT: process.env.SHENBI_PREVIEW_PORT || '4187',
    },
    stdio: 'inherit',
  },
);

if (result.error) throw result.error;
process.exit(result.status ?? 1);
