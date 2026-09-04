// 解析启动参数中的 Locode 后端预设（如 `pnpm dev -yang`、`pnpm dev -- -company-cloud`）。
// 预设名与 apps/locode-proxy.config.ts 中的 LOCODE_API_PRESETS 保持一致：
// local / localhost / yang / company-ip / company-cloud。
const LOCODE_API_PRESETS = new Set(['local', 'localhost', 'yang', 'company-ip', 'company-cloud']);

/**
 * 从参数列表中剥离预设参数，其余原样透传给 vite。
 *
 * @param {string[]} argv 例如 ['-yang', '--port', '5199']
 * @returns {{ preset?: string, passthrough: string[] }}
 *   preset：命中的预设名；passthrough：未消费的参数。
 */
export function extractLocodeApiPreset(argv) {
  const passthrough = [];
  let preset;
  for (const arg of argv) {
    const match = /^--?([A-Za-z0-9-]+)$/.exec(arg);
    if (match && LOCODE_API_PRESETS.has(match[1])) {
      preset = match[1];
      continue;
    }
    passthrough.push(arg);
  }
  return { preset, passthrough };
}
